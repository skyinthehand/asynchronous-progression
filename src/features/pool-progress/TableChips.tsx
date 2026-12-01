import { type FormEvent, useState } from "react";
import type { MatchCard } from "../../domain/entities/matchCard.js";
import { isTableInUse } from "../../domain/rules/matchStatus.js";
import { findOccupyingMatchCard } from "../../domain/rules/tableAssignment.js";
import type { AddStationResult } from "../stations/addStation.js";

interface TableChipsProps {
  card: MatchCard;
  tableNumbers: string[];
  /** 対戦台選択肢の占有判定に使う、プール全体の対戦カード一覧。 */
  matchCards: MatchCard[];
  /** 選択中の対戦台番号(未設定はnull)。 */
  value: string | null;
  onSelect: (tableNumber: string | null) => void;
  /**
   * 占有中判定(進行中の対戦との対戦台の重複)を、このカードの状態に
   * 関わらず常に適用する。次戦候補モーダル(NextMatchModal)のように、
   * 選択と同時に進行中へ変更する場合に使う。
   */
  enforceOccupancy?: boolean;
  /** 区画の見出し・支援技術向けの名前(既定は「対戦台」)。 */
  label?: string;
  /**
   * 007-add-station-from-picker: 渡されたときだけ「＋ 追加」を出し、番号を
   * 入れて対戦台を追加できるようにする(次戦候補モーダルでは渡さない)。
   * 追加した対戦台の割り当ては呼び出し側が行う。
   */
  onAddTable?: (input: string) => Promise<AddStationResult>;
  /** 「＋ 追加」を開いたときの番号の初期値を求める。 */
  onSuggestNumber?: () => Promise<string>;
  /** start.ggにまだ登録されていない対戦台の番号(⚠️ の印を付ける)。 */
  pendingNumbers?: string[];
}

type AddFormState =
  | { open: false; notice: AddNotice | null }
  | {
      open: true;
      value: string;
      loadingSuggestion: boolean;
      submitting: boolean;
      error: string | null;
    };

type AddNotice = { tone: "info" | "warning"; text: string };

function noticeFor(result: AddStationResult): AddNotice | null {
  if (result.kind !== "added") return null;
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
 * artifact更新(2026-10-17): セットの編集モーダルの対戦台選択を、
 * `<select>`(TableNumberOptions)からモックアップの`.tchips`(大きめ
 * ボタンのグリッド)に合わせる。総当り表(MatchCardRow.tsx)は従来の
 * `<select>`のままとする(到達不能パスのため構造は変更しない)。
 * ユーザーフィードバック(2026-10-20): 次戦候補モーダルでも同じ見た目で
 * 選べるよう、選択値と選択時の処理を呼び出し側から渡す形にした。
 */
export function TableChips({
  card,
  tableNumbers,
  matchCards,
  value: current,
  onSelect,
  enforceOccupancy = false,
  label = "対戦台",
  onAddTable,
  onSuggestNumber,
  pendingNumbers = [],
}: TableChipsProps) {
  const [addForm, setAddForm] = useState<AddFormState>({
    open: false,
    notice: null,
  });

  async function openAddForm() {
    setAddForm({
      open: true,
      value: "",
      loadingSuggestion: Boolean(onSuggestNumber),
      submitting: false,
      error: null,
    });
    if (!onSuggestNumber) return;
    let suggestion = "";
    try {
      suggestion = await onSuggestNumber();
    } catch {
      // 初期値を出せなくても手入力はできる。
    }
    setAddForm((prev) =>
      prev.open
        ? {
            ...prev,
            loadingSuggestion: false,
            value: prev.value === "" ? suggestion : prev.value,
          }
        : prev,
    );
  }

  async function submitAddForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!onAddTable || !addForm.open || addForm.submitting) return;
    const input = addForm.value;
    setAddForm({ ...addForm, submitting: true, error: null });
    let result: AddStationResult;
    try {
      result = await onAddTable(input);
    } catch (error) {
      setAddForm((prev) =>
        prev.open
          ? {
              ...prev,
              submitting: false,
              error: error instanceof Error ? error.message : String(error),
            }
          : prev,
      );
      return;
    }
    if (result.kind === "added") {
      setAddForm({ open: false, notice: noticeFor(result) });
    } else {
      setAddForm((prev) =>
        prev.open
          ? { ...prev, submitting: false, error: result.message }
          : prev,
      );
    }
  }

  return (
    <div className="msec">
      <span className="label">対戦台</span>
      <fieldset className="tchips" aria-label={label}>
        <legend className="sr-only">{label}</legend>
        <button
          type="button"
          aria-pressed={current === null}
          className={["tchip", "unset", current === null ? "on" : ""]
            .filter(Boolean)
            .join(" ")}
          onClick={() => onSelect(null)}
        >
          未設定
        </button>
        {tableNumbers.map((n) => {
          // ユーザーフィードバック(2026-10-19): 占有中判定(進行中の対戦との
          // 対戦台の重複)は、このカード自身が進行中の場合のみ適用する
          // (2026-11-08以降は呼び出し中も含む、matchStatus.ts参照)。
          // 未着手のカードは、他の対戦が使用中の対戦台も含め全ての対戦台
          // から自由に選べる(すぐにその卓を使い始めるわけではないため)。
          const occupyingCard =
            enforceOccupancy || isTableInUse(card.status)
              ? findOccupyingMatchCard(n, matchCards, card.id)
              : null;
          const isPending = pendingNumbers.includes(n);
          const baseLabel = occupyingCard
            ? `卓 ${n}（${occupyingCard.identifier} が使用中）`
            : `卓 ${n}`;
          return (
            <button
              key={n}
              type="button"
              disabled={occupyingCard !== null}
              aria-pressed={current === n}
              aria-label={
                isPending ? `${baseLabel}（start.gg未登録）` : baseLabel
              }
              className={[
                "tchip",
                current === n ? "on" : "",
                isPending ? "pending" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              onClick={() => onSelect(n)}
            >
              {isPending ? `⚠️${n}` : n}
              {occupyingCard && <small>{occupyingCard.identifier}</small>}
            </button>
          );
        })}
        {onAddTable && (
          <button
            type="button"
            className="tchip unset add"
            aria-expanded={addForm.open}
            onClick={() =>
              addForm.open
                ? setAddForm({ open: false, notice: null })
                : openAddForm()
            }
          >
            ＋ 追加
          </button>
        )}
      </fieldset>
      {onAddTable && addForm.open && (
        <form className="table-add-form" onSubmit={submitAddForm}>
          <label>
            追加する対戦台の番号
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              value={addForm.value}
              placeholder={addForm.loadingSuggestion ? "取得中…" : ""}
              disabled={addForm.submitting}
              onChange={(event) => {
                const value = event.target.value;
                setAddForm((prev) =>
                  prev.open ? { ...prev, value, error: null } : prev,
                );
              }}
            />
          </label>
          <button type="submit" disabled={addForm.submitting}>
            {addForm.submitting ? "追加中…" : "追加"}
          </button>
          <button
            type="button"
            disabled={addForm.submitting}
            onClick={() => setAddForm({ open: false, notice: null })}
          >
            キャンセル
          </button>
          {addForm.error && (
            <p role="alert" className="table-add-error">
              {addForm.error}
            </p>
          )}
        </form>
      )}
      {!addForm.open && addForm.notice && (
        <p
          role={addForm.notice.tone === "warning" ? "alert" : "status"}
          className={`table-add-notice ${addForm.notice.tone}`}
        >
          {addForm.notice.text}
        </p>
      )}
    </div>
  );
}
