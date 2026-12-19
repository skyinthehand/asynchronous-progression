import { useEffect, useState } from "react";
import type { SetupShareParseResult } from "../../domain/rules/setupShare.js";
import type { ManagedPoolOption } from "../../infra/startgg/operations.js";
import { getStartggConfig } from "../../infra/storage/adminRepository.js";
import { getPool } from "../../infra/storage/poolRepository.js";
import { saveNoticeSettings } from "../notice/noticeSync.js";
import { runSync } from "../sync/syncRunner.js";
import { TournamentDrillDown } from "./TournamentDrillDown.js";
import { completeInitialSetup } from "./completeInitialSetup.js";

interface SetupReceiveScreenProps {
  result: Exclude<SetupShareParseResult, { kind: "none" }>;
  /** 受け取りを終えた・やめた(通常の画面へ戻る)。 */
  onDone: () => void;
}

type ExistingSetup =
  | { status: "loading" }
  | { status: "none" }
  | { status: "configured"; description: string };

/**
 * 008-multi-device-setup: 他の端末から受け取った設定で初期設定をする画面
 * (contracts/setup-share.md「受け取り」)。トークンの入力と大会・イベント・
 * フェーズの選択を省き、プールを選ぶだけで通常の初期設定と同じ処理を行う
 * (spec FR-004・FR-005)。
 */
export function SetupReceiveScreen({
  result,
  onDone,
}: SetupReceiveScreenProps) {
  const [existing, setExisting] = useState<ExistingSetup>({
    status: "loading",
  });
  const [overwriteConfirmed, setOverwriteConfirmed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const config = await getStartggConfig();
      if (!config?.poolId) {
        if (!cancelled) setExisting({ status: "none" });
        return;
      }
      const pool = await getPool(config.poolId);
      const description = [
        config.tournamentName ?? config.tournamentSlug ?? "",
        pool?.displayIdentifier ? `プール ${pool.displayIdentifier}` : "",
      ]
        .filter(Boolean)
        .join(" の ");
      if (!cancelled) setExisting({ status: "configured", description });
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (result.kind === "invalid") {
    return (
      <section className="screen setup-receive-screen">
        <h2>設定の受け取り</h2>
        <p role="alert">
          設定を読み取れませんでした。設定済みの端末でもう一度表示してください。
        </p>
        <button type="button" className="btn" onClick={onDone}>
          通常の初期設定に進む
        </button>
      </section>
    );
  }

  if (result.kind === "expired") {
    return (
      <section className="screen setup-receive-screen">
        <h2>設定の受け取り</h2>
        <p role="alert">
          この設定の共有は有効期限が切れています。設定済みの端末で表示し直してください。
        </p>
        <button type="button" className="btn" onClick={onDone}>
          閉じる
        </button>
      </section>
    );
  }

  const { share } = result;

  if (existing.status === "loading") {
    return null;
  }

  // spec FR-006: 既に設定済みの端末では、上書きしてよいか確認する。
  if (existing.status === "configured" && !overwriteConfirmed) {
    return (
      <section className="screen setup-receive-screen">
        <h2>設定の受け取り</h2>
        <p role="alert">
          この端末は既に {existing.description || "別の設定"}{" "}
          で設定されています。受け取った設定で上書きしますか?
        </p>
        <div className="setup-receive-actions">
          <button
            type="button"
            className="btn danger"
            onClick={() => setOverwriteConfirmed(true)}
          >
            上書きする
          </button>
          <button type="button" className="btn" onClick={onDone}>
            やめる
          </button>
        </div>
      </section>
    );
  }

  async function handlePoolSelected(option: ManagedPoolOption) {
    await completeInitialSetup(option, share.token);
    // 010-usability-signifiers: 受け取った進行ルール・案内文も保存する
    // (渡されなかった項目は今の値を保つ)。
    if (
      share.rules !== undefined ||
      share.winnersFinalMessage !== undefined ||
      share.losersFinalMessage !== undefined
    ) {
      await saveNoticeSettings(option.tournamentSlug, {
        body: share.rules,
        winnersFinalMessage: share.winnersFinalMessage,
        losersFinalMessage: share.losersFinalMessage,
      });
    }
    onDone();
    // 通常の初期設定と同じく、選択直後に一度同期する。
    void runSync();
  }

  return (
    <section className="screen setup-receive-screen">
      <h2>受け取った設定</h2>
      <p>
        {share.tournamentName} / {share.eventName} / {share.phaseName}
      </p>
      <p>担当するプールを選んでください。</p>
      <TournamentDrillDown
        token={share.token}
        onPoolSelected={handlePoolSelected}
        initialSelection={{
          tournamentSlug: share.tournamentSlug,
          tournamentName: share.tournamentName,
          eventId: share.eventId,
          eventName: share.eventName,
          phaseId: share.phaseId,
          phaseName: share.phaseName,
        }}
      />
      <button type="button" className="btn ghost" onClick={onDone}>
        やめる
      </button>
    </section>
  );
}
