import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../../src/app/App.js";
import { SINGLETON_KEY, getDb } from "../../../src/infra/storage/db.js";
import { skipToResultEntry } from "./screenHelpers.js";

vi.mock("../../../src/infra/startgg/operations.js", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../../../src/infra/startgg/operations.js")
    >();
  return {
    ...actual,
    fetchEventRules: vi.fn().mockRejectedValue(new Error("offline")),
    fetchPoolDetail: vi.fn().mockRejectedValue(new Error("offline")),
  };
});

async function resetDb() {
  const db = await getDb();
  for (const name of db.objectStoreNames) {
    const tx = db.transaction(name, "readwrite");
    await tx.store.clear();
    await tx.done;
  }
}

function card(
  id: string,
  identifier: string,
  bracketSide: "WINNERS" | "LOSERS",
  round: number,
  entrants: [string, string],
) {
  return {
    id,
    poolId: "pool-1",
    identifier,
    round,
    bracketSide,
    tableNumber: null,
    entrant1Id: entrants[0],
    entrant2Id: entrants[1],
    winnerId: null,
    score: null,
    status: "NOT_STARTED",
    isLocked: false,
    editHistory: [],
    localOnly: false,
    entrant1SourceMatchId: null,
    entrant2SourceMatchId: null,
  };
}

async function seed({
  winnersMessage = "特典を渡すため進行本部にお越しください",
  losersMessage = "敗者側を抜けた方は進行本部へ",
}: { winnersMessage?: string; losersMessage?: string } = {}) {
  const db = await getDb();
  await db.put(
    "startggConfig",
    {
      tournamentSlug: "t",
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
    tournamentSlug: "t",
    eventId: "1",
    phaseId: "1",
    className: null,
    bracketType: "DOUBLE_ELIMINATION",
    staffName: null,
    lastSyncedAt: null,
    onboardingCompletedAt: new Date().toISOString(),
    tableNumbers: [],
    progressStartedAt: new Date().toISOString(),
  });
  await db.put("notice", {
    tournamentSlug: "t",
    body: "進行ルール",
    hasEmergencyContact: false,
    lastSyncedAt: null,
    winnersFinalMessage: winnersMessage,
    losersFinalMessage: losersMessage,
  });
  for (const [id, name] of [
    ["e1", "Alice"],
    ["e2", "Bob"],
    ["e3", "Carol"],
    ["e4", "Dave"],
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
  await db.put("matchCards", card("w1", "W1", "WINNERS", 1, ["e3", "e4"]));
  await db.put("matchCards", card("wf", "WF", "WINNERS", 2, ["e1", "e2"]));
  await db.put("matchCards", card("lf", "LF", "LOSERS", -1, ["e3", "e4"]));
}

async function selectScore(
  user: ReturnType<typeof userEvent.setup>,
  modal: HTMLElement,
  name: string,
  score: string,
) {
  const group = within(modal).getByRole("group", { name: `${name}のスコア` });
  await user.click(within(group).getByRole("button", { name: score }));
}

async function confirmResult(
  user: ReturnType<typeof userEvent.setup>,
  identifier: string,
  winner: string,
) {
  const li = (await screen.findByText(identifier)).closest("li");
  if (!li) throw new Error(`${identifier} not found`);
  await user.click(li);
  await skipToResultEntry(user);
  const heading = await screen.findByRole("heading", {
    name: `${identifier}の編集`,
  });
  const modal = heading.closest(".app-modal") as HTMLElement;
  await selectScore(user, modal, winner, "1");
  await user.click(
    (await screen.findAllByRole("button", { name: "結果を確定" }))[0],
  );
}

async function start(user: ReturnType<typeof userEvent.setup>) {
  render(<App />);
  await user.click(
    await screen.findByRole("button", { name: "内容を確認しました" }),
  );
}

describe("010-usability-signifiers: final match notice (US3)", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("shows the winners-side message with the players when the winners final is confirmed", async () => {
    await seed();
    const user = userEvent.setup();
    await start(user);

    await confirmResult(user, "WF", "Alice");

    expect(
      await screen.findByRole("heading", {
        name: "予選勝者側の最終マッチが終わりました",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText("Alice ・ Bob")).toBeInTheDocument();
    expect(
      screen.getByText("特典を渡すため進行本部にお越しください"),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "確認しました" }));
    await waitFor(async () =>
      expect(
        (await (await getDb()).get("pools", "pool-1"))
          ?.acknowledgedFinalMatchIds,
      ).toEqual(["wf"]),
    );
  });

  it("shows the losers-side message for the losers final", async () => {
    await seed();
    const user = userEvent.setup();
    await start(user);

    await confirmResult(user, "LF", "Carol");

    expect(
      await screen.findByRole("heading", {
        name: "予選敗者側の最終マッチが終わりました",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("敗者側を抜けた方は進行本部へ"),
    ).toBeInTheDocument();
  });

  it("does not show anything for other matches or when the message is empty", async () => {
    await seed({ winnersMessage: "" });
    const user = userEvent.setup();
    await start(user);

    await confirmResult(user, "W1", "Carol");
    await confirmResult(user, "WF", "Alice");

    await screen.findByText(/勝者: Alice|Alice/);
    expect(
      screen.queryByRole("heading", { name: /最終マッチが終わりました/ }),
    ).not.toBeInTheDocument();
  });

  it("does not show again for the same match after acknowledging, even when corrected", async () => {
    await seed();
    const user = userEvent.setup();
    await start(user);

    await confirmResult(user, "WF", "Alice");
    await user.click(
      await screen.findByRole("button", { name: "確認しました" }),
    );

    const li = (await screen.findByText("WF")).closest("li");
    if (!li) throw new Error("WF not found");
    await user.click(li);
    const heading = await screen.findByRole("heading", { name: "WFの編集" });
    const modal = heading.closest(".app-modal") as HTMLElement;
    await selectScore(user, modal, "Alice", "0");
    await selectScore(user, modal, "Bob", "1");
    await user.click(screen.getByRole("button", { name: "修正を確定" }));

    expect(
      screen.queryByRole("heading", { name: /最終マッチが終わりました/ }),
    ).not.toBeInTheDocument();
  });
});
