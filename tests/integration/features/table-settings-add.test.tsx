import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TableSettingsPanel } from "../../../src/features/admin/TableSettingsPanel.js";
import { resetLastKnownStationsForTest } from "../../../src/features/stations/addStation.js";
import { SINGLETON_KEY, getDb } from "../../../src/infra/storage/db.js";

vi.mock("../../../src/infra/startgg/operations.js", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../../../src/infra/startgg/operations.js")
    >();
  return {
    ...actual,
    fetchStations: vi.fn(),
    fetchStationList: vi.fn(),
    createStation: vi.fn(),
  };
});

const operations = await import("../../../src/infra/startgg/operations.js");

async function resetDb() {
  const db = await getDb();
  for (const name of db.objectStoreNames) {
    const tx = db.transaction(name, "readwrite");
    await tx.store.clear();
    await tx.done;
  }
}

async function seedPool(
  tableNumbers: string[],
  pendingStationNumbers: string[] = [],
) {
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
    progressStartedAt: new Date().toISOString(),
    tableNumbers,
    pendingStationNumbers,
  });
}

async function getPool() {
  return (await getDb()).get("pools", "pool-1");
}

describe("007-add-station-from-picker: adding a table from the admin table settings (US3)", () => {
  beforeEach(async () => {
    await resetDb();
    resetLastKnownStationsForTest();
    vi.mocked(operations.fetchStations).mockReset();
    vi.mocked(operations.fetchStationList).mockReset();
    vi.mocked(operations.createStation).mockReset();
  });

  it("registers a new station, checks it, and refetches the list (US3-1)", async () => {
    await seedPool(["1"]);
    vi.mocked(operations.fetchStations)
      .mockResolvedValueOnce([{ stationId: "s1", number: "1" }])
      .mockResolvedValue([
        { stationId: "s1", number: "1" },
        { stationId: "s2", number: "2" },
      ]);
    vi.mocked(operations.fetchStationList).mockResolvedValue({
      tournamentId: "77",
      stations: [{ stationId: "s1", number: "1" }],
      truncated: false,
    });
    vi.mocked(operations.createStation).mockResolvedValue({
      stationId: "s2",
      number: "2",
    });
    const user = userEvent.setup();
    render(<TableSettingsPanel />);

    const input = (await screen.findByLabelText(
      "対戦台を追加",
    )) as HTMLInputElement;
    await waitFor(() => expect(input.value).toBe("2"));
    await user.click(screen.getByRole("button", { name: "追加" }));

    await screen.findByText("start.ggに対戦台 2 を登録しました。");
    expect(operations.createStation).toHaveBeenCalledWith(
      expect.anything(),
      "77",
      2,
    );
    expect((await getPool())?.tableNumbers).toEqual(["1", "2"]);
    expect(await screen.findByRole("checkbox", { name: "2" })).toBeChecked();
  });

  it("shows the add form even when start.gg has no stations (US3-2)", async () => {
    await seedPool([]);
    vi.mocked(operations.fetchStations).mockResolvedValue([]);
    render(<TableSettingsPanel />);

    expect(
      await screen.findByText(
        /startgg側に対戦台\(station\)が登録されていません/,
      ),
    ).toBeInTheDocument();
    const input = (await screen.findByLabelText(
      "対戦台を追加",
    )) as HTMLInputElement;
    await waitFor(() => expect(input.value).toBe("1"));
  });

  it("can add while the list cannot be fetched, as an unregistered station", async () => {
    await seedPool(["3"]);
    vi.mocked(operations.fetchStations).mockRejectedValue(
      new Error("Network request failed"),
    );
    vi.mocked(operations.fetchStationList).mockRejectedValue(
      new Error("Network request failed"),
    );
    const user = userEvent.setup();
    render(<TableSettingsPanel />);

    await screen.findByText(/対戦台一覧の取得に失敗しました/);
    const input = (await screen.findByLabelText(
      "対戦台を追加",
    )) as HTMLInputElement;
    await waitFor(() => expect(input.value).toBe("4"));
    await user.click(screen.getByRole("button", { name: "追加" }));

    await screen.findByText(/⚠️ 対戦台 4 はまだ start.gg に登録されていません/);
    const pool = await getPool();
    expect(pool?.tableNumbers).toEqual(["3", "4"]);
    expect(pool?.pendingStationNumbers).toEqual(["4"]);
    expect(
      screen.getByRole("checkbox", { name: "4（start.gg未登録）" }),
    ).toBeChecked();
  });

  it("removes an unregistered station from the pending list when unchecked", async () => {
    await seedPool(["1", "9"], ["9"]);
    vi.mocked(operations.fetchStations).mockResolvedValue([
      { stationId: "s1", number: "1" },
    ]);
    const user = userEvent.setup();
    render(<TableSettingsPanel />);

    await user.click(
      await screen.findByRole("checkbox", { name: "9（start.gg未登録）" }),
    );

    await waitFor(async () => {
      const pool = await getPool();
      expect(pool?.tableNumbers).toEqual(["1"]);
      expect(pool?.pendingStationNumbers).toEqual([]);
    });
  });
});
