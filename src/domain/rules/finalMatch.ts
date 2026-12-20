import type { MatchCard } from "../entities/matchCard.js";

/**
 * 010-usability-signifiers(#2): その対戦がプール内の勝者側・敗者側それぞれの
 * 「最後の対戦」(その側で round の絶対値が最大の対戦)なら、その側を返す。
 * シングルエリミネーションは敗者側が無いので勝者側だけ。勝者側・敗者側
 * 以外(総当り等)は null。
 */
export function finalMatchSide(
  card: MatchCard,
  matchCards: MatchCard[],
): "WINNERS" | "LOSERS" | null {
  if (card.bracketSide !== "WINNERS" && card.bracketSide !== "LOSERS") {
    return null;
  }
  const side = card.bracketSide;
  const maxRound = Math.max(
    ...matchCards
      .filter((other) => other.bracketSide === side)
      .map((other) => Math.abs(other.round)),
  );
  return Math.abs(card.round) === maxRound ? side : null;
}
