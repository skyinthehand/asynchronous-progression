import type { GraphQLClient } from "graphql-request";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MatchCardSchema } from "../../../../src/domain/schemas/matchCard.js";
import { overrideStream } from "../../../../src/features/streamOverride/overrideStream.js";
import { getDb } from "../../../../src/infra/storage/db.js";

vi.mock(
  "../../../../src/infra/startgg/operations.js",
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import("../../../../src/infra/startgg/operations.js")
      >();
    return {
      ...actual,
      fetchStationList: vi.fn(),
      fetchPoolDetail: vi.fn(),
      assignStationToSet: vi.fn(),
    };
  },
);

const operations = await import("../../../../src/infra/startgg/operations.js");

const client = { request: vi.fn() } as unknown as GraphQLClient;

const card = MatchCardSchema.parse({
  id: "card-1",
  poolId: "pool-1",
  identifier: "WF",
  round: 1,
  bracketSide: "WINNERS",
  tableNumber: null,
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
  isStreamed: true,
  streamId: "st-1",
});

function remoteDetail(overrides: Record<string, unknown> = {}) {
  return {
    poolId: "pool-1",
    displayIdentifier: "Pool 1",
    bracketType: "SINGLE_ELIMINATION" as const,
    matchCards: [{ ...card, ...overrides }],
    entrants: [],
  };
}

const stationList = {
  tournamentId: "77",
  stations: [{ stationId: "station-3", number: "3" }],
  truncated: false,
};

async function resetDb() {
  const db = await getDb();
  for (const name of db.objectStoreNames) {
    const tx = db.transaction(name, "readwrite");
    await tx.store.clear();
    await tx.done;
  }
  await db.put("matchCards", card);
}

const params = {
  client,
  poolId: "pool-1",
  tournamentSlug: "t",
  card,
  tableNumber: "3",
};

describe("006-stream-unassign-for-result: overrideStream", () => {
  beforeEach(async () => {
    await resetDb();
    vi.mocked(operations.fetchStationList).mockReset();
    vi.mocked(operations.fetchPoolDetail).mockReset();
    vi.mocked(operations.assignStationToSet).mockReset();
  });

  it("is unavailable without a client", async () => {
    expect((await overrideStream({ ...params, client: null })).kind).toBe(
      "unavailable",
    );
    expect(operations.assignStationToSet).not.toHaveBeenCalled();
  });

  it("is unavailable when the station list cannot be fetched", async () => {
    vi.mocked(operations.fetchStationList).mockRejectedValue(
      new Error("offline"),
    );
    expect((await overrideStream(params)).kind).toBe("unavailable");
    expect(operations.assignStationToSet).not.toHaveBeenCalled();
  });

  it("fails when the table is not on start.gg", async () => {
    vi.mocked(operations.fetchStationList).mockResolvedValue({
      ...stationList,
      stations: [],
    });
    expect((await overrideStream(params)).kind).toBe("failed");
    expect(operations.assignStationToSet).not.toHaveBeenCalled();
  });

  it("does not override when start.gg already has a result", async () => {
    vi.mocked(operations.fetchStationList).mockResolvedValue(stationList);
    vi.mocked(operations.fetchPoolDetail).mockResolvedValue(
      remoteDetail({ status: "COMPLETED", winnerId: "e2" }),
    );
    expect((await overrideStream(params)).kind).toBe("already-completed");
    expect(operations.assignStationToSet).not.toHaveBeenCalled();
  });

  it("is unavailable when the pool detail cannot be fetched", async () => {
    vi.mocked(operations.fetchStationList).mockResolvedValue(stationList);
    vi.mocked(operations.fetchPoolDetail).mockRejectedValue(
      new Error("offline"),
    );
    expect((await overrideStream(params)).kind).toBe("unavailable");
  });

  it("fails with the reason when assigning the station fails", async () => {
    vi.mocked(operations.fetchStationList).mockResolvedValue(stationList);
    vi.mocked(operations.fetchPoolDetail).mockResolvedValue(remoteDetail());
    vi.mocked(operations.assignStationToSet).mockRejectedValue(
      new Error("Unauthorized"),
    );
    const result = await overrideStream(params);
    expect(result).toEqual({
      kind: "failed",
      message: "対戦台を割り当てられませんでした: Unauthorized",
    });
    const saved = await (await getDb()).get("matchCards", "card-1");
    expect(saved?.streamOverride ?? null).toBeNull();
    expect(saved?.tableNumber).toBeNull();
  });

  it("assigns the station and saves the override record on success", async () => {
    vi.mocked(operations.fetchStationList).mockResolvedValue(stationList);
    vi.mocked(operations.fetchPoolDetail).mockResolvedValue(remoteDetail());
    vi.mocked(operations.assignStationToSet).mockResolvedValue(undefined);

    const result = await overrideStream(params);

    expect(result.kind).toBe("overridden");
    expect(operations.assignStationToSet).toHaveBeenCalledWith(
      client,
      "card-1",
      "station-3",
    );
    const saved = await (await getDb()).get("matchCards", "card-1");
    expect(saved).toMatchObject({
      tableNumber: "3",
      tableLocalOnly: false,
      streamId: "st-1",
      streamOverride: { streamId: "st-1" },
    });
  });

  it("uses the latest stream id from start.gg for the record", async () => {
    vi.mocked(operations.fetchStationList).mockResolvedValue(stationList);
    vi.mocked(operations.fetchPoolDetail).mockResolvedValue(
      remoteDetail({ streamId: "st-9" }),
    );
    vi.mocked(operations.assignStationToSet).mockResolvedValue(undefined);

    await overrideStream({
      ...params,
      card: { ...card, streamId: null },
    });

    const saved = await (await getDb()).get("matchCards", "card-1");
    expect(saved?.streamOverride?.streamId).toBe("st-9");
    expect(saved?.streamId).toBe("st-9");
  });
});
