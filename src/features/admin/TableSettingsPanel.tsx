import { useCallback, useEffect, useState } from "react";
import type { Pool } from "../../domain/entities/pool.js";
import { suggestNextStationNumber } from "../../domain/rules/stationAddition.js";
import { createStartggClient } from "../../infra/startgg/client.js";
import {
  type StationOption,
  fetchStations,
} from "../../infra/startgg/operations.js";
import { getStartggConfig } from "../../infra/storage/adminRepository.js";
import { getPool, savePool } from "../../infra/storage/poolRepository.js";
import { TableCountSettingPanel } from "../pool-progress/TableCountSettingPanel.js";
import {
  addStation,
  applyAddedStation,
  suggestStationNumberForInput,
} from "../stations/addStation.js";
import { requestSyncStatusRefresh } from "../sync/syncStatusRefresh.js";

type StationState =
  | { status: "loading" }
  | { status: "no-token" }
  | { status: "error"; message: string }
  | { status: "loaded"; stations: StationOption[] };

/**
 * FR-011/FR-015: 対象プール(FR-010: 1端末=1プール)の対戦台設定を管理画面
 * から行う。usePoolProgress(一般モード画面専用)を経由せず、
 * poolRepositoryを直接読み書きする(管理画面は複数プールを横断的に扱う
 * ため、特定プールの進行状態フックには依存しない)。
 *
 * ユーザーフィードバック(2026-08-13): 対戦台番号は手入力ではなく、
 * startgg側に登録済みのstation一覧(トーナメント単位)から、このプールで
 * 使うものを選択する形にする。
 */
export function TableSettingsPanel() {
  const [pool, setPool] = useState<Pool | null | undefined>(undefined);
  const [stationState, setStationState] = useState<StationState>({
    status: "loading",
  });
  const [fallbackSuggestion, setFallbackSuggestion] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const config = await getStartggConfig();
      if (!config?.poolId) {
        if (!cancelled) setPool(null);
        return;
      }
      const loaded = await getPool(config.poolId);
      if (!cancelled) setPool(loaded ?? null);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const loadStations = useCallback(async (options?: { silent?: boolean }) => {
    // 007-add-station-from-picker: 追加後の取り直しでは「取得中」に切り替えず
    // 一覧を表示したままにする(追加の結果の通知を消さないため)。
    if (!options?.silent) setStationState({ status: "loading" });
    const config = await getStartggConfig();
    if (!config?.syncToken || !config.tournamentSlug) {
      setStationState({ status: "no-token" });
      return;
    }
    try {
      const client = createStartggClient(config.syncToken);
      const stations = await fetchStations(client, config.tournamentSlug);
      setStationState({ status: "loaded", stations });
    } catch (error) {
      setStationState({
        status: "error",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }, []);

  useEffect(() => {
    loadStations();
  }, [loadStations]);

  async function startggClientAndSlug() {
    const config = await getStartggConfig();
    return {
      client: config?.syncToken ? createStartggClient(config.syncToken) : null,
      tournamentSlug: pool?.tournamentSlug ?? config?.tournamentSlug ?? null,
    };
  }

  // 007-add-station-from-picker: 追加欄の番号の初期値。一覧を取得できて
  // いればその一覧とプールの対戦台から、取得できていなければ最後に
  // 取得できた一覧(無ければプールの対戦台)から出す(research #5)。
  const suggestedNumber =
    stationState.status === "loaded"
      ? suggestNextStationNumber([
          ...stationState.stations.map((station) => station.number),
          ...(pool?.tableNumbers ?? []),
        ])
      : fallbackSuggestion;
  const poolTableKey = pool?.tableNumbers.join(",") ?? "";
  useEffect(() => {
    if (stationState.status !== "error") return;
    let cancelled = false;
    suggestStationNumberForInput({
      client: null,
      tournamentSlug: null,
      poolTableNumbers: poolTableKey === "" ? [] : poolTableKey.split(","),
    }).then((next) => {
      if (!cancelled) setFallbackSuggestion(next);
    });
    return () => {
      cancelled = true;
    };
  }, [stationState.status, poolTableKey]);

  async function handleSetTableNumbers(tableNumbers: string[]) {
    if (!pool) return;
    // 007-add-station-from-picker: 選択から外した番号は、start.ggに未登録の
    // 一覧からも外す(start.ggには登録しない)。
    const updated: Pool = {
      ...pool,
      tableNumbers,
      pendingStationNumbers: pool.pendingStationNumbers.filter((number) =>
        tableNumbers.includes(number),
      ),
    };
    await savePool(updated);
    setPool(updated);
    requestSyncStatusRefresh();
  }

  async function handleAddStation(input: string) {
    if (!pool) {
      return {
        kind: "invalid" as const,
        message: "対象プールが未設定です。",
      };
    }
    const { client, tournamentSlug } = await startggClientAndSlug();
    const result = await addStation({
      client,
      tournamentSlug,
      input,
      poolTableNumbers: pool.tableNumbers,
    });
    if (result.kind !== "added") return result;
    const latest = (await getPool(pool.id)) ?? pool;
    const updated = await savePool(applyAddedStation(latest, result));
    setPool(updated);
    if (result.registration === "pending") {
      requestSyncStatusRefresh();
    } else {
      // 新しく登録した対戦台を一覧に出すため取り直す。
      await loadStations({ silent: true });
    }
    return result;
  }

  return (
    <section className="table-settings-panel">
      <h3>対戦台</h3>
      {pool === undefined ? null : pool === null ? (
        <p role="alert">
          対象プールが未設定です。先にプールを選択してください。
        </p>
      ) : stationState.status === "no-token" ? (
        <p role="alert">
          保存済みのトークンがありません。先に初期化またはトークン設定を
          行ってください。
        </p>
      ) : stationState.status === "loading" ? (
        <p>startggの対戦台(station)一覧を取得しています…</p>
      ) : stationState.status === "error" ? (
        <div>
          <p role="alert">
            対戦台一覧の取得に失敗しました: {stationState.message}
          </p>
          <button type="button" onClick={() => loadStations()}>
            再試行
          </button>
          {/* 007-add-station-from-picker: 電波が無くても対戦台を追加できる
              (未登録として追加し、同期で登録する)。 */}
          <TableCountSettingPanel
            tableNumbers={pool.tableNumbers}
            availableStations={[]}
            onSetTableNumbers={handleSetTableNumbers}
            onRefetchStations={() => loadStations()}
            onAddStation={handleAddStation}
            suggestedNumber={suggestedNumber}
            pendingNumbers={pool.pendingStationNumbers}
            stationsUnavailable
          />
        </div>
      ) : (
        <TableCountSettingPanel
          tableNumbers={pool.tableNumbers}
          availableStations={stationState.stations}
          onSetTableNumbers={handleSetTableNumbers}
          onRefetchStations={() => loadStations()}
          onAddStation={handleAddStation}
          suggestedNumber={suggestedNumber}
          pendingNumbers={pool.pendingStationNumbers}
        />
      )}
    </section>
  );
}
