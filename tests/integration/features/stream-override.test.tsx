import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../../src/app/App.js";
import { resetLastKnownStationsForTest } from "../../../src/features/stations/addStation.js";
import { SINGLETON_KEY, getDb } from "../../../src/infra/storage/db.js";
import { selectMenu } from "./screenHelpers.js";

vi.mock("../../../src/infra/startgg/operations.js", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../../../src/infra/startgg/operations.js")
    >();
  return {
    ...actual,
    fetchEventRules: vi.fn().mockRejectedValue(new Error("offline")),
    fetchPoolDetail: vi.fn(),
    fetchStationList: vi.fn(),
    fetchStations: vi.fn().mockResolvedValue([]),
    createStation: vi.fn(),
    assignStationToSet: vi.fn(),
    reportMatchResult: vi.fn(),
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

const baseCard = {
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
};

async function seed({
  status = "NOT_STARTED",
  tableNumbers = ["1", "2"],
  pendingStationNumbers = [] as string[],
  winnerId = null as string | null,
} = {}) {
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
    pendingStationNumbers,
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
  await db.put("matchCards", { ...baseCard, status, winnerId });
}

const stationList = {
  tournamentId: "77",
  stations: [
    { stationId: "station-1", number: "1" },
    { stationId: "station-2", number: "2" },
  ],
  truncated: false,
};

function remoteDetail(overrides: Record<string, unknown> = {}) {
  return {
    poolId: "pool-1",
    displayIdentifier: "Pool 1",
    bracketType: "SINGLE_ELIMINATION" as const,
    matchCards: [
      {
        ...baseCard,
        entrant1SourcePlacement: null,
        entrant2SourcePlacement: null,
        entrant1Score: null,
        entrant2Score: null,
        entrant1DQ: false,
        entrant2DQ: false,
        entrant1W: false,
        entrant2W: false,
        statusLocalOnly: false,
        tableLocalOnly: false,
        streamOverride: null,
        correctionOf: null,
        discardedLocalResult: null,
        ...overrides,
      },
    ],
    entrants: [],
  };
}

async function tapCard(user: ReturnType<typeof userEvent.setup>) {
  const card = (await screen.findByText("WF")).closest("li");
  if (!card) throw new Error("card not found");
  await user.click(card);
}

async function openOverrideModal(user: ReturnType<typeof userEvent.setup>) {
  await tapCard(user);
  const heading = await screen.findByRole("heading", {
    name: "⚠️ WF: 配信台から外して結果を入力しますか?",
  });
  return heading.closest(".app-modal") as HTMLElement;
}

async function getCard() {
  return (await getDb()).get("matchCards", "card-1");
}

describe("006-stream-unassign-for-result: overriding the stream with a table", () => {
  beforeEach(async () => {
    await resetDb();
    resetLastKnownStationsForTest();
    vi.mocked(operations.fetchPoolDetail).mockReset();
    vi.mocked(operations.fetchPoolDetail).mockResolvedValue(remoteDetail());
    vi.mocked(operations.fetchStationList).mockReset();
    vi.mocked(operations.fetchStationList).mockResolvedValue(stationList);
    vi.mocked(operations.assignStationToSet).mockReset();
    vi.mocked(operations.assignStationToSet).mockResolvedValue(undefined);
    vi.mocked(operations.createStation).mockReset();
  });

  it("opens a strongly-styled confirmation modal with the reminder (US1-1, US2-1)", async () => {
    await seed();
    const user = userEvent.setup();
    render(<App />);
    await acknowledgeNotice(user);

    const modal = await openOverrideModal(user);
    expect(modal).toHaveClass("stream-override-modal");
    expect(
      within(modal).getByText(
        /プールで試合中である、もしくは、プールで試合が終わったことを必ずこのタイミングで再確認してください。/,
      ),
    ).toBeInTheDocument();
    expect(
      within(modal).getByText(/配信担当者にも確認してください/),
    ).toBeInTheDocument();
  });

  it("offers only registered pool tables and requires a selection (US1-6)", async () => {
    await seed({ tableNumbers: ["1", "2", "9"], pendingStationNumbers: ["9"] });
    const user = userEvent.setup();
    render(<App />);
    await acknowledgeNotice(user);

    const modal = await openOverrideModal(user);
    const group = within(modal).getByRole("group", {
      name: "進行に使う対戦台",
    });
    expect(
      within(group).getByRole("button", { name: "卓 1" }),
    ).toBeInTheDocument();
    expect(
      within(group).queryByRole("button", { name: /卓 9/ }),
    ).not.toBeInTheDocument();
    expect(
      within(modal).getByRole("button", { name: "外して続ける" }),
    ).toBeDisabled();
  });

  it("assigns the table on start.gg, unlocks the card and opens the edit modal (US1-2)", async () => {
    await seed();
    const user = userEvent.setup();
    render(<App />);
    await acknowledgeNotice(user);

    const modal = await openOverrideModal(user);
    const group = within(modal).getByRole("group", {
      name: "進行に使う対戦台",
    });
    await user.click(within(group).getByRole("button", { name: "卓 2" }));
    await user.click(
      within(modal).getByRole("button", { name: "外して続ける" }),
    );

    expect(
      await screen.findByRole("heading", { name: "WFの呼び出し" }),
    ).toBeInTheDocument();
    expect(operations.assignStationToSet).toHaveBeenCalledWith(
      expect.anything(),
      "card-1",
      "station-2",
    );
    const saved = await getCard();
    expect(saved).toMatchObject({
      tableNumber: "2",
      tableLocalOnly: false,
      streamOverride: { streamId: "st-1" },
    });
    expect(screen.queryByText("配信予定")).not.toBeInTheDocument();
  });

  it("does not let a table used by another match be chosen", async () => {
    await seed();
    await (await getDb()).put("matchCards", {
      ...baseCard,
      id: "card-2",
      identifier: "LF",
      status: "IN_PROGRESS",
      tableNumber: "1",
      isStreamed: false,
      streamId: null,
    });
    const user = userEvent.setup();
    render(<App />);
    await acknowledgeNotice(user);

    const modal = await openOverrideModal(user);
    const group = within(modal).getByRole("group", {
      name: "進行に使う対戦台",
    });
    expect(within(group).getByRole("button", { name: /^卓 1/ })).toBeDisabled();
    await user.click(within(group).getByRole("button", { name: "卓 2" }));
    expect(
      within(modal).getByRole("button", { name: "外して続ける" }),
    ).toBeEnabled();
  });

  it("changes nothing on cancel (US1-3)", async () => {
    await seed();
    const user = userEvent.setup();
    render(<App />);
    await acknowledgeNotice(user);

    const modal = await openOverrideModal(user);
    await user.click(within(modal).getByRole("button", { name: "キャンセル" }));

    expect(operations.assignStationToSet).not.toHaveBeenCalled();
    expect((await getCard())?.streamOverride ?? null).toBeNull();
    expect(screen.getByText("配信予定")).toBeInTheDocument();
  });

  it("can add a table from inside the modal and use it (US1-6)", async () => {
    await seed({ tableNumbers: ["1"] });
    vi.mocked(operations.createStation).mockResolvedValue({
      stationId: "station-3",
      number: "3",
    });
    const user = userEvent.setup();
    render(<App />);
    await acknowledgeNotice(user);

    const modal = await openOverrideModal(user);
    const group = within(modal).getByRole("group", {
      name: "進行に使う対戦台",
    });
    await user.click(within(group).getByRole("button", { name: "＋ 追加" }));
    const input = within(modal).getByLabelText(
      "追加する対戦台の番号",
    ) as HTMLInputElement;
    await waitFor(() => expect(input.value).toBe("3"));
    await user.click(within(modal).getByRole("button", { name: "追加" }));

    await waitFor(() =>
      expect(
        within(group).getByRole("button", { name: "卓 3" }),
      ).toHaveAttribute("aria-pressed", "true"),
    );
    vi.mocked(operations.fetchStationList).mockResolvedValue({
      ...stationList,
      stations: [
        ...stationList.stations,
        { stationId: "station-3", number: "3" },
      ],
    });
    await user.click(
      within(modal).getByRole("button", { name: "外して続ける" }),
    );

    await screen.findByRole("heading", { name: "WFの呼び出し" });
    expect(operations.assignStationToSet).toHaveBeenCalledWith(
      expect.anything(),
      "card-1",
      "station-3",
    );
  });

  it("stays unlocked after a sync with the same stream, and locks again for a different stream (US1-4, FR-005a)", async () => {
    await seed();
    const user = userEvent.setup();
    render(<App />);
    await acknowledgeNotice(user);

    const modal = await openOverrideModal(user);
    const group = within(modal).getByRole("group", {
      name: "進行に使う対戦台",
    });
    await user.click(within(group).getByRole("button", { name: "卓 1" }));
    await user.click(
      within(modal).getByRole("button", { name: "外して続ける" }),
    );
    const editHeading = await screen.findByRole("heading", {
      name: "WFの呼び出し",
    });
    await user.click(
      within(editHeading.closest(".app-modal") as HTMLElement).getByRole(
        "button",
        { name: "閉じる" },
      ),
    );

    vi.mocked(operations.fetchPoolDetail).mockResolvedValue(
      remoteDetail({ tableNumber: "1" }),
    );
    await selectMenu(user, "今すぐ同期");
    await screen.findByText("同期しました");
    expect((await getCard())?.streamOverride).toMatchObject({
      streamId: "st-1",
    });
    expect(screen.queryByText("配信予定")).not.toBeInTheDocument();

    vi.mocked(operations.fetchPoolDetail).mockResolvedValue(
      remoteDetail({ tableNumber: "1", streamId: "st-2" }),
    );
    await selectMenu(user, "今すぐ同期");
    // 別の配信になった: 上書きの記録(st-1)と一致しないため再びロックされる。
    await waitFor(async () => expect((await getCard())?.streamId).toBe("st-2"));
    expect((await getCard())?.streamOverride).toMatchObject({
      streamId: "st-1",
    });
    // 画面は5秒ごとの読み直しで反映される。
    await waitFor(
      () => expect(screen.getByText("配信予定")).toBeInTheDocument(),
      { timeout: 7000 },
    );
  }, 15000);

  it("keeps the lock and shows the reason when assigning fails (US2-3)", async () => {
    await seed();
    vi.mocked(operations.assignStationToSet).mockRejectedValue(
      new Error("Unauthorized"),
    );
    const user = userEvent.setup();
    render(<App />);
    await acknowledgeNotice(user);

    const modal = await openOverrideModal(user);
    const group = within(modal).getByRole("group", {
      name: "進行に使う対戦台",
    });
    await user.click(within(group).getByRole("button", { name: "卓 1" }));
    await user.click(
      within(modal).getByRole("button", { name: "外して続ける" }),
    );

    expect(await within(modal).findByRole("alert")).toHaveTextContent(
      "対戦台を割り当てられませんでした: Unauthorized",
    );
    expect(
      screen.queryByRole("heading", { name: /^WFの/ }),
    ).not.toBeInTheDocument();
    expect((await getCard())?.streamOverride ?? null).toBeNull();
  });

  it("keeps the lock when start.gg is unreachable", async () => {
    await seed();
    vi.mocked(operations.fetchStationList).mockRejectedValue(
      new Error("offline"),
    );
    const user = userEvent.setup();
    render(<App />);
    await acknowledgeNotice(user);

    const modal = await openOverrideModal(user);
    const group = within(modal).getByRole("group", {
      name: "進行に使う対戦台",
    });
    await user.click(within(group).getByRole("button", { name: "卓 1" }));
    await user.click(
      within(modal).getByRole("button", { name: "外して続ける" }),
    );

    expect(
      await within(modal).findByText(
        /start.ggにつながらないため、配信台を外せません/,
      ),
    ).toBeInTheDocument();
    expect(operations.assignStationToSet).not.toHaveBeenCalled();
  });

  it("does not override when start.gg already has a result (US2-4)", async () => {
    await seed();
    vi.mocked(operations.fetchPoolDetail).mockResolvedValue(
      remoteDetail({ status: "COMPLETED", winnerId: "e2" }),
    );
    const user = userEvent.setup();
    render(<App />);
    await acknowledgeNotice(user);

    const modal = await openOverrideModal(user);
    const group = within(modal).getByRole("group", {
      name: "進行に使う対戦台",
    });
    await user.click(within(group).getByRole("button", { name: "卓 1" }));
    await user.click(
      within(modal).getByRole("button", { name: "外して続ける" }),
    );

    expect(
      await screen.findByText(
        "start.ggで既に結果が入力されています。start.ggの結果を取り込みます。",
      ),
    ).toBeInTheDocument();
    expect(operations.assignStationToSet).not.toHaveBeenCalled();
    await waitFor(async () =>
      expect((await getCard())?.status).toBe("COMPLETED"),
    );
  });

  it.each([
    ["in progress", "IN_PROGRESS", null],
    ["completed", "COMPLETED", "e1"],
  ])(
    "opens nothing for a %s streamed match (US2-2, FR-009/FR-010)",
    async (_label, status, winnerId) => {
      await seed({ status, winnerId });
      const user = userEvent.setup();
      render(<App />);
      await acknowledgeNotice(user);

      await tapCard(user);

      expect(
        screen.queryByRole("heading", { name: /配信台から外して/ }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("heading", { name: /^WFの/ }),
      ).not.toBeInTheDocument();
    },
  );
});
