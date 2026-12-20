import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../../../src/app/App.js";
import {
  SETUP_SHARE_TTL_MS,
  buildSetupUrl,
  createSetupShare,
} from "../../../src/domain/rules/setupShare.js";
import { NoticeSchema } from "../../../src/domain/schemas/notice.js";
import { StartggIntegrationConfigSchema } from "../../../src/domain/schemas/startggConfig.js";
import { SINGLETON_KEY, getDb } from "../../../src/infra/storage/db.js";
import { openAdmin } from "./screenHelpers.js";

vi.mock("../../../src/infra/startgg/operations.js", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../../../src/infra/startgg/operations.js")
    >();
  return {
    ...actual,
    fetchEventRules: vi.fn().mockRejectedValue(new Error("offline")),
    fetchPoolDetail: vi.fn().mockRejectedValue(new Error("offline")),
    listPhasePools: vi.fn().mockResolvedValue([
      {
        poolId: "pool-7",
        poolDisplayIdentifier: "7",
        bracketType: "DOUBLE_ELIMINATION",
      },
    ]),
  };
});

const operations = await import("../../../src/infra/startgg/operations.js");

const savedConfig = {
  tournamentSlug: "smash-party-252",
  eventId: "ev-1",
  phaseId: "ph-1",
  poolId: "pool-1",
  syncToken: "token-from-device-a",
  tokenUpdatedAt: null,
  tournamentName: "スマパ#252",
  eventName: "シングルス",
  phaseName: "予選",
};

async function resetDb() {
  const db = await getDb();
  for (const name of db.objectStoreNames) {
    const tx = db.transaction(name, "readwrite");
    await tx.store.clear();
    await tx.done;
  }
}

async function seedConfigured() {
  const db = await getDb();
  await db.put("startggConfig", savedConfig, SINGLETON_KEY);
  await db.put("pools", {
    id: "pool-1",
    displayIdentifier: "1",
    tournamentSlug: "smash-party-252",
    eventId: "ev-1",
    phaseId: "ph-1",
    className: null,
    bracketType: "DOUBLE_ELIMINATION",
    staffName: null,
    lastSyncedAt: null,
    onboardingCompletedAt: new Date().toISOString(),
    progressStartedAt: new Date().toISOString(),
    tableNumbers: [],
  });
}

function setupHash(now = new Date()): string {
  const share = createSetupShare(
    StartggIntegrationConfigSchema.parse(savedConfig),
    now,
  );
  if (!share) throw new Error("share not created");
  const url = buildSetupUrl("http://localhost/", share);
  return url.slice(url.indexOf("#"));
}

async function openShareModal(user: ReturnType<typeof userEvent.setup>) {
  await screen.findByText(/進行ルールが設定されていません/);
  await user.click(screen.getByRole("button", { name: "内容を確認しました" }));
  await openAdmin(user);
  await user.click(
    await screen.findByRole("button", { name: "他の端末に設定を渡す" }),
  );
  const heading = await screen.findByRole("heading", {
    name: "他の端末に設定を渡す",
  });
  return heading.closest(".app-modal") as HTMLElement;
}

async function getConfig() {
  return (await getDb()).get("startggConfig", SINGLETON_KEY);
}

describe("008-multi-device-setup: sharing the setup with other devices", () => {
  beforeEach(async () => {
    await resetDb();
    window.history.replaceState(null, "", "/");
    vi.mocked(operations.fetchPoolDetail).mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows a QR code, the expiry and a copy button on a configured device (US1-1, US2-3)", async () => {
    await seedConfigured();
    const user = userEvent.setup();
    render(<App />);

    const modal = await openShareModal(user);
    expect(
      within(modal).getByRole("img", { name: "設定を受け取るためのQRコード" }),
    ).toBeInTheDocument();
    expect(
      within(modal).getByText(
        /この QR コード・リンクは \d\d:\d\d まで\(10分間\)有効です/,
      ),
    ).toBeInTheDocument();
    expect(within(modal).getByText(/残り/)).toBeInTheDocument();
    expect(
      within(modal).getByRole("button", { name: "リンクをコピー" }),
    ).toBeInTheDocument();
  });

  it("copies the link with the expiry explanation (US2-4, FR-009b)", async () => {
    await seedConfigured();
    const user = userEvent.setup();
    const writeText = vi
      .spyOn(navigator.clipboard, "writeText")
      .mockResolvedValue(undefined);
    render(<App />);

    const modal = await openShareModal(user);
    await user.click(
      within(modal).getByRole("button", { name: "リンクをコピー" }),
    );

    expect(
      await within(modal).findByText("コピーしました(有効期限つき)"),
    ).toBeInTheDocument();
    const text = writeText.mock.calls[0]?.[0] ?? "";
    expect(text).toMatch(/このリンクは \d\d:\d\d まで\(10分間\)有効です。/);
    expect(text).toContain("#setup=");
    writeText.mockRestore();
  });

  it("shows the text for manual copy when the clipboard fails", async () => {
    await seedConfigured();
    const user = userEvent.setup();
    const writeText = vi
      .spyOn(navigator.clipboard, "writeText")
      .mockRejectedValue(new Error("denied"));
    render(<App />);

    const modal = await openShareModal(user);
    await user.click(
      within(modal).getByRole("button", { name: "リンクをコピー" }),
    );

    const fallback = (await within(modal).findByRole(
      "textbox",
    )) as HTMLTextAreaElement;
    expect(fallback.value).toContain("(10分間)有効です。");
    writeText.mockRestore();
  });

  it("hides the QR code after it expires and can show it again (US2-3)", async () => {
    await seedConfigured();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<App />);

    const modal = await openShareModal(user);
    vi.advanceTimersByTime(SETUP_SHARE_TTL_MS + 1000);

    expect(
      await within(modal).findByText(/有効期限が切れました/),
    ).toBeInTheDocument();
    expect(
      within(modal).queryByRole("img", {
        name: "設定を受け取るためのQRコード",
      }),
    ).not.toBeInTheDocument();
    expect(
      within(modal).queryByRole("button", { name: "リンクをコピー" }),
    ).not.toBeInTheDocument();

    await user.click(within(modal).getByRole("button", { name: "表示し直す" }));
    expect(
      within(modal).getByRole("img", { name: "設定を受け取るためのQRコード" }),
    ).toBeInTheDocument();
  });

  it("receives the link under StrictMode, which runs the initializer twice (dev server)", async () => {
    window.history.replaceState(null, "", `/${setupHash()}`);
    render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
    expect(
      await screen.findByRole("heading", { name: "受け取った設定" }),
    ).toBeInTheDocument();
    expect(window.location.hash).toBe("");
  });

  it("sets up an unconfigured device from the link with only a pool selection (US1-2, US1-3)", async () => {
    window.history.replaceState(null, "", `/${setupHash()}`);
    const user = userEvent.setup();
    render(<App />);

    // 進行ルールの確認より前に受け取りの画面が出て、トークンは入力しない。
    expect(
      await screen.findByRole("heading", { name: "受け取った設定" }),
    ).toBeInTheDocument();
    expect(window.location.hash).toBe("");
    expect(
      screen.queryByPlaceholderText("Personal Access Token"),
    ).not.toBeInTheDocument();

    await user.click(
      await screen.findByRole("button", { name: "このプールを選択" }),
    );

    await waitFor(async () =>
      expect(await getConfig()).toMatchObject({
        syncToken: "token-from-device-a",
        tournamentSlug: "smash-party-252",
        eventId: "ev-1",
        phaseId: "ph-1",
        poolId: "pool-7",
      }),
    );
    await waitFor(() => expect(operations.fetchPoolDetail).toHaveBeenCalled());
    expect(operations.listPhasePools).toHaveBeenCalledWith(
      expect.anything(),
      "ph-1",
    );
  });

  it("asks before overwriting a configured device, and keeps the setting on cancel (US1-4)", async () => {
    await seedConfigured();
    window.history.replaceState(null, "", `/${setupHash()}`);
    const user = userEvent.setup();
    render(<App />);

    expect(
      await screen.findByText(/受け取った設定で上書きしますか/),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "やめる" }));

    expect((await getConfig())?.poolId).toBe("pool-1");
    expect(
      await screen.findByText(/進行ルールが設定されていません/),
    ).toBeInTheDocument();
  });

  it("rejects an expired link without changing anything (US2-2)", async () => {
    window.history.replaceState(
      null,
      "",
      `/${setupHash(new Date(Date.now() - SETUP_SHARE_TTL_MS - 1000))}`,
    );
    render(<App />);

    expect(
      await screen.findByText(/この設定の共有は有効期限が切れています/),
    ).toBeInTheDocument();
    expect(await getConfig()).toBeUndefined();
  });

  it("rejects a broken link without changing anything (FR-007)", async () => {
    window.history.replaceState(null, "", "/#setup=broken");
    render(<App />);

    expect(
      await screen.findByText(/設定を読み取れませんでした/),
    ).toBeInTheDocument();
    expect(await getConfig()).toBeUndefined();
  });
});

describe("010-usability-signifiers: sharing the progression rules and messages", () => {
  beforeEach(async () => {
    await resetDb();
    window.history.replaceState(null, "", "/");
  });

  it("saves the shared rules and messages on the receiving device", async () => {
    const share = createSetupShare(
      StartggIntegrationConfigSchema.parse(savedConfig),
      new Date(),
      NoticeSchema.parse({
        tournamentSlug: "smash-party-252",
        body: "共有された進行ルール",
        hasEmergencyContact: false,
        lastSyncedAt: null,
        winnersFinalMessage: "勝者側の案内",
        losersFinalMessage: "敗者側の案内",
      }),
    );
    if (!share) throw new Error("share not created");
    const url = buildSetupUrl("http://localhost/", share);
    window.history.replaceState(null, "", `/${url.slice(url.indexOf("#"))}`);
    const user = userEvent.setup();
    render(<App />);

    await user.click(
      await screen.findByRole("button", { name: "このプールを選択" }),
    );

    await waitFor(async () =>
      expect(
        await (await getDb()).get("notice", "smash-party-252"),
      ).toMatchObject({
        body: "共有された進行ルール",
        winnersFinalMessage: "勝者側の案内",
        losersFinalMessage: "敗者側の案内",
      }),
    );
  });

  it("offers only the link when the rules are too long for a QR code", async () => {
    await seedConfigured();
    await (await getDb()).put("notice", {
      tournamentSlug: "smash-party-252",
      body: "長い進行ルール。".repeat(200),
      hasEmergencyContact: false,
      lastSyncedAt: null,
    });
    const user = userEvent.setup();
    render(<App />);

    await user.click(
      await screen.findByRole("button", { name: "内容を確認しました" }),
    );
    await openAdmin(user);
    await user.click(
      await screen.findByRole("button", { name: "他の端末に設定を渡す" }),
    );
    const heading = await screen.findByRole("heading", {
      name: "他の端末に設定を渡す",
    });
    const modal = heading.closest(".app-modal") as HTMLElement;

    expect(
      await within(modal).findByText(
        /進行ルールが長いため QR コードに入りません/,
      ),
    ).toBeInTheDocument();
    expect(
      within(modal).queryByRole("img", {
        name: "設定を受け取るためのQRコード",
      }),
    ).not.toBeInTheDocument();
    expect(
      within(modal).getByRole("button", { name: "リンクをコピー" }),
    ).toBeInTheDocument();
  });
});
