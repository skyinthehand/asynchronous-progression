import { useState } from "react";
import { Modal } from "../../components/index.js";
import type { Entrant } from "../../domain/entities/entrant.js";
import type { MatchCard } from "../../domain/entities/matchCard.js";
import { formatAwayStartedAt } from "../../domain/rules/awayPeriodFormat.js";
import { currentAwayPeriod } from "../../domain/rules/awayStatus.js";
import { isTableOccupied } from "../../domain/rules/tableAssignment.js";
import type { MatchResultSubmission } from "./ScoreEntryForm.js";
import { ScoreEntryForm } from "./ScoreEntryForm.js";
import { TableChips } from "./TableChips.js";

interface CallMatchModalProps {
  card: MatchCard;
  entrantById: Map<string, Entrant>;
  tableNumbers: string[];
  /** start.ggにまだ登録されていない対戦台の番号(⚠️ の印を付ける)。 */
  pendingNumbers: string[];
  /** 対戦台選択肢の占有判定に使う、プール全体の対戦カード一覧。 */
  matchCards: MatchCard[];
  /** 「呼び出し中にする」。 */
  onCall: (tableNumber: string | null) => void;
  /** 「進行中にする」。 */
  onStart: (tableNumber: string | null) => void;
  onSubmitResult: (result: MatchResultSubmission) => void;
  onClose: () => void;
}

function entrantName(entrantById: Map<string, Entrant>, id: string | null) {
  if (!id) return "BYE";
  return entrantById.get(id)?.name ?? id;
}

interface AwayNote {
  name: string;
  startedAt: string;
  reason: string | null;
}

/**
 * ユーザーフィードバック(2026-08-14): 次戦候補の対戦に離席中の出場者が
 * いる場合、離席記録モーダルと同様に離席時刻(日本時間)・理由をここにも
 * 表示する(候補ではあるものの、実際には呼んでも試合を始められないこと
 * を進行担当者に伝えるため)。
 */
function awayEntrantNotes(
  entrantById: Map<string, Entrant>,
  card: MatchCard,
): AwayNote[] {
  const notes: AwayNote[] = [];
  for (const id of [card.entrant1Id, card.entrant2Id]) {
    if (!id) continue;
    const entrant = entrantById.get(id);
    if (!entrant) continue;
    const away = currentAwayPeriod(entrant);
    if (!away) continue;
    notes.push({
      name: entrant.name,
      startedAt: away.startedAt,
      reason: away.reason,
    });
  }
  return notes;
}

/**
 * 010-usability-signifiers(#7): まだ始まっていない対戦のモーダル。「今やる
 * こと」・結果確定後の自動表示(FR-022)・ブラケットのどこから開いても同じ
 * ものを出す。対戦台は選ばなくてもよい。選ばずに閉じた場合は対戦の状態を
 * 変更しない(FR-025)。すでに終わった対戦の記録用に、呼び出さずに結果だけを
 * 入力することもできる。
 */
export function CallMatchModal({
  card,
  entrantById,
  tableNumbers,
  pendingNumbers,
  matchCards,
  onCall,
  onStart,
  onSubmitResult,
  onClose,
}: CallMatchModalProps) {
  // 先に決めてある対戦台が空いていれば、選んだ状態で開く。
  const [tableNumber, setTableNumber] = useState<string | null>(
    card.tableNumber && !isTableOccupied(card.tableNumber, matchCards, card.id)
      ? card.tableNumber
      : null,
  );
  const [resultOnly, setResultOnly] = useState(false);
  const awayNotes = awayEntrantNotes(entrantById, card);

  if (resultOnly) {
    return (
      <Modal title={`${card.identifier}の編集`} onClose={onClose}>
        <ScoreEntryForm
          card={card}
          entrantById={entrantById}
          onSubmit={onSubmitResult}
        />
      </Modal>
    );
  }

  return (
    <Modal title={`${card.identifier}の呼び出し`} onClose={onClose}>
      <div className="call-match-modal-body">
        <p className="call-match-names">
          <span>{entrantName(entrantById, card.entrant1Id)}</span>
          <span className="vs">vs</span>
          <span>{entrantName(entrantById, card.entrant2Id)}</span>
        </p>
        {awayNotes.length > 0 && (
          <div className="next-match-modal-away-warning" role="alert">
            {awayNotes.map((note) => (
              <p key={note.name}>
                {note.name}が離席中です({formatAwayStartedAt(note.startedAt)}〜
                {note.reason && `・${note.reason}`})
              </p>
            ))}
          </div>
        )}
        {tableNumbers.length > 0 && (
          <TableChips
            card={card}
            tableNumbers={tableNumbers.filter(
              (number) => !isTableOccupied(number, matchCards, card.id),
            )}
            matchCards={matchCards}
            value={tableNumber}
            onSelect={setTableNumber}
            enforceOccupancy
            pendingNumbers={pendingNumbers}
          />
        )}
        {/* ユーザーフィードバック(2026-12-20): 押す頻度が高い「進行中に
            する」を強調する。 */}
        <div className="call-match-actions">
          <button
            type="button"
            className="btn-primary"
            onClick={() => onStart(tableNumber)}
          >
            進行中にする
          </button>
          <button type="button" onClick={() => onCall(tableNumber)}>
            呼び出し中にする
          </button>
        </div>
        <button
          type="button"
          className="btn-link"
          onClick={() => setResultOnly(true)}
        >
          呼び出さずに結果を入力する
        </button>
      </div>
    </Modal>
  );
}
