import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../../src/app/App.js";
import type { Entrant } from "../../../src/domain/entities/entrant.js";
import type { MatchCard } from "../../../src/domain/entities/matchCard.js";
import { runSync } from "../../../src/features/sync/syncRunner.js";
import { SINGLETON_KEY, getDb } from "../../../src/infra/storage/db.js";

/**
 * ユーザーフィードバック(2026-10-20、スマパでの報告): 結果・状態は
 * アプリからだけでなく、start.gg側(TOの画面・選手の自己報告等)からも
 * 入力される。start.gg側で先に状態が進んだ場合でも、アプリのローカル
 * データがstart.ggに追従することを確認する。
 */

vi.mock("../../../src/infra/startgg/operations.js", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../../../src/infra/startgg/operations.js")
    >();
  return {
    ...actual,
    fetchEventRules: vi.fn().mockResolvedValue(""),
    fetchPoolDetail: vi.fn(),
    reportMatchResult: vi.fn(),
    markSetInProgress: vi.fn().mockResolvedValue(undefined),
    markSetCalled: vi.fn().mockResolvedValue(undefined),
    resetSet: vi.fn().mockResolvedValue(undefined),
    assignStationToSet: vi.fn().mockResolvedValue(undefined),
    fetchStations: vi.fn().mockResolvedValue([]),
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

function makeCard(overrides: Partial<MatchCard> & { id: string }): MatchCard {
  return {
    poolId: "pool-1",
    identifier: "A",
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
    entrant1Score: null,
    entrant2Score: null,
    entrant1DQ: false,
    entrant2DQ: false,
    entrant1W: false,
    entrant2W: false,
    statusLocalOnly: false,
    tableLocalOnly: false,
    isStreamed: false,
    correctionOf: null,
    discardedLocalResult: null,
    ...overrides,
  };
}

function makeEntrant(id: string, name: string): Entrant {
  return {
    id,
    poolId: "pool-1",
    name,
    attendance: "PRESENT",
    attendanceRecordedAt: null,
    poolFinished: false,
    seed: null,
    awayPeriods: [],
  };
}

const ENTRANTS = [makeEntrant("e1", "Alice"), makeEntrant("e2", "Bob")];

async function seed(cards: MatchCard[], entrants: Entrant[] = ENTRANTS) {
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
    bracketType: "DOUBLE_ELIMINATION",
    staffName: null,
    lastSyncedAt: null,
    onboardingCompletedAt: new Date().toISOString(),
    progressStartedAt: new Date().toISOString(),
    tableNumbers: ["1"],
  });
  for (const entrant of entrants) {
    await db.put("entrants", entrant);
  }
  for (const card of cards) {
    await db.put("matchCards", card);
  }
}

function remoteDetail(cards: MatchCard[], entrants: Entrant[] = ENTRANTS) {
  return {
    poolId: "pool-1",
    displayIdentifier: "Pool 1",
    bracketType: "DOUBLE_ELIMINATION" as const,
    matchCards: cards,
    entrants,
  };
}

describe("Sync with results/status entered outside the app (start.gg)", () => {
  beforeEach(async () => {
    await resetDb();
    vi.mocked(operations.fetchPoolDetail).mockReset();
    vi.mocked(operations.reportMatchResult).mockReset();
    vi.mocked(operations.markSetInProgress)
      .mockReset()
      .mockResolvedValue(undefined);
    vi.mocked(operations.markSetCalled)
      .mockReset()
      .mockResolvedValue(undefined);
    vi.mocked(operations.resetSet).mockReset().mockResolvedValue(undefined);
  });

  it("switches a card stuck in local IN_PROGRESS to COMPLETED once the result is entered on start.gg (reported bug at Smash Party: LR1/LR2 never left 進行中)", async () => {
    await seed([
      makeCard({ id: "s1", status: "IN_PROGRESS", statusLocalOnly: true }),
    ]);
    vi.mocked(operations.fetchPoolDetail).mockResolvedValue(
      remoteDetail([
        makeCard({ id: "s1", status: "COMPLETED", winnerId: "e1" }),
      ]),
    );

    const result = await runSync();

    expect(result.success).toBe(true);
    // 完了済みのセットへmarkSetInProgressを送らない。
    expect(operations.markSetInProgress).not.toHaveBeenCalled();
    const db = await getDb();
    const card = await db.get("matchCards", "s1");
    expect(card?.status).toBe("COMPLETED");
    expect(card?.winnerId).toBe("e1");
    expect(card?.statusLocalOnly).toBe(false);
    expect((await db.get("syncStatus", "pool-1"))?.pendingChangeCount).toBe(0);
  });

  it("pushes a locally called set with markSetCalled (start.gg yellow), not markSetInProgress (2026-11-08)", async () => {
    await seed([
      makeCard({ id: "s1", status: "CALLED", statusLocalOnly: true }),
    ]);
    vi.mocked(operations.fetchPoolDetail).mockResolvedValue(
      remoteDetail([makeCard({ id: "s1" })]),
    );

    const result = await runSync();

    expect(result.success).toBe(true);
    expect(operations.markSetCalled).toHaveBeenCalledWith(
      expect.anything(),
      "s1",
    );
    expect(operations.markSetInProgress).not.toHaveBeenCalled();
    const card = await (await getDb()).get("matchCards", "s1");
    expect(card?.statusLocalOnly).toBe(false);
  });

  it("still pushes IN_PROGRESS when start.gg is only CALLED (keeps the local, further-ahead status pending)", async () => {
    await seed([
      makeCard({ id: "s1", status: "IN_PROGRESS", statusLocalOnly: true }),
    ]);
    vi.mocked(operations.fetchPoolDetail).mockResolvedValue(
      remoteDetail([makeCard({ id: "s1", status: "CALLED" })]),
    );
    vi.mocked(operations.markSetInProgress).mockRejectedValue(
      new Error("network"),
    );

    await runSync();

    expect(operations.markSetInProgress).toHaveBeenCalledTimes(1);
    const card = await (await getDb()).get("matchCards", "s1");
    // 送信に失敗しても、start.gg側の(手前の)CALLEDで巻き戻さない。
    expect(card?.status).toBe("IN_PROGRESS");
    expect(card?.statusLocalOnly).toBe(true);
  });

  it("adopts IN_PROGRESS from start.gg over a pending local CALLED, without sending markSetCalled", async () => {
    await seed([
      makeCard({ id: "s1", status: "CALLED", statusLocalOnly: true }),
    ]);
    vi.mocked(operations.fetchPoolDetail).mockResolvedValue(
      remoteDetail([makeCard({ id: "s1", status: "IN_PROGRESS" })]),
    );

    await runSync();

    expect(operations.markSetCalled).not.toHaveBeenCalled();
    const card = await (await getDb()).get("matchCards", "s1");
    expect(card?.status).toBe("IN_PROGRESS");
    expect(card?.statusLocalOnly).toBe(false);
  });

  it("stops retrying markSetInProgress once the set was already started on start.gg", async () => {
    await seed([
      makeCard({ id: "s1", status: "IN_PROGRESS", statusLocalOnly: true }),
    ]);
    vi.mocked(operations.fetchPoolDetail).mockResolvedValue(
      remoteDetail([makeCard({ id: "s1", status: "IN_PROGRESS" })]),
    );
    vi.mocked(operations.markSetInProgress).mockRejectedValue(
      new Error("Set is already started"),
    );

    const result = await runSync();

    expect(result.success).toBe(true);
    const card = await (await getDb()).get("matchCards", "s1");
    expect(card?.status).toBe("IN_PROGRESS");
    expect(card?.statusLocalOnly).toBe(false);
  });

  it("discards an unsent local result when start.gg already has a different result, and records it for the notice modal", async () => {
    await seed([
      makeCard({
        id: "s1",
        status: "COMPLETED",
        winnerId: "e1",
        score: "2-1",
        entrant1Score: 2,
        entrant2Score: 1,
        localOnly: true,
      }),
    ]);
    vi.mocked(operations.fetchPoolDetail).mockResolvedValue(
      remoteDetail([
        makeCard({ id: "s1", status: "COMPLETED", winnerId: "e2" }),
      ]),
    );

    const result = await runSync();

    expect(result.success).toBe(true);
    // start.gg側の結果をアプリの結果で上書きしない。
    expect(operations.reportMatchResult).not.toHaveBeenCalled();
    const card = await (await getDb()).get("matchCards", "s1");
    expect(card?.winnerId).toBe("e2");
    expect(card?.localOnly).toBe(false);
    // 破棄した結果のスコアを新しい勝者と組み合わせて表示しない。
    expect(card?.entrant1Score).toBeNull();
    expect(card?.entrant2Score).toBeNull();
    expect(card?.discardedLocalResult?.winnerId).toBe("e1");
    expect(card?.discardedLocalResult?.score).toBe("2-1");
  });

  // ユーザーフィードバック(2026-11-09): 「結果を間違えたときにうまく修正
  // できない」(修正を保存すると「アプリで入力した結果を破棄しました」と
  // 出て元に戻る)。送信済みの結果の修正は、start.gg側がCOMPLETED(修正前の
  // 結果)でも送る。
  describe("correcting an already-synced result", () => {
    const corrected = makeCard({
      id: "s1",
      status: "COMPLETED",
      winnerId: "e2",
      score: "1-2",
      entrant1Score: 1,
      entrant2Score: 2,
      localOnly: true,
      correctionOf: { winnerId: "e1", score: "2-0" },
    });
    const originalOnStartgg = makeCard({
      id: "s1",
      status: "COMPLETED",
      winnerId: "e1",
      entrant1Score: 2,
      entrant2Score: 0,
    });

    it("resets the set and reports the corrected result, keeping it (no discard modal)", async () => {
      await seed([corrected]);
      vi.mocked(operations.fetchPoolDetail)
        .mockResolvedValueOnce(remoteDetail([originalOnStartgg]))
        .mockResolvedValue(
          remoteDetail([
            makeCard({
              id: "s1",
              status: "COMPLETED",
              winnerId: "e2",
              entrant1Score: 1,
              entrant2Score: 2,
            }),
          ]),
        );
      vi.mocked(operations.reportMatchResult).mockResolvedValue({
        winnerId: "e2",
        score: "1-2",
        status: "COMPLETED",
      });

      const result = await runSync();

      expect(result.success).toBe(true);
      expect(operations.resetSet).toHaveBeenCalledWith(expect.anything(), "s1");
      expect(operations.reportMatchResult).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ setId: "s1", winnerId: "e2" }),
      );
      expect(
        vi.mocked(operations.resetSet).mock.invocationCallOrder[0],
      ).toBeLessThan(
        vi.mocked(operations.reportMatchResult).mock.invocationCallOrder[0],
      );
      const card = await (await getDb()).get("matchCards", "s1");
      expect(card?.winnerId).toBe("e2");
      expect(card?.localOnly).toBe(false);
      expect(card?.correctionOf).toBeNull();
      expect(card?.discardedLocalResult).toBeNull();
    });

    it("keeps a correction made while the original result is being sent, and sends it on the next sync", async () => {
      const original = makeCard({
        id: "s1",
        status: "COMPLETED",
        winnerId: "e1",
        score: "2-0",
        entrant1Score: 2,
        entrant2Score: 0,
        localOnly: true,
        tableNumber: "1",
        tableLocalOnly: true,
      });
      await seed([original]);
      const db = await getDb();
      vi.mocked(operations.fetchPoolDetail)
        .mockResolvedValueOnce(remoteDetail([makeCard({ id: "s1" })]))
        .mockResolvedValue(remoteDetail([originalOnStartgg]));
      vi.mocked(operations.reportMatchResult).mockImplementationOnce(
        async () => {
          await db.put("matchCards", {
            ...original,
            winnerId: "e2",
            score: "1-2",
            entrant1Score: 1,
            entrant2Score: 2,
            editHistory: [
              {
                editedAt: new Date().toISOString(),
                previousWinnerId: "e1",
                previousScore: "2-0",
                editedBy: null,
              },
            ],
          });
          return { winnerId: "e1", score: "2-0", status: "COMPLETED" };
        },
      );

      await runSync();

      const card = await db.get("matchCards", "s1");
      expect(card?.winnerId).toBe("e2");
      expect(card?.localOnly).toBe(true);
      expect(card?.correctionOf).toEqual({ winnerId: "e1", score: "2-0" });
      expect(card?.discardedLocalResult).toBeNull();

      vi.mocked(operations.reportMatchResult).mockResolvedValue({
        winnerId: "e2",
        score: "1-2",
        status: "COMPLETED",
      });
      await runSync();
      expect(operations.resetSet).toHaveBeenCalledTimes(1);
      expect(operations.reportMatchResult).toHaveBeenLastCalledWith(
        expect.anything(),
        expect.objectContaining({ setId: "s1", winnerId: "e2" }),
      );
    });

    it("keeps the correction pending (not discarded) when sending it fails, and retries next sync", async () => {
      await seed([corrected]);
      vi.mocked(operations.fetchPoolDetail).mockResolvedValue(
        remoteDetail([originalOnStartgg]),
      );
      vi.mocked(operations.resetSet).mockRejectedValue(new Error("network"));

      const result = await runSync();

      expect(result.success).toBe(false);
      const db = await getDb();
      const card = await db.get("matchCards", "s1");
      expect(card?.winnerId).toBe("e2");
      expect(card?.localOnly).toBe(true);
      expect(card?.correctionOf).toEqual({ winnerId: "e1", score: "2-0" });
      expect(card?.discardedLocalResult).toBeNull();
      expect((await db.get("syncStatus", "pool-1"))?.pendingChangeCount).toBe(
        1,
      );
    });

    it("follows start.gg (does not send) when the result was changed on start.gg after the app's correction", async () => {
      // アプリで「Bob勝ち」に直した後、送信前にstart.gg側でも誰かが
      // 直していた(修正前の「Alice勝ち」ではなくなっている)。
      await seed([corrected]);
      vi.mocked(operations.fetchPoolDetail).mockResolvedValue(
        remoteDetail([
          makeCard({
            id: "s1",
            status: "COMPLETED",
            winnerId: "e2",
            entrant1Score: 0,
            entrant2Score: 2,
          }),
        ]),
      );

      await runSync();

      expect(operations.resetSet).not.toHaveBeenCalled();
      expect(operations.reportMatchResult).not.toHaveBeenCalled();
      const card = await (await getDb()).get("matchCards", "s1");
      expect(card?.winnerId).toBe("e2");
      expect(card?.entrant2Score).toBe(2);
      expect(card?.localOnly).toBe(false);
      expect(card?.correctionOf).toBeNull();
    });
  });

  it("does not record a discarded result when start.gg has the same winner (keeps local scores)", async () => {
    await seed([
      makeCard({
        id: "s1",
        status: "COMPLETED",
        winnerId: "e1",
        entrant1Score: 2,
        entrant2Score: 0,
        localOnly: true,
      }),
    ]);
    vi.mocked(operations.fetchPoolDetail).mockResolvedValue(
      remoteDetail([
        makeCard({ id: "s1", status: "COMPLETED", winnerId: "e1" }),
      ]),
    );

    await runSync();

    expect(operations.reportMatchResult).not.toHaveBeenCalled();
    const card = await (await getDb()).get("matchCards", "s1");
    expect(card?.localOnly).toBe(false);
    expect(card?.discardedLocalResult).toBeNull();
    expect(card?.entrant1Score).toBe(2);
  });

  it("clears local scores when the winner is changed or reset on start.gg", async () => {
    await seed([
      makeCard({
        id: "s1",
        status: "COMPLETED",
        winnerId: "e1",
        entrant1Score: 2,
        entrant2Score: 1,
      }),
    ]);
    vi.mocked(operations.fetchPoolDetail).mockResolvedValue(
      remoteDetail([makeCard({ id: "s1" })]),
    );

    await runSync();

    const card = await (await getDb()).get("matchCards", "s1");
    expect(card?.status).toBe("NOT_STARTED");
    expect(card?.winnerId).toBeNull();
    expect(card?.entrant1Score).toBeNull();
    expect(card?.entrant2Score).toBeNull();
  });

  it("shows the per-slot score of a result entered on start.gg (reported: 'Player44 2-1 Player53' showed only W)", async () => {
    await seed([makeCard({ id: "s1" })]);
    vi.mocked(operations.fetchPoolDetail).mockResolvedValue(
      remoteDetail([
        makeCard({
          id: "s1",
          status: "COMPLETED",
          winnerId: "e1",
          entrant1Score: 2,
          entrant2Score: 1,
        }),
      ]),
    );

    await runSync();

    const card = await (await getDb()).get("matchCards", "s1");
    expect(card?.entrant1Score).toBe(2);
    expect(card?.entrant2Score).toBe(1);
  });

  it("adopts a score corrected on start.gg even when the winner is unchanged", async () => {
    await seed([
      makeCard({
        id: "s1",
        status: "COMPLETED",
        winnerId: "e1",
        entrant1Score: 2,
        entrant2Score: 0,
      }),
    ]);
    vi.mocked(operations.fetchPoolDetail).mockResolvedValue(
      remoteDetail([
        makeCard({
          id: "s1",
          status: "COMPLETED",
          winnerId: "e1",
          entrant1Score: 2,
          entrant2Score: 1,
        }),
      ]),
    );

    await runSync();

    const card = await (await getDb()).get("matchCards", "s1");
    expect(card?.entrant2Score).toBe(1);
  });

  it("locks and unlocks a completed card as its successor progresses or is reset on start.gg", async () => {
    const completed = makeCard({
      id: "s1",
      status: "COMPLETED",
      winnerId: "e1",
    });
    const successor = makeCard({
      id: "s2",
      identifier: "B",
      round: 2,
      entrant2Id: null,
    });
    await seed([completed, successor]);
    vi.mocked(operations.fetchPoolDetail).mockResolvedValue(
      remoteDetail([completed, { ...successor, status: "IN_PROGRESS" }]),
    );

    await runSync();
    const db = await getDb();
    expect((await db.get("matchCards", "s1"))?.isLocked).toBe(true);

    vi.mocked(operations.fetchPoolDetail).mockResolvedValue(
      remoteDetail([completed, successor]),
    );
    await runSync();
    expect((await db.get("matchCards", "s1"))?.isLocked).toBe(false);
  });

  it("removes entrants that were removed from the pool on start.gg", async () => {
    await seed([], [...ENTRANTS, makeEntrant("e3", "Dave")]);
    vi.mocked(operations.fetchPoolDetail).mockResolvedValue(
      remoteDetail([makeCard({ id: "s1" })]),
    );

    await runSync();

    expect(await (await getDb()).get("entrants", "e3")).toBeUndefined();
  });

  it("shows a modal for a discarded local result until it is acknowledged", async () => {
    // 同期は走らせない(fetchPoolDetailが失敗する)状態で、既に破棄が記録
    // されているカードを持つプール進行画面を開く。
    vi.mocked(operations.fetchPoolDetail).mockRejectedValue(
      new Error("offline"),
    );
    await seed([
      makeCard({
        id: "s1",
        status: "COMPLETED",
        winnerId: "e2",
        discardedLocalResult: {
          winnerId: "e1",
          score: "2-1",
          discardedAt: new Date().toISOString(),
        },
      }),
    ]);
    vi.mocked(operations.fetchEventRules).mockRejectedValue(
      new Error("offline"),
    );
    const user = userEvent.setup();
    render(<App />);
    await screen.findByText(/進行ルールが設定されていません/);
    await user.click(
      screen.getByRole("button", { name: "内容を確認しました" }),
    );

    await screen.findByText("アプリで入力した結果を破棄しました");
    expect(
      screen.getByText(/Set A: アプリの勝者 Alice → start.ggの勝者 Bob/),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "確認" }));

    expect(
      screen.queryByText("アプリで入力した結果を破棄しました"),
    ).not.toBeInTheDocument();
    const card = await (await getDb()).get("matchCards", "s1");
    expect(card?.discardedLocalResult).toBeNull();
  });
});
