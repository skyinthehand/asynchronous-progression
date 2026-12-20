import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../../src/app/App.js";
import { SINGLETON_KEY, getDb } from "../../../src/infra/storage/db.js";
import { openAdmin } from "./screenHelpers.js";

vi.mock("../../../src/infra/startgg/operations.js", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../../../src/infra/startgg/operations.js")
    >();
  return {
    ...actual,
    fetchEventRules: vi.fn(),
    fetchPoolDetail: vi.fn().mockRejectedValue(new Error("offline")),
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

async function seed(noticeBody?: string) {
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
    progressStartedAt: new Date().toISOString(),
    tableNumbers: [],
  });
  if (noticeBody !== undefined) {
    await db.put("notice", {
      tournamentSlug: "t",
      body: noticeBody,
      hasEmergencyContact: false,
      lastSyncedAt: null,
    });
  }
}

async function openAdminPanel(user: ReturnType<typeof userEvent.setup>) {
  await user.click(
    await screen.findByRole("button", { name: "内容を確認しました" }),
  );
  await openAdmin(user);
  return (await screen.findByRole("textbox", { name: "進行ルール" })).closest(
    "section",
  ) as HTMLElement;
}

async function getNotice() {
  return (await getDb()).get("notice", "t");
}

describe("010-usability-signifiers: progression rules in the app settings (US4)", () => {
  beforeEach(async () => {
    await resetDb();
    vi.mocked(operations.fetchEventRules).mockReset();
  });

  it("shows a hint to set the rules when they are empty", async () => {
    await seed();
    render(<App />);
    expect(
      await screen.findByText(/進行ルールが設定されていません/),
    ).toBeInTheDocument();
    expect(operations.fetchEventRules).not.toHaveBeenCalled();
  });

  it("saves the rules written in the admin screen and shows them on the notice screen", async () => {
    await seed();
    const user = userEvent.setup();
    const { unmount } = render(<App />);
    const panel = await openAdminPanel(user);

    await user.type(
      within(panel).getByRole("textbox", { name: "進行ルール" }),
      "時間厳守でお願いします",
    );
    await user.click(within(panel).getByRole("button", { name: "保存" }));
    await waitFor(async () =>
      expect((await getNotice())?.body).toBe("時間厳守でお願いします"),
    );

    unmount();
    render(<App />);
    expect(
      await screen.findByText("時間厳守でお願いします"),
    ).toBeInTheDocument();
  });

  it("loads start.gg's Rules into the field with Rules読込, without saving", async () => {
    await seed();
    vi.mocked(operations.fetchEventRules).mockResolvedValue(
      "start.gg のルール",
    );
    const user = userEvent.setup();
    render(<App />);
    const panel = await openAdminPanel(user);

    await user.click(within(panel).getByRole("button", { name: "Rules読込" }));

    expect(
      await within(panel).findByDisplayValue("start.gg のルール"),
    ).toBeInTheDocument();
    expect(
      within(panel).getByText(
        "start.gg の対象イベントの Rules 欄の内容を入力欄に読み込みます。保存するまで確定しません。",
      ),
    ).toBeInTheDocument();
    expect((await getNotice())?.body ?? "").toBe("");
  });

  it("asks before replacing unsaved text", async () => {
    await seed("保存済み");
    vi.mocked(operations.fetchEventRules).mockResolvedValue(
      "start.gg のルール",
    );
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const user = userEvent.setup();
    render(<App />);
    const panel = await openAdminPanel(user);
    const field = await within(panel).findByDisplayValue("保存済み");

    await user.type(field, "と書きかけ");
    await user.click(within(panel).getByRole("button", { name: "Rules読込" }));

    expect(confirm).toHaveBeenCalled();
    expect(
      within(panel).getByDisplayValue("保存済みと書きかけ"),
    ).toBeInTheDocument();
    expect(operations.fetchEventRules).not.toHaveBeenCalled();
    confirm.mockRestore();
  });

  it.each([
    ["the Rules are empty", () => Promise.resolve("  "), /Rules 欄が空です/],
    [
      "the Rules cannot be fetched",
      () => Promise.reject(new Error("offline")),
      /Rules を読み込めませんでした/,
    ],
  ])("keeps the field when %s", async (_label, impl, message) => {
    await seed("今のルール");
    vi.mocked(operations.fetchEventRules).mockImplementation(impl);
    const user = userEvent.setup();
    render(<App />);
    const panel = await openAdminPanel(user);
    await within(panel).findByDisplayValue("今のルール");

    await user.click(within(panel).getByRole("button", { name: "Rules読込" }));

    expect(await within(panel).findByRole("alert")).toHaveTextContent(message);
    expect(within(panel).getByDisplayValue("今のルール")).toBeInTheDocument();
  });

  it("saves the winners/losers final match messages", async () => {
    await seed("ルール");
    const user = userEvent.setup();
    render(<App />);
    const panel = await openAdminPanel(user);

    await user.type(
      within(panel).getByRole("textbox", {
        name: "予選勝者側最終マッチ後説明",
      }),
      "本部へ",
    );
    await user.type(
      within(panel).getByRole("textbox", {
        name: "予選敗者側最終マッチ後説明",
      }),
      "敗者側も本部へ",
    );
    await user.click(
      within(panel).getByRole("button", { name: "案内文を保存" }),
    );

    await waitFor(async () =>
      expect(await getNotice()).toMatchObject({
        body: "ルール",
        winnersFinalMessage: "本部へ",
        losersFinalMessage: "敗者側も本部へ",
      }),
    );
  });
});
