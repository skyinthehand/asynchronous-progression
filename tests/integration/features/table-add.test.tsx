import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../../src/app/App.js";
import { MatchCardSchema } from "../../../src/domain/schemas/matchCard.js";
import { TableChips } from "../../../src/features/pool-progress/TableChips.js";
import { resetLastKnownStationsForTest } from "../../../src/features/stations/addStation.js";
import { SINGLETON_KEY, getDb } from "../../../src/infra/storage/db.js";
import { openStateAndTable, selectMenu } from "./screenHelpers.js";

vi.mock("../../../src/infra/startgg/operations.js", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../../../src/infra/startgg/operations.js")
    >();
  return {
    ...actual,
    fetchEventRules: vi.fn().mockRejectedValue(new Error("offline")),
    fetchPoolDetail: vi.fn().mockRejectedValue(new Error("offline")),
    fetchStationList: vi.fn(),
    createStation: vi.fn(),
    assignStationToSet: vi.fn().mockResolvedValue(undefined),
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

async function acknowledgeNotice(user: ReturnType<typeof userEvent.setup>) {
  await screen.findByText(/進行ルールが設定されていません/);
  await user.click(screen.getByRole("button", { name: "内容を確認しました" }));
}

async function seedPool(tableNumbers: string[]) {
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
    onboardingCompletedAt: new Date().toISOString(),
    progressStartedAt: new Date().toISOString(),
    tableNumbers,
  });
  for (const [id, name] of [
    ["e1", "Alice"],
    ["e2", "Bob"],
  ]) {
    await db.put("entrants", {
      id,
      poolId: "pool-1",
      name,
      attendance: "PRESENT",
      attendanceRecordedAt: null,
      poolFinished: false,
      seed: null,
      awayPeriods: [],
    });
  }
  await db.put("matchCards", {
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
    // 対戦台の追加は、呼び出したあとの編集モーダルから行う。
    status: "CALLED",
    isLocked: false,
    editHistory: [],
    localOnly: false,
    entrant1SourceMatchId: null,
    entrant2SourceMatchId: null,
  });
}

const registeredStations = {
  tournamentId: "77",
  stations: [
    { stationId: "station-1", number: "1" },
    { stationId: "station-2", number: "2" },
    { stationId: "station-5", number: "5" },
  ],
  truncated: false,
};

async function openEditModal(user: ReturnType<typeof userEvent.setup>) {
  const card = (await screen.findByText("WF")).closest("li");
  if (!card) throw new Error("card not found");
  await user.click(card);
  const heading = await screen.findByRole("heading", { name: "WFの編集" });
  await openStateAndTable(user);
  return heading.closest(".app-modal") as HTMLElement;
}

async function openAddForm(
  user: ReturnType<typeof userEvent.setup>,
  modal: HTMLElement,
) {
  const tableGroup = within(modal).getByRole("group", { name: "対戦台" });
  await user.click(within(tableGroup).getByRole("button", { name: "＋ 追加" }));
  return within(modal).getByLabelText(
    "追加する対戦台の番号",
  ) as HTMLInputElement;
}

async function getPool() {
  const db = await getDb();
  return db.get("pools", "pool-1");
}

async function getCard() {
  const db = await getDb();
  return db.get("matchCards", "card-1");
}

describe("007-add-station-from-picker: adding a table from the match card editor", () => {
  beforeEach(async () => {
    await resetDb();
    resetLastKnownStationsForTest();
    vi.mocked(operations.fetchStationList).mockReset();
    vi.mocked(operations.createStation).mockReset();
    vi.mocked(operations.assignStationToSet).mockClear();
  });

  it("registers a number start.gg does not have, adds it to the pool and assigns it (US1-3)", async () => {
    await seedPool(["1", "2"]);
    vi.mocked(operations.fetchStationList).mockResolvedValue(
      registeredStations,
    );
    vi.mocked(operations.createStation).mockResolvedValue({
      stationId: "station-6",
      number: "6",
    });
    const user = userEvent.setup();
    render(<App />);
    await acknowledgeNotice(user);

    const modal = await openEditModal(user);
    const input = await openAddForm(user, modal);
    // 初期値: start.ggの最大番号(5)+1(US1-1)。
    await waitFor(() => expect(input.value).toBe("6"));
    await user.click(within(modal).getByRole("button", { name: "追加" }));

    await within(modal).findByText("start.ggに対戦台 6 を登録しました。");
    expect(operations.createStation).toHaveBeenCalledTimes(1);
    expect(operations.createStation).toHaveBeenCalledWith(
      expect.anything(),
      "77",
      6,
    );
    const pool = await getPool();
    expect(pool?.tableNumbers).toEqual(["1", "2", "6"]);
    expect(pool?.pendingStationNumbers ?? []).toEqual([]);
    const card = await getCard();
    expect(card?.tableNumber).toBe("6");
    expect(card?.tableLocalOnly).toBe(true);
    const tableGroup = within(modal).getByRole("group", { name: "対戦台" });
    expect(
      within(tableGroup).getByRole("button", { name: "卓 6" }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("adds a registered number without creating it (US1-2)", async () => {
    await seedPool(["1"]);
    vi.mocked(operations.fetchStationList).mockResolvedValue(
      registeredStations,
    );
    const user = userEvent.setup();
    render(<App />);
    await acknowledgeNotice(user);

    const modal = await openEditModal(user);
    const input = await openAddForm(user, modal);
    await waitFor(() => expect(input.value).toBe("6"));
    await user.clear(input);
    await user.type(input, "5");
    await user.click(within(modal).getByRole("button", { name: "追加" }));

    await waitFor(async () =>
      expect((await getPool())?.tableNumbers).toEqual(["1", "5"]),
    );
    expect(operations.createStation).not.toHaveBeenCalled();
    expect((await getCard())?.tableNumber).toBe("5");
  });

  it("rejects numbers already in the pool and invalid numbers without changes (US1-4, FR-006)", async () => {
    await seedPool(["1", "2"]);
    vi.mocked(operations.fetchStationList).mockResolvedValue(
      registeredStations,
    );
    const user = userEvent.setup();
    render(<App />);
    await acknowledgeNotice(user);

    const modal = await openEditModal(user);
    const input = await openAddForm(user, modal);
    await waitFor(() => expect(input.value).toBe("6"));

    await user.clear(input);
    await user.type(input, "2");
    await user.click(within(modal).getByRole("button", { name: "追加" }));
    expect(await within(modal).findByRole("alert")).toHaveTextContent(
      "対戦台 2 はこのプールに既にあります。",
    );

    await user.clear(input);
    await user.type(input, "0");
    await user.click(within(modal).getByRole("button", { name: "追加" }));
    expect(await within(modal).findByRole("alert")).toHaveTextContent(
      "1以上の整数",
    );

    expect((await getPool())?.tableNumbers).toEqual(["1", "2"]);
    expect((await getCard())?.tableNumber).toBeNull();
    expect(operations.createStation).not.toHaveBeenCalled();
  });

  it("adds the table as unregistered when start.gg is unreachable, with a strong warning (US1-5, FR-007/FR-007a)", async () => {
    await seedPool(["1", "4"]);
    vi.mocked(operations.fetchStationList).mockRejectedValue(
      new Error("Network request failed"),
    );
    const user = userEvent.setup();
    render(<App />);
    await acknowledgeNotice(user);

    const modal = await openEditModal(user);
    const input = await openAddForm(user, modal);
    // 一覧が取れないので、プールの対戦台の最大番号+1。
    await waitFor(() => expect(input.value).toBe("5"));
    await user.click(within(modal).getByRole("button", { name: "追加" }));

    expect(
      await within(modal).findByText(
        /⚠️ 対戦台 5 はまだ start.gg に登録されていません/,
      ),
    ).toBeInTheDocument();
    const pool = await getPool();
    expect(pool?.tableNumbers).toEqual(["1", "4", "5"]);
    expect(pool?.pendingStationNumbers).toEqual(["5"]);
    expect((await getCard())?.tableNumber).toBe("5");

    const tableGroup = within(modal).getByRole("group", { name: "対戦台" });
    expect(
      within(tableGroup).getByRole("button", {
        name: "卓 5（start.gg未登録）",
      }),
    ).toBeInTheDocument();

    // 画面上部のスナックバー(同期不良を待たずにすぐ出る)。
    const snackbar = await waitFor(() => {
      const element = document.querySelector(".sync-status-snackbar--warning");
      if (!element) throw new Error("warning snackbar not shown");
      return element;
    });
    expect(snackbar).toHaveTextContent(
      "⚠️ 対戦台 5 はまだ start.gg に登録されていません。",
    );
  });

  it("registers the unregistered table and pushes the assignment on the next sync (US1-6, FR-007b)", async () => {
    await seedPool(["1"]);
    vi.mocked(operations.fetchStationList).mockRejectedValue(
      new Error("Network request failed"),
    );
    const user = userEvent.setup();
    render(<App />);
    await acknowledgeNotice(user);

    const modal = await openEditModal(user);
    const input = await openAddForm(user, modal);
    await waitFor(() => expect(input.value).toBe("2"));
    await user.click(within(modal).getByRole("button", { name: "追加" }));
    await waitFor(async () =>
      expect((await getPool())?.pendingStationNumbers).toEqual(["2"]),
    );
    await user.click(within(modal).getByRole("button", { name: "閉じる" }));

    // 電波が戻った: start.ggには番号2が無いので登録される。
    vi.mocked(operations.fetchStationList).mockResolvedValue({
      tournamentId: "77",
      stations: [{ stationId: "station-1", number: "1" }],
      truncated: false,
    });
    vi.mocked(operations.createStation).mockResolvedValue({
      stationId: "station-new",
      number: "2",
    });
    await selectMenu(user, "今すぐ同期");

    await waitFor(async () =>
      expect((await getPool())?.pendingStationNumbers).toEqual([]),
    );
    expect(operations.createStation).toHaveBeenCalledWith(
      expect.anything(),
      "77",
      2,
    );
    await waitFor(() =>
      expect(operations.assignStationToSet).toHaveBeenCalledWith(
        expect.anything(),
        "card-1",
        "station-new",
      ),
    );
    await waitFor(() =>
      expect(
        document.querySelector(".sync-status-snackbar--warning"),
      ).toBeNull(),
    );
  });

  it("shows the table selector with only 未設定 and ＋ 追加 when the pool has no tables (US2)", async () => {
    await seedPool([]);
    vi.mocked(operations.fetchStationList).mockResolvedValue({
      tournamentId: "77",
      stations: [],
      truncated: false,
    });
    vi.mocked(operations.createStation).mockResolvedValue({
      stationId: "station-1",
      number: "1",
    });
    const user = userEvent.setup();
    render(<App />);
    await acknowledgeNotice(user);

    const modal = await openEditModal(user);
    const tableGroup = within(modal).getByRole("group", { name: "対戦台" });
    expect(
      within(tableGroup)
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["未設定", "＋ 追加"]);

    const input = await openAddForm(user, modal);
    await waitFor(() => expect(input.value).toBe("1"));
    await user.click(within(modal).getByRole("button", { name: "追加" }));

    await waitFor(async () =>
      expect((await getPool())?.tableNumbers).toEqual(["1"]),
    );
    expect((await getCard())?.tableNumber).toBe("1");
    // 台状況にも、管理画面で選んだ場合と同様に出る(US2-2)。
    await user.click(within(modal).getByRole("button", { name: "閉じる" }));
    await user.click(screen.getByRole("button", { name: "台状況" }));
    expect(screen.getByRole("button", { name: /^卓 1/ })).toBeInTheDocument();
  });

  it("does not offer ＋ 追加 when onAddTable is not given (e.g. CallMatchModal)", async () => {
    await seedPool(["1"]);
    const card = await getCard();
    if (!card) throw new Error("card not found");
    render(
      <TableChips
        card={MatchCardSchema.parse(card)}
        tableNumbers={["1"]}
        matchCards={[]}
        value={null}
        onSelect={() => {}}
        enforceOccupancy
        label="次戦の対戦台"
      />,
    );
    expect(
      screen.queryByRole("button", { name: "＋ 追加" }),
    ).not.toBeInTheDocument();
  });
});
