import type { Entrant } from "../entities/entrant.js";
import type { MatchCard } from "../entities/matchCard.js";
import { isEntrantAway } from "./awayStatus.js";
import { computeBracketLayout } from "./bracketLayout.js";
import { computeCallableAt, roundStage } from "./callOrder.js";
import { isStreamLocked } from "./streamLock.js";
import { isTableOccupied } from "./tableAssignment.js";

export interface NextMatchSuggestion {
  matchCardId: string;
  /** 対応する対戦台番号。`tableNumbers`未設定時のフォールバックではnull。 */
  table: string | null;
}

/**
 * FR-001: 出場者の両方の枠が確定していない対戦カード(先行する対戦の
 * 結果待ちの対戦、および不戦勝(BYE)によって片方の枠にしか対戦相手が
 * 存在しない対戦を含む)は、理由を問わず次戦候補の対象外とする。
 * 005-stream-match-lock FR-006: 配信台が設定されている対戦カードも
 * 対象外とする(配信側で進行されるため、プール進行担当者が呼ぶ対象では
 * ない)。
 */
function isEligible(card: MatchCard): boolean {
  return (
    card.status === "NOT_STARTED" &&
    card.entrant1Id !== null &&
    card.entrant2Id !== null &&
    !isStreamLocked(card)
  );
}

/** bracketLayout.tsが算出する組合せ図上の縦位置(slot)を対戦カードIDで引けるようにする(FR-006)。 */
function buildSlotByCardId(matchCards: MatchCard[]): Map<string, number> {
  const slotByCardId = new Map<string, number>();
  for (const sideLayout of computeBracketLayout(matchCards)) {
    for (const layoutsInRound of sideLayout.matchesByRound.values()) {
      for (const entry of layoutsInRound) {
        slotByCardId.set(entry.card.id, entry.slot);
      }
    }
  }
  return slotByCardId;
}

/** 対戦カードの出場者のいずれかが、渡された離席中出場者ID集合に含まれるか。 */
function hasAwayEntrant(card: MatchCard, awayEntrantIds: Set<string>): boolean {
  return (
    (card.entrant1Id !== null && awayEntrantIds.has(card.entrant1Id)) ||
    (card.entrant2Id !== null && awayEntrantIds.has(card.entrant2Id))
  );
}

/**
 * 適格な候補同士の優先順位を比較する(009-call-order-fairness FR-001〜FR-001a)。
 *
 * 1. 出場者のどちらかが離席中の対戦は最後に回す(呼んでも試合を始められない
 *    ため。ユーザーフィードバック2026-08-14)。
 * 2. 呼べる状態になった時刻が早い対戦を先にする(先着順)。ある選手の対戦が
 *    呼べる状態になってから呼ばれるまでに、別の選手が2回試合を始めることが
 *    ないようにするため(誰かの2試合目が呼べるのは1試合目が終わったあと)。
 *    003 の「プール抜けからの遠さ」では、敗者側の対戦が出たそばから呼ばれ、
 *    待ちが勝者側に偏っていた(Issue #1)。
 * 3. 同時に呼べる状態になった対戦どうしは、ラウンドの対応順
 *    (W1 → L1 → W2 → L2 → L3 → W3 …)で早い段を先にする。
 * 4. それも同じなら組合せ図上でより上(slotが小さい)を先にする。
 * 5. 最後に round → identifier。
 */
function compareByPriority(
  a: MatchCard,
  b: MatchCard,
  cardById: Map<string, MatchCard>,
  slotByCardId: Map<string, number>,
  awayEntrantIds: Set<string>,
): number {
  const aHasAway = hasAwayEntrant(a, awayEntrantIds);
  const bHasAway = hasAwayEntrant(b, awayEntrantIds);
  if (aHasAway !== bHasAway) {
    return aHasAway ? 1 : -1;
  }
  const callableA = computeCallableAt(a, cardById);
  const callableB = computeCallableAt(b, cardById);
  if (callableA !== callableB) return callableA - callableB;
  const stageA = roundStage(a);
  const stageB = roundStage(b);
  if (stageA !== stageB) return stageA - stageB;
  const slotA = slotByCardId.get(a.id);
  const slotB = slotByCardId.get(b.id);
  if (slotA !== undefined && slotB !== undefined && slotA !== slotB) {
    return slotA - slotB;
  }
  if (a.round !== b.round) return a.round - b.round;
  return a.identifier.localeCompare(b.identifier);
}

function pickBest(
  candidates: MatchCard[],
  cardById: Map<string, MatchCard>,
  slotByCardId: Map<string, number>,
  awayEntrantIds: Set<string>,
): MatchCard | null {
  if (candidates.length === 0) return null;
  return [...candidates].sort((a, b) =>
    compareByPriority(a, b, cardById, slotByCardId, awayEntrantIds),
  )[0];
}

/**
 * 次に呼ぶべき対戦カードのサジェストを計算する。出場者の両方の枠が確定して
 * いない対戦(不戦勝(BYE)を含む)と配信台の対戦は候補から除外し(003 FR-001、
 * 005 FR-006)、残りを compareByPriority の順(009-call-order-fairness の
 * 先着順)に、空いている対戦台ごとに1件ずつ割り当てる。`tableNumbers`が
 * 未設定(空配列)の場合は同じ順で1件だけ返す。
 *
 * `entrants`を渡すと、出場者のどちらかが離席中の対戦は優先度を最下位に回す
 * (呼んでも試合を始められないため)。省略時はこの判定を行わない。
 */
export function computeNextMatchSuggestions(
  matchCards: MatchCard[],
  tableNumbers: string[],
  entrants: Entrant[] = [],
): NextMatchSuggestion[] {
  const pending = matchCards.filter(isEligible);
  if (pending.length === 0) {
    return [];
  }

  const cardById = new Map(matchCards.map((card) => [card.id, card]));
  const slotByCardId = buildSlotByCardId(matchCards);
  const awayEntrantIds = new Set(
    entrants.filter(isEntrantAway).map((entrant) => entrant.id),
  );

  if (tableNumbers.length === 0) {
    const best = pickBest(pending, cardById, slotByCardId, awayEntrantIds);
    return best ? [{ matchCardId: best.id, table: null }] : [];
  }

  const suggestions: NextMatchSuggestion[] = [];
  const alreadySuggested = new Set<string>();
  for (const tableNumber of tableNumbers) {
    if (isTableOccupied(tableNumber, matchCards)) {
      continue;
    }
    const candidates = pending.filter((card) => !alreadySuggested.has(card.id));
    const best = pickBest(candidates, cardById, slotByCardId, awayEntrantIds);
    if (best) {
      suggestions.push({ matchCardId: best.id, table: tableNumber });
      alreadySuggested.add(best.id);
    }
  }
  return suggestions;
}

/**
 * デザイン刷新(2026-10-09): モックアップの「次の対戦」セクション・
 * ブラケットカードの「保留」表示用。出場者が両方確定済み・未着手だが、
 * 出欠/離席のため次戦候補(computeNextMatchSuggestions)には選ばれて
 * いない対戦カードを、理由テキスト付きで返す。
 */
export interface BlockedMatch {
  matchCardId: string;
  /** 例: "Alice（離席中）・Bob（欠席）" */
  reason: string;
}

/**
 * 「保留」(呼べない)とみなす理由。出欠未確認(UNKNOWN)は既定値であり
 * ほとんどの対戦が常にこの状態から始まるため、ここでは含めない
 * (computeNextMatchSuggestions自体も出欠未確認を理由に候補から除外して
 * いない。離席中・欠席の確定済みの情報のみを理由とする)。
 */
function unavailabilityReason(entrant: Entrant | undefined): string | null {
  if (!entrant) return null;
  if (isEntrantAway(entrant)) return "離席中";
  if (entrant.attendance === "ABSENT") return "欠席";
  return null;
}

export function computeBlockedMatches(
  matchCards: MatchCard[],
  entrants: Entrant[],
  suggestedCardIds: Set<string>,
): BlockedMatch[] {
  const entrantById = new Map(entrants.map((entrant) => [entrant.id, entrant]));
  const blocked: BlockedMatch[] = [];
  for (const card of matchCards) {
    if (card.status !== "NOT_STARTED") continue;
    if (!card.entrant1Id || !card.entrant2Id) continue;
    if (suggestedCardIds.has(card.id)) continue;
    const reasons = [card.entrant1Id, card.entrant2Id]
      .map((id) => {
        const why = unavailabilityReason(entrantById.get(id));
        return why ? `${entrantById.get(id)?.name ?? id}（${why}）` : null;
      })
      .filter((text): text is string => text !== null);
    if (reasons.length > 0) {
      blocked.push({ matchCardId: card.id, reason: reasons.join("・") });
    }
  }
  return blocked;
}
