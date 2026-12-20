import { usePendingStationNumbers, useSyncStatus } from "./useSyncStatus.js";

/**
 * FR-016: 同期不良が続いた場合にスナックバーで通知する。
 *
 * ユーザーフィードバック(2026-08-14): 画面上部に固定表示する(以前は
 * 下部に通常のフロー内表示だったため、ページスクロールで見えなくなる
 * ことがあった。固定表示自体はglobal.cssの.sync-status-snackbar参照)。
 * 自動的に消す挙動は不要とのフィードバックのため、isStaleである限り
 * 表示し続ける。
 *
 * 007-add-station-from-picker FR-007a: start.ggにまだ登録されていない
 * 対戦台がある間は、同期不良かどうかに関わらずすぐに表示し、警告色と
 * ⚠️ の強い見た目にする(research #7: 新しい表示領域を作らず流用する)。
 */
export function SyncStatusSnackbar() {
  const status = useSyncStatus();
  const pendingStationNumbers = usePendingStationNumbers();
  const hasPendingStations = pendingStationNumbers.length > 0;
  const isStale = Boolean(status?.isStale);

  if (!isStale && !hasPendingStations) {
    return null;
  }

  const notYetSynced = !status?.lastSuccessAt;

  return (
    <output
      className={[
        "sync-status-snackbar",
        "no-print",
        hasPendingStations ? "sync-status-snackbar--warning" : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {hasPendingStations && (
        <span className="sync-status-pending-stations">
          ⚠️ 対戦台 {pendingStationNumbers.join("・")} はまだ start.gg
          に登録されていません。電波のある場所で同期されるまで、start.gg
          側ではこの対戦台は割り当てられません。
        </span>
      )}
      {isStale && (
        <span>
          {notYetSynced
            ? "startggとの初回同期にまだ成功していません。"
            : `startggとの同期がしばらく成功していません(未反映${status?.pendingChangeCount ?? 0}件)。`}
          ネットワーク接続をご確認ください。
        </span>
      )}
      {status?.lastFailureReason && (isStale || hasPendingStations) && (
        // エラー詳細(startgg APIの生レスポンス等)は長く邪魔になるため、
        // 既定では閉じておき、開かないと見えないようにする。
        <details className="sync-status-reason">
          <summary>詳細</summary>
          {status.lastFailureReason}
        </details>
      )}
    </output>
  );
}
