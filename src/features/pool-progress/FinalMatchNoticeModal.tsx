import { Modal } from "../../components/index.js";
import type { Entrant } from "../../domain/entities/entrant.js";
import type { MatchCard } from "../../domain/entities/matchCard.js";
import type { FinalMatchNotice } from "./usePoolProgress.js";

interface FinalMatchNoticeModalProps {
  notice: FinalMatchNotice;
  card: MatchCard | undefined;
  entrantById: Map<string, Entrant>;
  onAcknowledge: () => void;
}

/**
 * 010-usability-signifiers(#2): 予選の勝者側・敗者側の最後の対戦を確定した
 * ときに、その対戦の選手に伝える説明(管理画面で設定)を出す
 * (contracts/ui.md「最終マッチ後のポップアップ」)。確認するまで閉じない。
 */
export function FinalMatchNoticeModal({
  notice,
  card,
  entrantById,
  onAcknowledge,
}: FinalMatchNoticeModalProps) {
  const names = [card?.entrant1Id, card?.entrant2Id]
    .map((id) => (id ? (entrantById.get(id)?.name ?? id) : null))
    .filter((name): name is string => name !== null);
  const title =
    notice.side === "WINNERS"
      ? "予選勝者側の最終マッチが終わりました"
      : "予選敗者側の最終マッチが終わりました";
  return (
    <Modal
      title={title}
      onClose={onAcknowledge}
      className="final-match-notice-modal"
      footer={
        <button type="button" className="btn primary" onClick={onAcknowledge}>
          確認しました
        </button>
      }
    >
      {names.length > 0 && (
        <p className="final-match-notice-names">{names.join(" ・ ")}</p>
      )}
      <p className="final-match-notice-message">{notice.message}</p>
    </Modal>
  );
}
