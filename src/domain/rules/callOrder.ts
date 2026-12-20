import type { MatchCard } from "../entities/matchCard.js";

/**
 * 009-call-order-fairness: 次の対戦の候補を先着順に並べるための値
 * (data-model.md)。通信も保存もしない純粋関数。
 */

/**
 * ラウンドの対応順の段(research #4)。勝者側の1ラウンドに敗者側の
 * 2ラウンドが対応する順 W1 → L1 → W2 → L2 → L3 → W3 → L4 → L5 … を
 * 1, 2, 3, 4, 5, 6, 7, 8 … とする。同時に呼べる状態になった対戦どうしの
 * 並びに使う。勝者側・敗者側以外(総当り等)は単純にラウンドの数。
 */
export function roundStage(card: MatchCard): number {
  const round = Math.abs(card.round);
  if (card.bracketSide === "WINNERS") {
    return round <= 1 ? 1 : 3 * (round - 1);
  }
  if (card.bracketSide === "LOSERS") {
    if (round <= 1) return 2;
    if (round % 2 === 0) return 3 * (round / 2) + 1;
    return 3 * ((round - 1) / 2) + 2;
  }
  return round;
}

function sourceCompletedAt(
  sourceMatchId: string | null,
  cardById: Map<string, MatchCard>,
): number {
  if (sourceMatchId === null) return 0;
  const completedAt = cardById.get(sourceMatchId)?.completedAt ?? null;
  if (completedAt === null) return 0;
  const time = Date.parse(completedAt);
  return Number.isNaN(time) ? 0 : time;
}

/**
 * 対戦が呼べる状態になった時刻(ミリ秒)。2つの枠それぞれの出場元の対戦の
 * 完了時刻のうち遅いほう(枠の出場者は出場元の対戦の勝者または敗者なので、
 * 出場元の完了時刻 = その選手の前の対戦が終わった時刻)。出場元が無い枠
 * (初戦のシード)や完了時刻が分からない枠は 0(最も早い)とみなす。
 */
export function computeCallableAt(
  card: MatchCard,
  cardById: Map<string, MatchCard>,
): number {
  return Math.max(
    sourceCompletedAt(card.entrant1SourceMatchId, cardById),
    sourceCompletedAt(card.entrant2SourceMatchId, cardById),
  );
}
