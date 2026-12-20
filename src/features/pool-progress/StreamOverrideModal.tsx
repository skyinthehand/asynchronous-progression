import { useState } from "react";
import { Modal } from "../../components/index.js";
import type { MatchCard } from "../../domain/entities/matchCard.js";
import { isTableOccupied } from "../../domain/rules/tableAssignment.js";
import type { AddStationResult } from "../stations/addStation.js";
import type { StreamOverrideResult } from "../streamOverride/overrideStream.js";
import { TableChips } from "./TableChips.js";

interface StreamOverrideModalProps {
  card: MatchCard;
  /** 上書きに使える対戦台(プールの対戦台のうちstart.gg未登録でないもの)。 */
  tableNumbers: string[];
  matchCards: MatchCard[];
  onOverride: (tableNumber: string) => Promise<StreamOverrideResult>;
  /** 007 の対戦台の追加(モーダルの中から追加できるようにする)。 */
  onAddTable?: (input: string) => Promise<AddStationResult>;
  onSuggestNumber?: () => Promise<string>;
  onClose: () => void;
  /** 上書きに成功した(続けて通常の編集モーダルを開く)。 */
  onOverridden: () => void;
}

/**
 * 006-stream-unassign-for-result: 配信台で進める予定だった対戦を、対戦台
 * での進行に切り替える確認モーダル。配信側の進行と被らないよう、通常の
 * モーダルとひと目で区別できる強い警告の見た目にし、プールで試合中・
 * 試合終了であることの再確認を促す(spec FR-002)。
 */
export function StreamOverrideModal({
  card,
  tableNumbers,
  matchCards,
  onOverride,
  onAddTable,
  onSuggestNumber,
  onClose,
  onOverridden,
}: StreamOverrideModalProps) {
  // モーダルの中で追加した対戦台も選択肢に出す。
  const [addedNumbers, setAddedNumbers] = useState<string[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [completedNotice, setCompletedNotice] = useState(false);

  const choices = [
    ...tableNumbers,
    ...addedNumbers.filter((number) => !tableNumbers.includes(number)),
  ];

  // 使用中の対戦台へ移すと、同じ卓に2つの対戦が割り当てられるため選べない。
  // 開いている間に使われ始めた場合も含めて、そのつど確かめる。
  const canOverride =
    selected !== null && !isTableOccupied(selected, matchCards, card.id);

  async function handleAddTable(input: string): Promise<AddStationResult> {
    if (!onAddTable) {
      return { kind: "invalid", message: "対戦台を追加できません。" };
    }
    const result = await onAddTable(input);
    if (result.kind !== "added") return result;
    if (result.registration === "pending") {
      // start.ggに未登録の対戦台は、その場で割り当てられないため使えない。
      setError(
        `対戦台 ${result.tableNumber} はまだ start.gg に登録されていないため、配信台の上書きには使えません。`,
      );
      return result;
    }
    setAddedNumbers((prev) =>
      prev.includes(result.tableNumber) ? prev : [...prev, result.tableNumber],
    );
    setSelected(result.tableNumber);
    setError(null);
    return result;
  }

  async function handleOverride() {
    if (selected === null || !canOverride || submitting) return;
    setSubmitting(true);
    setError(null);
    let result: StreamOverrideResult;
    try {
      result = await onOverride(selected);
    } catch (caught) {
      setSubmitting(false);
      setError(caught instanceof Error ? caught.message : String(caught));
      return;
    }
    setSubmitting(false);
    switch (result.kind) {
      case "overridden":
        onOverridden();
        return;
      case "already-completed":
        setCompletedNotice(true);
        return;
      case "failed":
      case "unavailable":
        setError(result.message);
        return;
    }
  }

  if (completedNotice) {
    return (
      <Modal
        title={`⚠️ ${card.identifier}: 配信台から外して結果を入力しますか?`}
        onClose={onClose}
        className="stream-override-modal"
        footer={
          <button type="button" onClick={onClose}>
            閉じる
          </button>
        }
      >
        <p role="alert">
          start.ggで既に結果が入力されています。start.ggの結果を取り込みます。
        </p>
      </Modal>
    );
  }

  return (
    <Modal
      title={`⚠️ ${card.identifier}: 配信台から外して結果を入力しますか?`}
      onClose={onClose}
      className="stream-override-modal"
      footer={
        <>
          <button type="button" onClick={onClose} disabled={submitting}>
            キャンセル
          </button>
          <button
            type="button"
            className="btn danger solid"
            onClick={handleOverride}
            disabled={!canOverride || submitting}
          >
            {submitting ? "外しています…" : "外して続ける"}
          </button>
        </>
      }
    >
      <p className="stream-override-reminder">
        🚨
        プールで試合中である、もしくは、プールで試合が終わったことを必ずこのタイミングで再確認してください。
      </p>
      <p>
        この対戦は配信台で進行する予定になっています。配信側で既に進行・結果入力されている可能性があります。配信担当者にも確認してください。
      </p>
      <p>
        対戦台を選んで「外して続ける」を押すと、start.ggでこの対戦に対戦台を割り当て、このツールでは対戦台で進行する対戦として扱います。
      </p>
      <TableChips
        card={card}
        tableNumbers={choices}
        matchCards={matchCards}
        value={selected}
        onSelect={setSelected}
        enforceOccupancy
        label="進行に使う対戦台"
        onAddTable={onAddTable ? handleAddTable : undefined}
        onSuggestNumber={onSuggestNumber}
      />
      {error && (
        <p role="alert" className="table-add-error">
          {error}
        </p>
      )}
    </Modal>
  );
}
