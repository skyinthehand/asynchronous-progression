/**
 * 007-add-station-from-picker: 同期状況の表示(useSyncStatus.ts)を、5秒ごとの
 * 読み直しを待たずにすぐ更新したいときに使う。対戦台を未登録として追加した
 * 直後や、同期が終わった直後に呼ぶ(注意書きをすぐに出す・消すため)。
 */
const refreshListeners = new Set<() => void>();

export function requestSyncStatusRefresh(): void {
  for (const listener of refreshListeners) listener();
}

export function subscribeSyncStatusRefresh(listener: () => void): () => void {
  refreshListeners.add(listener);
  return () => {
    refreshListeners.delete(listener);
  };
}
