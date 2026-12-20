import type { Entrant } from "../entities/entrant.js";
import type { MatchCard } from "../entities/matchCard.js";
import { isEntrantAway } from "./awayStatus.js";
import type { NextMatchSuggestion } from "./nextMatchSuggestion.js";
import { isStreamLocked } from "./streamLock.js";

/**
 * 010-usability-signifiers(#7): 進行の段階で、進行担当者が今やること。
 * - CALL: 空いている卓に次の対戦を呼び出す
 * - START: 呼び出した選手がそろったら進行中にする
 * - RESULT: 終わった対戦の結果を入力する
 */
export interface NextAction {
  kind: "CALL" | "START" | "RESULT";
  matchCardId: string;
}

function byTable(a: MatchCard, b: MatchCard): number {
  if (a.tableNumber !== null && b.tableNumber !== null) {
    const order = a.tableNumber.localeCompare(b.tableNumber, undefined, {
      numeric: true,
    });
    if (order !== 0) return order;
  } else if (a.tableNumber !== b.tableNumber) {
    return a.tableNumber === null ? 1 : -1;
  }
  return a.identifier.localeCompare(b.identifier);
}

/**
 * 今やることを、先にやる順に返す。卓を空けたままにしないよう、呼び出し →
 * 進行中にする → 結果の入力の順にする。呼び出せる対戦が離席中の選手の
 * 対戦しか無いときは、呼んでも始められないため呼び出しを最後に回す。
 * 配信台で進める対戦はこのツールで操作できないため含めない。
 */
export function computeNextActions(
  matchCards: MatchCard[],
  suggestions: NextMatchSuggestion[],
  entrants: Entrant[],
): NextAction[] {
  const operable = matchCards
    .filter((card) => !isStreamLocked(card))
    .sort(byTable);
  const actions: NextAction[] = [
    ...operable
      .filter((card) => card.status === "CALLED")
      .map((card) => ({ kind: "START" as const, matchCardId: card.id })),
    ...operable
      .filter((card) => card.status === "IN_PROGRESS")
      .map((card) => ({ kind: "RESULT" as const, matchCardId: card.id })),
  ];

  const top = suggestions[0];
  const topCard = top && matchCards.find((card) => card.id === top.matchCardId);
  if (!topCard) return actions;
  const call: NextAction = { kind: "CALL", matchCardId: topCard.id };
  const awayIds = new Set(
    entrants.filter(isEntrantAway).map((entrant) => entrant.id),
  );
  const hasAway = [topCard.entrant1Id, topCard.entrant2Id].some(
    (id) => id !== null && awayIds.has(id),
  );
  return hasAway ? [...actions, call] : [call, ...actions];
}
