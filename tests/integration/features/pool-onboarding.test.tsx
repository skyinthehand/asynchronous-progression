import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../../src/app/App.js";
import { SINGLETON_KEY, getDb } from "../../../src/infra/storage/db.js";

vi.mock("../../../src/infra/startgg/operations.js", () => ({
  fetchEventRules: vi.fn().mockResolvedValue("緊急連絡先: 080-1234-5678"),
}));

async function resetDb() {
  const db = await getDb();
  for (const name of db.objectStoreNames) {
    const tx = db.transaction(name, "readwrite");
    await tx.store.clear();
    await tx.done;
  }
}

async function seedFreshPool() {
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
    // ROUND_ROBIN形式は現在非対応(PoolProgressScreen.tsxでブロックされる)
    // なため、オンボーディングウィザードの検証とは無関係な一覧表示形式
    // として"OTHER"を使う(MatchTableへのルーティングはROUND_ROBIN/OTHER
    // 共通)。ただしROUND_ROBIN専用の自動生成は行われなくなるため、
    // 「Alice vs Bob」の対戦カードは明示的に用意する。
    bracketType: "OTHER",
    staffName: null,
    lastSyncedAt: null,
    // 未設定(初回)の状態を再現する。
    onboardingCompletedAt: null,
  });
  // 010-usability-signifiers(#3): 進行ルールは本ツールの設定で記入する
  // ものになった(start.gg から自動では取り込まない)。
  await db.put("notice", {
    tournamentSlug: "impact-major-4",
    body: "緊急連絡先: 080-1234-5678",
    hasEmergencyContact: true,
    lastSyncedAt: null,
  });
  await db.put("entrants", {
    id: "e1",
    poolId: "pool-1",
    name: "Alice",
    attendance: "UNKNOWN",
    attendanceRecordedAt: null,
    poolFinished: false,
    seed: null,
    nextMatch: null,
    awayPeriods: [],
  });
  await db.put("entrants", {
    id: "e2",
    poolId: "pool-1",
    name: "Bob",
    attendance: "UNKNOWN",
    attendanceRecordedAt: null,
    poolFinished: false,
    seed: null,
    nextMatch: null,
    awayPeriods: [],
  });
  await db.put("matchCards", {
    id: "card-1",
    poolId: "pool-1",
    identifier: "R1-1",
    round: 1,
    bracketSide: "N/A",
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
  });
}

async function acknowledgeNotice(user: ReturnType<typeof userEvent.setup>) {
  await user.click(
    await screen.findByRole("button", { name: "内容を確認しました" }),
  );
}

/**
 * 010-usability-signifiers(#7): 初めて開いたときのオンボーディングの
 * モーダル(担当者 → 出欠 → 注意事項)は、プールの画面の上部に常に出す
 * 段階の帯(① 点呼 → ② 注意事項の説明 → ③ 進行)に置き換えた。モーダルは
 * 閉じると二度と出ず、どこまで終わったかが画面から分からなかったため。
 */
describe("Pool stage guide (010-usability-signifiers US1)", () => {
  beforeEach(async () => {
    await resetDb();
    await seedFreshPool();
  });

  async function stageGuide() {
    return (await screen.findByRole("region", {
      name: "進行の段階",
    })) as HTMLElement;
  }

  it("guides through roll call, briefing and progress in order", async () => {
    const user = userEvent.setup();
    render(<App />);
    await acknowledgeNotice(user);

    // ① 点呼
    let guide = await stageGuide();
    expect(
      within(guide).getByRole("button", { name: /点呼/, current: "step" }),
    ).toBeInTheDocument();
    expect(within(guide).getByText(/未確認 2 人/)).toBeInTheDocument();
    await user.click(within(guide).getByRole("button", { name: "点呼をする" }));
    for (const name of ["Alice", "Bob"]) {
      const group = await screen.findByRole("group", {
        name: `${name} の出欠`,
      });
      await user.click(within(group).getByRole("button", { name: "出席" }));
    }

    // ② 注意事項の説明(進行ルールが表示される)
    guide = await stageGuide();
    expect(
      await within(guide).findByRole("button", {
        name: /注意事項の説明/,
        current: "step",
      }),
    ).toBeInTheDocument();
    expect(
      await within(guide).findByText(/緊急連絡先: 080-1234-5678/),
    ).toBeInTheDocument();
    await user.click(
      within(guide).getByRole("button", { name: "説明しました" }),
    );

    // ③ 進行
    expect(
      await within(guide).findByRole("button", {
        name: /進行/,
        current: "step",
      }),
    ).toBeInTheDocument();
    const pool = await (await getDb()).get("pools", "pool-1");
    expect(pool?.noticeExplainedAt).toEqual(expect.any(String));
  });

  it("can skip straight to progress", async () => {
    const user = userEvent.setup();
    render(<App />);
    await acknowledgeNotice(user);

    const guide = await stageGuide();
    await user.click(
      within(guide).getByRole("button", { name: "とばして進行する" }),
    );

    expect(
      await within(guide).findByRole("button", {
        name: /進行/,
        current: "step",
      }),
    ).toBeInTheDocument();
    const pool = await (await getDb()).get("pools", "pool-1");
    expect(pool?.progressStartedAt).toEqual(expect.any(String));
  });

  it("no longer shows the onboarding modal", async () => {
    const user = userEvent.setup();
    render(<App />);
    await acknowledgeNotice(user);

    await stageGuide();
    expect(screen.queryByText(/大会開始前の確認/)).not.toBeInTheDocument();
  });
});
