import { type ReactNode, useState } from "react";
import { formatAwayStartedAt as formatJstTime } from "../../domain/rules/awayPeriodFormat.js";
import { runSync } from "../sync/syncRunner.js";
import { useSyncStatus } from "../sync/useSyncStatus.js";

export interface HeaderMenuItem {
  label: string;
  onSelect: () => void;
}

interface ProgressHeaderProps {
  title: string;
  /** 「3 / 13 完了」など、プール名の横に出す文字(任意)。 */
  progressText?: string | null;
  /** メニューの左に並べるボタン。 */
  children?: ReactNode;
  /**
   * メニューの先頭に並べる項目。渡さないとき(担当するプールが未設定等)は
   * メニューにまとめず、同期と管理画面のボタンを直接出す。
   */
  menuItems?: HeaderMenuItem[];
  onOpenAdmin: () => void;
}

/**
 * 010-usability-signifiers(#7): 画面上部。ふだん使わない操作は「メニュー」に
 * まとめ、同期の状態は問題があるとき(同期不良・未送信あり)だけ出す。
 */
export function ProgressHeader({
  title,
  progressText,
  children,
  menuItems,
  onOpenAdmin,
}: ProgressHeaderProps) {
  const status = useSyncStatus();
  const [menuOpen, setMenuOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  // ユーザーフィードバック(2026-10-18): 管理画面に入らなくても、その場で
  // start.ggへ手動で同期できるようにする。
  async function syncNow() {
    setSyncing(true);
    setMessage(null);
    const result = await runSync();
    setSyncing(false);
    setMessage(
      result.success ? "同期しました" : `同期に失敗しました: ${result.error}`,
    );
  }

  const trouble =
    !status || status.isStale
      ? { dotCls: "dot failed", label: "同期不良" }
      : status.pendingChangeCount > 0
        ? {
            dotCls: "dot pending",
            label: `反映待ち ${status.pendingChangeCount}件`,
          }
        : null;
  const lastSync = status?.lastSuccessAt
    ? `最終 ${formatJstTime(status.lastSuccessAt)}`
    : "未同期";

  function select(action: () => void) {
    setMenuOpen(false);
    action();
  }

  const syncButton = (
    <button
      type="button"
      disabled={syncing}
      aria-label={syncing ? "同期中…" : "今すぐ同期"}
      onClick={() => select(() => void syncNow())}
    >
      {syncing ? "同期中…" : `今すぐ同期(${lastSync})`}
    </button>
  );

  return (
    <header className="screen-header progress-header">
      <h1>{title}</h1>
      {progressText && (
        <span className="progress-header-count">{progressText}</span>
      )}
      {trouble && (
        <div className="header-sync-chip" aria-live="polite">
          <span className={trouble.dotCls} />
          <span className="header-sync-label">{trouble.label}</span>
        </div>
      )}
      {(syncing || message) && (
        <output className="header-sync-message no-print">
          {syncing ? "同期中…" : message}
        </output>
      )}
      <nav aria-label="画面の切り替え" className="header-nav no-print">
        {children}
        {menuItems ? (
          <button
            type="button"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
          >
            メニュー
            <svg
              width="12"
              height="12"
              viewBox="0 0 12 12"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="M2 4l4 4 4-4" />
            </svg>
          </button>
        ) : (
          <>
            {syncButton}
            <button type="button" onClick={onOpenAdmin}>
              管理画面
            </button>
          </>
        )}
      </nav>
      {menuItems && menuOpen && (
        <>
          <button
            type="button"
            className="header-menu-backdrop"
            aria-label="メニューを閉じる"
            onClick={() => setMenuOpen(false)}
          />
          <div className="header-menu no-print">
            {menuItems.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => select(item.onSelect)}
              >
                {item.label}
              </button>
            ))}
            {syncButton}
            <button type="button" disabled>
              印刷用ページ
            </button>
            <button type="button" onClick={() => select(onOpenAdmin)}>
              管理画面
            </button>
          </div>
        </>
      )}
    </header>
  );
}
