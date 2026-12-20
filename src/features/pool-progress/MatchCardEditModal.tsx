import { useState } from "react";
import { Modal } from "../../components/index.js";
import type { Entrant } from "../../domain/entities/entrant.js";
import type { MatchCard } from "../../domain/entities/matchCard.js";
import type { MatchResultSubmission } from "./ScoreEntryForm.js";
import { ScoreEntryForm } from "./ScoreEntryForm.js";
import { useTableAddition } from "./TableAdditionContext.js";
import { TableChips } from "./TableChips.js";

interface MatchCardEditModalProps {
  card: MatchCard;
  entrantById: Map<string, Entrant>;
  /** FR-011/FR-013: プールに設定された対戦台番号の一覧(選択候補)。 */
  tableNumbers: string[];
  /** 対戦台選択肢の占有判定に使う、プール全体の対戦カード一覧。 */
  matchCards: MatchCard[];
  onSubmitResult: (result: MatchResultSubmission) => void;
  onAssignTable: (
    matchCardId: string,
    tableNumber: string | null,
  ) => Promise<boolean>;
  onSetInProgress: (matchCardId: string) => void;
  /** 状態の取り消し。start.ggへ反映済みの場合は内部で何もしない。 */
  onSetNotStarted: (matchCardId: string) => void;
  onSetCalled: (matchCardId: string) => void;
  onClose: () => void;
}

function entrantName(entrantById: Map<string, Entrant>, id: string | null) {
  if (!id) return "BYE";
  return entrantById.get(id)?.name ?? id;
}

/** BYE(片方の出場者が未確定)の場合の不戦勝確定用結果。スコア・DQは記録しない。 */
function byeResult(winnerId: string): MatchResultSubmission {
  return {
    entrant1Score: null,
    entrant2Score: null,
    entrant1DQ: false,
    entrant2DQ: false,
    entrant1W: false,
    entrant2W: false,
    winnerId,
    score: null,
  };
}

/**
 * 010-usability-signifiers(#7): 対戦の編集モーダル。いちばん使うスコアを先に
 * 出し、状態・対戦台は「状態・対戦台を変える」で開く。まだ始まっていない
 * 対戦(対戦者が確定済み)は CallMatchModal のほうを出す。
 * 対戦者が未確定の間は、対戦台だけ先に決められる。
 */
export function MatchCardEditModal({
  card,
  entrantById,
  tableNumbers,
  matchCards,
  onSubmitResult,
  onAssignTable,
  onSetInProgress,
  onSetNotStarted,
  onSetCalled,
  onClose,
}: MatchCardEditModalProps) {
  // 007-add-station-from-picker: 対戦台の追加(提供されている画面のみ)。
  const tableAddition = useTableAddition();
  const [moreOpen, setMoreOpen] = useState(false);
  const title = `${card.identifier}の編集`;

  if (card.status === "COMPLETED") {
    return (
      <Modal title={title} onClose={onClose}>
        <ScoreEntryForm
          card={card}
          entrantById={entrantById}
          submitLabel="修正を確定"
          initial={{
            entrant1Score: card.entrant1Score,
            entrant2Score: card.entrant2Score,
            entrant1DQ: card.entrant1DQ,
            entrant2DQ: card.entrant2DQ,
            entrant1W: card.entrant1W,
            entrant2W: card.entrant2W,
          }}
          onSubmit={onSubmitResult}
        />
      </Modal>
    );
  }

  // 出場元の対戦(sourceMatchId)がまだ完了していないために枠が空の対戦。
  // 出場元が無い空き枠(本当の不戦勝)とは区別する。
  const hasPendingSlot =
    (card.entrant1Id === null && card.entrant1SourceMatchId !== null) ||
    (card.entrant2Id === null && card.entrant2SourceMatchId !== null);
  const byeEntrantId =
    Boolean(card.entrant1Id) !== Boolean(card.entrant2Id)
      ? (card.entrant1Id ?? card.entrant2Id)
      : null;
  // 007-add-station-from-picker FR-008: 対戦台の追加が使えるときは、
  // プールの対戦台が0台でも選択欄(「未設定」と「＋ 追加」)を出す。
  const tableChips = (tableNumbers.length > 0 || tableAddition !== null) && (
    <TableChips
      card={card}
      tableNumbers={tableNumbers}
      matchCards={matchCards}
      value={card.tableNumber}
      onSelect={(tableNumber) => onAssignTable(card.id, tableNumber)}
      onAddTable={
        tableAddition
          ? (input) => tableAddition.addTable(card.id, input)
          : undefined
      }
      onSuggestNumber={tableAddition?.suggestTableNumber}
      pendingNumbers={tableAddition?.pendingNumbers}
    />
  );

  if (hasPendingSlot) {
    return (
      <Modal title={title} onClose={onClose}>
        <div className="match-edit-more">
          <p>
            対戦者がまだ確定していません。前の対戦の結果入力を待っています。
          </p>
          {tableChips}
          {tableChips && (
            <p className="note-line">対戦台は選ぶとすぐ保存されます。</p>
          )}
        </div>
      </Modal>
    );
  }

  const states = [
    { status: "NOT_STARTED", label: "未着手", onSelect: onSetNotStarted },
    { status: "CALLED", label: "呼び出し中", onSelect: onSetCalled },
    { status: "IN_PROGRESS", label: "進行中", onSelect: onSetInProgress },
  ] as const;

  return (
    <Modal title={title} onClose={onClose}>
      {byeEntrantId ? (
        <button
          type="button"
          className="btn-primary"
          onClick={() => onSubmitResult(byeResult(byeEntrantId))}
        >
          {entrantName(entrantById, byeEntrantId)} の不戦勝で確定
        </button>
      ) : (
        <ScoreEntryForm
          card={card}
          entrantById={entrantById}
          onSubmit={onSubmitResult}
        />
      )}
      <button
        type="button"
        className="btn-link match-edit-more-toggle"
        aria-expanded={moreOpen}
        onClick={() => setMoreOpen((open) => !open)}
      >
        {moreOpen ? "状態・対戦台を閉じる" : "状態・対戦台を変える"}
      </button>
      {moreOpen && (
        <div className="match-edit-more">
          <div className="msec">
            <span className="label">状態</span>
            {/* ユーザーフィードバック(2026-11-08): start.ggと同じく
                未着手・呼び出し中(黄色)・進行中(緑)の3つに分ける。 */}
            <fieldset className="seg seg3" aria-label="状態">
              <legend className="sr-only">状態</legend>
              {states.map(({ status, label, onSelect }) => (
                <button
                  key={status}
                  type="button"
                  className={[
                    status === "CALLED" ? "called" : "",
                    card.status === status ? "on" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  aria-pressed={card.status === status}
                  onClick={() => onSelect(card.id)}
                >
                  {label}
                </button>
              ))}
            </fieldset>
          </div>
          {tableChips}
          <p className="note-line">
            {tableChips
              ? "状態・対戦台は選ぶとすぐ保存されます。"
              : "状態は選ぶとすぐ保存されます。"}
          </p>
        </div>
      )}
    </Modal>
  );
}
