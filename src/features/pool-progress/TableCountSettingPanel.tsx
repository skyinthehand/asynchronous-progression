import { type FormEvent, useEffect, useState } from "react";
import type { StationOption } from "../../infra/startgg/operations.js";
import type { AddStationResult } from "../stations/addStation.js";

interface TableCountSettingPanelProps {
  tableNumbers: string[];
  availableStations: StationOption[];
  onSetTableNumbers: (tableNumbers: string[]) => void;
  onRefetchStations: () => void;
  /**
   * 007-add-station-from-picker FR-010: 番号を入れて対戦台を追加する
   * (start.ggに無ければ登録、つながらなければ未登録として追加)。
   */
  onAddStation?: (input: string) => Promise<AddStationResult>;
  /** 追加欄の番号の初期値。 */
  suggestedNumber?: string;
  /** start.ggにまだ登録されていない対戦台の番号。 */
  pendingNumbers?: string[];
  /**
   * start.ggの対戦台一覧を取得できなかった(電波が無い等)。一覧の代わりに
   * プールの対戦台だけを並べ、追加欄は使えるようにする。
   */
  stationsUnavailable?: boolean;
}

type AddNotice = { tone: "info" | "warning" | "error"; text: string };

function noticeFor(result: AddStationResult): AddNotice | null {
  if (result.kind !== "added") {
    return { tone: "error", text: result.message };
  }
  switch (result.registration) {
    case "created":
      return {
        tone: "info",
        text: `start.ggに対戦台 ${result.tableNumber} を登録しました。`,
      };
    case "existing":
      return null;
    case "pending":
      return {
        tone: "warning",
        text: `⚠️ 対戦台 ${result.tableNumber} はまだ start.gg に登録されていません。同期されるまで start.gg 側には反映されません。`,
      };
  }
}

/**
 * ユーザーフィードバック(2026-08-13): 対戦台はstartgg側の「station」設定
 * (会場のstream/setup単位で管理者があらかじめ登録しておくもの)がそのまま
 * 実体だと分かったため、卓番号を手入力させるのではなく、startggから取得
 * したstation一覧の中からこのプールで使うものをチェックボックスで選択する
 * 形にする(FR-011改訂)。選択結果はこれまで通りPool.tableNumbers
 * (単純な文字列配列)にそのまま保存されるため、対戦台の割り当て・
 * 占有判定・startggへのstation割り当て送信(assignStationToSet)など
 * 下流のロジックには変更が要らない。
 */
export function TableCountSettingPanel({
  tableNumbers,
  availableStations,
  onSetTableNumbers,
  onRefetchStations,
  onAddStation,
  suggestedNumber = "",
  pendingNumbers = [],
  stationsUnavailable = false,
}: TableCountSettingPanelProps) {
  const [addValue, setAddValue] = useState(suggestedNumber);
  const [adding, setAdding] = useState(false);
  const [addNotice, setAddNotice] = useState<AddNotice | null>(null);
  // 初期値は一覧の再取得などで変わるため、入力中でなければ追従させる。
  useEffect(() => {
    setAddValue(suggestedNumber);
  }, [suggestedNumber]);

  async function submitAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!onAddStation || adding) return;
    setAdding(true);
    setAddNotice(null);
    try {
      const result = await onAddStation(addValue);
      setAddNotice(noticeFor(result));
    } catch (error) {
      setAddNotice({
        tone: "error",
        text: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setAdding(false);
    }
  }

  const sortedStations = [...availableStations].sort(
    (a, b) => Number(a.number) - Number(b.number),
  );
  const availableNumbers = new Set(
    sortedStations.map((station) => station.number),
  );
  // 過去に選択されていたが、startgg側でstationが削除された等の理由で
  // 現在の一覧に存在しなくなった番号。データを黙って失わないよう、
  // 削除できる形で別途表示する。
  // 007-add-station-from-picker: start.ggに未登録の対戦台は「削除された
  // 番号」ではないため、ここには含めず別に並べる。
  const pendingInPool = tableNumbers.filter(
    (number) =>
      pendingNumbers.includes(number) && !availableNumbers.has(number),
  );
  const orphanedNumbers = tableNumbers.filter(
    (number) =>
      !availableNumbers.has(number) &&
      !pendingNumbers.includes(number) &&
      // 一覧を取得できていない間は、削除されたかどうか判断できない。
      !stationsUnavailable,
  );
  const unverifiedNumbers = stationsUnavailable
    ? tableNumbers.filter((number) => !pendingNumbers.includes(number))
    : [];

  function toggle(number: string, checked: boolean) {
    if (checked) {
      if (tableNumbers.includes(number)) return;
      onSetTableNumbers([...tableNumbers, number]);
    } else {
      onSetTableNumbers(tableNumbers.filter((n) => n !== number));
    }
  }

  function removeOrphan(number: string) {
    onSetTableNumbers(tableNumbers.filter((n) => n !== number));
  }

  return (
    <section className="table-count-setting-panel">
      <p>設定済みの対戦台: {tableNumbers.length}台</p>
      <button type="button" onClick={onRefetchStations}>
        対戦台一覧を再取得
      </button>
      {stationsUnavailable ? null : sortedStations.length === 0 ? (
        <p role="alert">
          startgg側に対戦台(station)が登録されていません。下の「対戦台を追加」から追加できます。
        </p>
      ) : (
        <ul className="table-number-list">
          {sortedStations.map((station) => (
            <li key={station.stationId}>
              <label>
                <input
                  type="checkbox"
                  checked={tableNumbers.includes(station.number)}
                  onChange={(event) =>
                    toggle(station.number, event.target.checked)
                  }
                />
                {station.number}
              </label>
            </li>
          ))}
        </ul>
      )}
      {(unverifiedNumbers.length > 0 || pendingInPool.length > 0) && (
        <ul className="table-number-list">
          {unverifiedNumbers.map((number) => (
            <li key={number}>
              <label>
                <input
                  type="checkbox"
                  checked
                  onChange={(event) => toggle(number, event.target.checked)}
                />
                {number}
              </label>
            </li>
          ))}
          {pendingInPool.map((number) => (
            <li key={number} className="table-number-pending">
              <label>
                <input
                  type="checkbox"
                  checked
                  aria-label={`${number}（start.gg未登録）`}
                  onChange={(event) => toggle(number, event.target.checked)}
                />
                ⚠️{number}（start.gg未登録）
              </label>
            </li>
          ))}
        </ul>
      )}
      {onAddStation && (
        <form className="table-add-form" onSubmit={submitAdd}>
          <label>
            対戦台を追加
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              value={addValue}
              disabled={adding}
              onChange={(event) => {
                setAddValue(event.target.value);
                setAddNotice(null);
              }}
            />
          </label>
          <button type="submit" disabled={adding}>
            {adding ? "追加中…" : "追加"}
          </button>
          {addNotice && (
            <p
              role={addNotice.tone === "info" ? "status" : "alert"}
              className={
                addNotice.tone === "error"
                  ? "table-add-error"
                  : `table-add-notice ${addNotice.tone}`
              }
            >
              {addNotice.text}
            </p>
          )}
        </form>
      )}
      {orphanedNumbers.length > 0 && (
        <>
          <p>
            startggの対戦台一覧に見つからない設定済みの番号です(station側で
            削除された可能性があります):
          </p>
          <ul className="table-number-list">
            {orphanedNumbers.map((number) => (
              <li key={number}>
                {number}
                <button type="button" onClick={() => removeOrphan(number)}>
                  削除
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
