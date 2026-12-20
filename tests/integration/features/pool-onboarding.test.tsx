import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../../src/app/App.js";
import { SINGLETON_KEY, getDb } from "../../../src/infra/storage/db.js";
import { skipToResultEntry } from "./screenHelpers.js";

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
 * 010-usability-signifiers(#7): 点呼 → 注意事項の説明 → 進行の順に、今の
 * 段階で使うものだけを出す(screen-design.md)。
 */
describe("Pool stages (010-usability-signifiers US1)", () => {
  beforeEach(async () => {
    await resetDb();
    await seedFreshPool();
  });

  async function start() {
    const user = userEvent.setup();
    render(<App />);
    await acknowledgeNotice(user);
    await screen.findByRole("list", { name: "点呼" });
    return user;
  }

  async function markAttendance(
    user: ReturnType<typeof userEvent.setup>,
    name: string,
    label: string,
  ) {
    await user.click(
      within(screen.getByRole("group", { name: `${name} の出欠` })).getByRole(
        "button",
        { name: label },
      ),
    );
  }

  async function finishStages(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole("button", { name: "全員出席にする" }));
    await user.click(
      await screen.findByRole("button", { name: "説明しました" }),
    );
    return screen.findByRole("region", { name: "今やること" });
  }

  it("guides through roll call, briefing and progress in order", async () => {
    const user = await start();

    // ① 点呼: 出欠の一覧だけを出す。
    expect(
      screen.getByRole("heading", { name: "点呼" }).parentElement,
    ).toHaveTextContent("未確認 2 人");
    expect(
      screen.queryByRole("region", { name: "今やること" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "台状況" }),
    ).not.toBeInTheDocument();
    await markAttendance(user, "Alice", "出席");
    await markAttendance(user, "Bob", "出席");

    // ② 注意事項の説明
    expect(
      await screen.findByRole("heading", {
        name: "選手に注意事項を説明してください",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText(/緊急連絡先: 080-1234-5678/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "説明しました" }));

    // ③ 進行: 「今やること」が、呼び出す → 進行中にする → 結果を入力 の順に
    // 替わる。
    const panel = await screen.findByRole("region", { name: "今やること" });
    const pool = await (await getDb()).get("pools", "pool-1");
    expect(pool?.noticeExplainedAt).toEqual(expect.any(String));
    await user.click(
      within(panel).getByRole("button", { name: "卓を選んで呼び出す" }),
    );
    await user.click(
      await screen.findByRole("button", { name: "呼び出し中にする" }),
    );
    await user.click(
      await within(panel).findByRole("button", { name: "進行中にする" }),
    );
    expect(
      await within(panel).findByRole("button", { name: "結果を入力" }),
    ).toBeInTheDocument();
    const card = await (await getDb()).get("matchCards", "card-1");
    expect(card?.status).toBe("IN_PROGRESS");
  });

  it("marks only the unknown entrants present with 全員出席にする", async () => {
    const user = await start();
    await markAttendance(user, "Bob", "欠席");
    await user.click(screen.getByRole("button", { name: "全員出席にする" }));
    await screen.findByRole("button", { name: "説明しました" });

    const entrants = await (await getDb()).getAll("entrants");
    expect(
      Object.fromEntries(entrants.map((e) => [e.name, e.attendance])),
    ).toEqual({ Alice: "PRESENT", Bob: "ABSENT" });
  });

  it("does not offer 全員出席にする in 点呼・離席 during progress", async () => {
    const user = await start();
    await finishStages(user);
    await user.click(screen.getByRole("button", { name: "点呼・離席" }));
    expect(screen.getByRole("list", { name: "選手一覧" })).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "全員出席にする" }),
    ).not.toBeInTheDocument();
  });

  it("does not offer ways around roll call and briefing in the menu", async () => {
    const user = await start();
    await user.click(screen.getByRole("button", { name: "メニュー" }));
    expect(
      screen.getByRole("button", { name: "管理画面" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /進行の画面|とばして/ }),
    ).not.toBeInTheDocument();
  });

  it("shows 本戦案内 with the saved messages once an entrant has finished the pool", async () => {
    const db = await getDb();
    const pool = await db.get("pools", "pool-1");
    const card = await db.get("matchCards", "card-1");
    const notice = (await db.getAll("notice"))[0];
    if (!pool || !card || !notice) throw new Error("seed not found");
    await db.put("pools", { ...pool, bracketType: "SINGLE_ELIMINATION" });
    await db.put("matchCards", { ...card, bracketSide: "WINNERS" });
    await db.put("notice", {
      ...notice,
      winnersFinalMessage: "本戦は12時からです",
    });

    const user = await start();
    const panel = await finishStages(user);
    expect(
      screen.queryByRole("button", { name: "本戦案内" }),
    ).not.toBeInTheDocument();

    await user.click(
      within(panel).getByRole("button", { name: "卓を選んで呼び出す" }),
    );
    await skipToResultEntry(user);
    await user.click(
      within(screen.getByRole("group", { name: "Aliceのスコア" })).getByRole(
        "button",
        { name: "2" },
      ),
    );
    await user.click(screen.getByRole("button", { name: "結果を確定" }));
    await user.click(
      await screen.findByRole("button", { name: "確認しました" }),
    );

    // ポップアップを閉じたあとも、読み返せる。
    await user.click(screen.getByRole("button", { name: "本戦案内" }));
    expect(screen.getByText("本戦は12時からです")).toBeInTheDocument();
    expect(screen.getByText("Alice ・ Bob")).toBeInTheDocument();
  });
});
