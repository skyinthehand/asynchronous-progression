import type { MatchCard } from "../entities/matchCard.js";

/**
 * 005-stream-match-lock: start.gg上で配信(ストリーム)が割り当てられている
 * 対戦カードかどうかを判定する。`isPreviewSetId`(previewId.ts)・
 * `isEntrantAway`(awayStatus.ts)と同様、状態判定を専用の名前付き関数に
 * 切り出す設計方針に沿う。
 *
 * `isLocked`(後続対戦の進行によるロック)・プレビューモード(ブラケット
 * 未開始によるプール全体のロック)とは独立した、対戦カード単位の3つ目の
 * ロック条件。対戦カードの状態(未着手・進行中・確定済み)を問わず一律に
 * 適用され、確定済みカードの結果修正もロックの対象に含む
 * (spec.md Edge Cases参照)。
 */
export function isStreamLocked(card: MatchCard): boolean {
  if (!card.isStreamed) return false;
  // 006-stream-unassign-for-result: 本ツールで配信台を対戦台で上書きした
  // 対戦は、そのとき割り当てられていた配信のままである限り、配信台より
  // 対戦台を優先してロックしない。上書き後に別の配信が割り当てられたら
  // (IDが変わったら)、外部での新しい割り当てとして再びロックする。
  const override = card.streamOverride ?? null;
  return !(override !== null && override.streamId === (card.streamId ?? null));
}

/**
 * 006-stream-unassign-for-result FR-001/FR-009/FR-010: 配信台を対戦台で
 * 上書きする確認モーダルを開けるか。配信ロック中で、配信予定(未着手・
 * 呼び出し中)の対戦に限る。配信中(進行中)・確定済みは対象外。
 */
export function canOverrideStream(
  card: MatchCard,
  { readOnly, isPreviewMode }: { readOnly: boolean; isPreviewMode: boolean },
): boolean {
  return (
    isStreamLocked(card) &&
    (card.status === "NOT_STARTED" || card.status === "CALLED") &&
    !readOnly &&
    !isPreviewMode
  );
}

/**
 * ユーザーフィードバック(2026-10-16): 配信(ストリーム)が割り当てられて
 * いても、実際にその対戦が始まっているとは限らない(start.gg上で先に
 * streamだけ割り当てられ、対戦の呼び出し・開始は別タイミングで行われる
 * ことがある)。「配信中」固定ではなく、対戦の状態に応じて「配信予定」
 * (未着手)/「配信中」(進行中)を出し分け、確定済みは表示しない。
 */
export function streamBadgeLabel(card: MatchCard): string | null {
  // 006-stream-unassign-for-result: 上書きした対戦は対戦台を優先し、配信の
  // バッジを出さない。
  if (!isStreamLocked(card)) return null;
  // 呼び出し中(CALLED)はまだ対戦が始まっていないため「配信予定」のまま。
  if (card.status === "NOT_STARTED" || card.status === "CALLED") {
    return "配信予定";
  }
  // ユーザーフィードバック(2026-10-20): start.ggは結果入力後もstreamの
  // 割り当てを残すため、確定済みも「配信中」としていると、配信台の結果を
  // 入力した後もずっと「配信中」と表示されていた。確定済みはバッジを
  // 表示しない(結果修正のロック(isStreamLocked)はそのまま維持する)。
  return card.status === "COMPLETED" ? null : "配信中";
}
