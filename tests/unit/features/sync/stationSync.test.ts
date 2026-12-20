import { beforeEach, describe, expect, it, vi } from "vitest";
import { runSync } from "../../../../src/features/sync/syncRunner.js";
import { getSyncStatus } from "../../../../src/infra/storage/adminRepository.js";
import { SINGLETON_KEY, getDb } from "../../../../src/infra/storage/db.js";

vi.mock(
  "../../../../src/infra/startgg/operations.js",
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import("../../../../src/infra/startgg/operations.js")
      >();
    return {
      ...actual,
      fetchPoolDetail: vi.fn(),
      fetchStationList: vi.fn(),
      fetchStations: vi.fn().mockResolvedValue([]),
      createStation: vi.fn(),
      assignStationToSet: vi.fn().mockResolvedValue(undefined),
      fetchEventRules: vi.fn().mockResolvedValue(""),
    };
  },
);

const operations = await import("../../../../src/infra/startgg/operations.js");

async function resetDb() {
  const db = await getDb();
  for (const name of db.objectStoreNames) {
    const tx = db.transaction(name, "readwrite");
    await tx.store.clear();
    await tx.done;
  }
}

const baseCard = {
  poolId: "pool-1",
  round: 1,
  bracketSide: "WINNERS",
  entrant1Id: "e1",
  entrant2Id: "e2",
  winnerId: null,
  score: null,
  status: "NOT_STARTED",
  isLocked: false,
  editHistory: [],
  localOnly: false,
  entrant1SourceMatchId: null,
  entrant2SourceMatchId: null,
};

async function seed({
  pendingStationNumbers,
  tableNumbers,
  cardTable,
}: {
  pendingStationNumbers: string[];
  tableNumbers: string[];
  cardTable: string | null;
}) {
  const db = await getDb();
  await db.put(
    "startggConfig",
    {
      tournamentSlug: "impact-major-4",
      eventId: "1",
      phaseId: "1",
      poolId: "pool-1",
      syncToken: "test-token",
      tokenUpdatedAt: null,
    },
    SINGLETON_KEY,
  );
  await db.put("pools", {
    id: "pool-1",
    displayIdentifier: "Pool 1",
    tournamentSlug: "impact-major-4",
    eventId: "1",
    phaseId: "1",
    className: null,
    bracketType: "SINGLE_ELIMINATION",
    staffName: null,
    lastSyncedAt: null,
    onboardingCompletedAt: null,
    tableNumbers,
    pendingStationNumbers,
  });
  await db.put("matchCards", {
    ...baseCard,
    id: "card-1",
    identifier: "WF",
    tableNumber: cardTable,
    tableLocalOnly: cardTable !== null,
  });
}

function remoteDetail() {
  return {
    poolId: "pool-1",
    displayIdentifier: "Pool 1",
    bracketType: "SINGLE_ELIMINATION" as const,
    matchCards: [],
    entrants: [],
  };
}

async function getPool() {
  return (await getDb()).get("pools", "pool-1");
}

async function getCard() {
  return (await getDb()).get("matchCards", "card-1");
}

describe("007-add-station-from-picker: syncing unregistered stations (FR-007b)", () => {
  beforeEach(async () => {
    await resetDb();
    vi.mocked(operations.fetchPoolDetail).mockReset();
    vi.mocked(operations.fetchPoolDetail).mockResolvedValue(remoteDetail());
    vi.mocked(operations.fetchStationList).mockReset();
    vi.mocked(operations.createStation).mockReset();
    vi.mocked(operations.assignStationToSet).mockClear();
  });

  it("registers unregistered stations and removes them from the pending list", async () => {
    await seed({
      pendingStationNumbers: ["7"],
      tableNumbers: ["1", "7"],
      cardTable: null,
    });
    vi.mocked(operations.fetchStationList).mockResolvedValue({
      tournamentId: "77",
      stations: [{ stationId: "s1", number: "1" }],
      truncated: false,
    });
    vi.mocked(operations.createStation).mockResolvedValue({
      stationId: "s7",
      number: "7",
    });

    const result = await runSync();

    expect(result.success).toBe(true);
    expect(operations.createStation).toHaveBeenCalledWith(
      expect.anything(),
      "77",
      7,
    );
    expect((await getPool())?.pendingStationNumbers).toEqual([]);
  });

  it("does not create a station that already exists on start.gg", async () => {
    await seed({
      pendingStationNumbers: ["7"],
      tableNumbers: ["7"],
      cardTable: null,
    });
    vi.mocked(operations.fetchStationList).mockResolvedValue({
      tournamentId: "77",
      stations: [{ stationId: "s7", number: "7" }],
      truncated: false,
    });

    await runSync();

    expect(operations.createStation).not.toHaveBeenCalled();
    expect((await getPool())?.pendingStationNumbers).toEqual([]);
  });

  it("keeps failed registrations pending and reports them", async () => {
    await seed({
      pendingStationNumbers: ["7"],
      tableNumbers: ["7"],
      cardTable: null,
    });
    vi.mocked(operations.fetchStationList).mockResolvedValue({
      tournamentId: "77",
      stations: [],
      truncated: false,
    });
    vi.mocked(operations.createStation).mockRejectedValue(
      new Error("Unauthorized"),
    );

    const result = await runSync();

    expect(result.success).toBe(false);
    expect(result.error).toContain("対戦台 7: Unauthorized");
    expect((await getPool())?.pendingStationNumbers).toEqual(["7"]);
    // 未登録の対戦台も未反映件数に含める。
    expect((await getSyncStatus("pool-1"))?.pendingChangeCount).toBe(1);
  });

  it.each([
    ["the list cannot be fetched", () => Promise.reject(new Error("offline"))],
    [
      "the list is truncated",
      () =>
        Promise.resolve({ tournamentId: "77", stations: [], truncated: true }),
    ],
  ])("registers nothing when %s", async (_label, fetchImpl) => {
    await seed({
      pendingStationNumbers: ["7"],
      tableNumbers: ["7"],
      cardTable: null,
    });
    vi.mocked(operations.fetchStationList).mockImplementation(fetchImpl);

    const result = await runSync();

    expect(result.success).toBe(false);
    expect(operations.createStation).not.toHaveBeenCalled();
    expect((await getPool())?.pendingStationNumbers).toEqual(["7"]);
  });

  it("holds the assignment of a still-unregistered station without reporting an error for it", async () => {
    await seed({
      pendingStationNumbers: ["7"],
      tableNumbers: ["7"],
      cardTable: "7",
    });
    vi.mocked(operations.fetchStationList).mockRejectedValue(
      new Error("offline"),
    );

    const result = await runSync();

    expect(operations.assignStationToSet).not.toHaveBeenCalled();
    expect((await getCard())?.tableLocalOnly).toBe(true);
    // エラーは対戦台の登録の1件だけ(割り当ての保留はエラーにしない)。
    expect(result.error).toBe("対戦台 7: offline");
    // 未登録の対戦台(1)+割り当ての送信待ちのカード(1)。
    expect((await getSyncStatus("pool-1"))?.pendingChangeCount).toBe(2);
  });

  it("pushes the assignment in the same sync once the station is registered", async () => {
    await seed({
      pendingStationNumbers: ["7"],
      tableNumbers: ["7"],
      cardTable: "7",
    });
    vi.mocked(operations.fetchStationList).mockResolvedValue({
      tournamentId: "77",
      stations: [],
      truncated: false,
    });
    vi.mocked(operations.createStation).mockResolvedValue({
      stationId: "s7",
      number: "7",
    });

    const result = await runSync();

    expect(result.success).toBe(true);
    expect(operations.assignStationToSet).toHaveBeenCalledWith(
      expect.anything(),
      "card-1",
      "s7",
    );
    expect((await getCard())?.tableLocalOnly).toBe(false);
  });
});
