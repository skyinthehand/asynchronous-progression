import type { Entrant } from "../../domain/entities/entrant.js";
import type { MatchCard } from "../../domain/entities/matchCard.js";
import type { Notice } from "../../domain/entities/notice.js";
import { finalMatchSide } from "../../domain/rules/finalMatch.js";

interface FinalsGuidePageProps {
  notice: Notice | null;
  matchCards: MatchCard[];
  entrantById: Map<string, Entrant>;
}

const SIDES = [
  { side: "WINNERS", label: "勝者側" },
  { side: "LOSERS", label: "敗者側" },
] as const;

/**
 * 010-usability-signifiers(#2): 本戦案内。管理画面「06 進行ルール・案内文」に
 * 書いた、最後の対戦が終わった選手への案内文をあとから読み返せるようにする
 * (最後の対戦の直後に出るポップアップは一度しか出ないため)。
 */
export function FinalsGuidePage({
  notice,
  matchCards,
  entrantById,
}: FinalsGuidePageProps) {
  const nameOf = (id: string | null) =>
    id ? (entrantById.get(id)?.name ?? id) : "BYE";

  return (
    <div className="finals-guide">
      {SIDES.map(({ side, label }) => {
        const finals = matchCards.filter(
          (card) => finalMatchSide(card, matchCards) === side,
        );
        if (finals.length === 0) return null;
        const finished = finals.filter((card) => card.status === "COMPLETED");
        const message =
          side === "WINNERS"
            ? notice?.winnersFinalMessage
            : notice?.losersFinalMessage;
        return (
          <article key={side}>
            <h3>予選{label}の最後の対戦が終わった選手へ</h3>
            <p className="finals-guide-who">
              {finished.length > 0
                ? finished
                    .map(
                      (card) =>
                        `${nameOf(card.entrant1Id)} ・ ${nameOf(card.entrant2Id)}`,
                    )
                    .join(" / ")
                : "最後の対戦はまだ終わっていません"}
            </p>
            {message?.trim() ? (
              <p className="finals-guide-message">{message}</p>
            ) : (
              <p>
                案内文が設定されていません。管理画面の「06
                進行ルール・案内文」で設定してください。
              </p>
            )}
          </article>
        );
      })}
    </div>
  );
}
