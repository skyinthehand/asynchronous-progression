import { useEffect, useState } from "react";
import { createSetupShare } from "../../domain/rules/setupShare.js";
import type { StartggIntegrationConfig } from "../../domain/schemas/startggConfig.js";
import type { ManagedPoolOption } from "../../infra/startgg/operations.js";
import { getStartggConfig } from "../../infra/storage/adminRepository.js";
import { runSync } from "../sync/syncRunner.js";
import { SetupShareModal } from "./SetupShareModal.js";
import { TournamentDrillDown } from "./TournamentDrillDown.js";
import { completeInitialSetup } from "./completeInitialSetup.js";

interface InitLoginProps {
  onInitialized: () => void;
}

/**
 * FR-027: 初期化フローの一括実行。(1) PATを入力して管理権限のある
 * トーナメント/イベント/フェーズ/プールを段階的に絞り込み、(2) 対象プールを
 * 選択し、(3) 選択と同時に定期同期用トークンとして保存する。
 */
export function InitLogin({ onInitialized }: InitLoginProps) {
  const [token, setToken] = useState("");
  const [confirmedToken, setConfirmedToken] = useState<string | null>(null);
  const [syncState, setSyncState] = useState<
    "idle" | "syncing" | "done" | "error"
  >("idle");
  // 008-multi-device-setup: 設定済みなら他の端末へ設定を渡せる。
  const [savedConfig, setSavedConfig] =
    useState<StartggIntegrationConfig | null>(null);
  const [shareOpen, setShareOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getStartggConfig().then((config) => {
      if (!cancelled) setSavedConfig(config ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const canShare = createSetupShare(savedConfig, new Date()) !== null;

  async function handleSelect(option: ManagedPoolOption) {
    await completeInitialSetup(option, confirmedToken ?? token.trim());
    setSavedConfig((await getStartggConfig()) ?? null);
    onInitialized();

    // 定期同期(最大60秒間隔)を待たず、選択直後に一度同期を試みる。
    // これにより「選択したのに一般モードに何も表示されない」という
    // 体感的な待ち時間を無くす。失敗時はSyncStatusSnackbarが理由付きで
    // 表示される(syncStatusRules.ts参照)。
    setSyncState("syncing");
    const result = await runSync();
    setSyncState(result.success ? "done" : "error");
  }

  return (
    <section className="init-login">
      <h3>初期化(ログイン〜対象プール指定〜トークン設定)</h3>
      {canShare && savedConfig && (
        <div className="setup-share-entry">
          <p>
            2台目以降の端末は、この端末から設定を渡すと、トークンを入力せずにプールを選ぶだけで設定できます。
          </p>
          <button
            type="button"
            className="btn primary"
            onClick={() => setShareOpen(true)}
          >
            他の端末に設定を渡す
          </button>
          {shareOpen && (
            <SetupShareModal
              config={savedConfig}
              onClose={() => setShareOpen(false)}
            />
          )}
        </div>
      )}
      {confirmedToken === null ? (
        <>
          <label>
            startgg Personal Access Token:
            <input
              type="password"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              placeholder="Personal Access Token"
            />
          </label>
          <button
            type="button"
            disabled={!token.trim()}
            onClick={() => setConfirmedToken(token.trim())}
          >
            次へ
          </button>
        </>
      ) : (
        <TournamentDrillDown
          token={confirmedToken}
          onPoolSelected={handleSelect}
        />
      )}
      {syncState === "syncing" && <p>プールを選択しました。同期しています…</p>}
      {syncState === "done" && (
        <p>
          プールを選択し、初回同期が完了しました。進行画面をご確認ください。
        </p>
      )}
      {syncState === "error" && (
        <p role="alert">
          プールは選択されましたが、初回同期に失敗しました。詳細は画面下部の
          通知をご確認ください。
        </p>
      )}
    </section>
  );
}
