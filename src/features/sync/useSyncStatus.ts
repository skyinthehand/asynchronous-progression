import { useEffect, useState } from "react";
import type { SyncStatus } from "../../domain/entities/syncStatus.js";
import {
  getStartggConfig,
  getSyncStatus,
} from "../../infra/storage/adminRepository.js";
import { getPool } from "../../infra/storage/poolRepository.js";
import { subscribeSyncStatusRefresh } from "./syncStatusRefresh.js";

const POLL_INTERVAL_MS = 5_000;

/** 同期状況を定期的にローカルストレージから読み直す表示用フック。 */
export function useSyncStatus(): SyncStatus | null {
  const [status, setStatus] = useState<SyncStatus | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function poll() {
      const config = await getStartggConfig();
      if (!config?.poolId) return;
      const latest = await getSyncStatus(config.poolId);
      if (!cancelled) {
        setStatus(latest ?? null);
      }
    }

    poll();
    const intervalId = setInterval(poll, POLL_INTERVAL_MS);
    const unsubscribe = subscribeSyncStatusRefresh(poll);
    return () => {
      cancelled = true;
      clearInterval(intervalId);
      unsubscribe();
    };
  }, []);

  return status;
}

/**
 * 007-add-station-from-picker FR-007a: 担当プールのうち、start.ggにまだ
 * 登録されていない対戦台の番号。useSyncStatus と同じ周期で読み直す
 * (SyncStatusSnackbar の注意書きに使う)。
 */
export function usePendingStationNumbers(): string[] {
  const [numbers, setNumbers] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;

    async function poll() {
      const config = await getStartggConfig();
      if (!config?.poolId) return;
      const pool = await getPool(config.poolId);
      if (cancelled) return;
      const latest = pool?.pendingStationNumbers ?? [];
      // 内容が変わらない場合は同じ配列を保ち、不要な再描画を避ける。
      setNumbers((prev) =>
        prev.length === latest.length &&
        prev.every((number, index) => number === latest[index])
          ? prev
          : latest,
      );
    }

    poll();
    const intervalId = setInterval(poll, POLL_INTERVAL_MS);
    const unsubscribe = subscribeSyncStatusRefresh(poll);
    return () => {
      cancelled = true;
      clearInterval(intervalId);
      unsubscribe();
    };
  }, []);

  return numbers;
}
