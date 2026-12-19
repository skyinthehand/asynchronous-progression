import type { Entrant } from "../entities/entrant.js";
import type { MatchCard } from "../entities/matchCard.js";
import type { Pool } from "../entities/pool.js";

/**
 * 010-usability-signifiers(#7): プールの今の段階。段階の帯
 * (PoolStageGuide)で、進行担当者が次にやることを示すために使う。
 */
export type PoolStage = "ROLL_CALL" | "BRIEFING" | "PROGRESS";

/**
 * 段階の判定(research #1)。対戦・出欠の状態から導くため、別の端末や
 * 同期で状態が変わっても正しく追従する。
 *
 * - いずれかの対戦が呼び出し中・進行中・確定済み、または進行を始めた
 *   記録(progressStartedAt)があれば「進行」
 * - そうでなく、出欠が未確認の選手がいれば「点呼」
 * - そうでなく、注意事項を説明した記録(noticeExplainedAt)が無ければ「説明」
 * - それ以外は「進行」
 */
export function poolStage(
  pool: Pool | null,
  entrants: Entrant[],
  matchCards: MatchCard[],
): PoolStage {
  const started = matchCards.some((card) => card.status !== "NOT_STARTED");
  if (started || pool?.progressStartedAt) return "PROGRESS";
  if (entrants.some((entrant) => entrant.attendance === "UNKNOWN")) {
    return "ROLL_CALL";
  }
  if (!pool?.noticeExplainedAt) return "BRIEFING";
  return "PROGRESS";
}
