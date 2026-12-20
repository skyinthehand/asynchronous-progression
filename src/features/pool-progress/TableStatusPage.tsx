import type { Entrant } from "../../domain/entities/entrant.js";
import type { MatchCard } from "../../domain/entities/matchCard.js";
import { isStreamLocked } from "../../domain/rules/streamLock.js";
import { findOccupyingMatchCard } from "../../domain/rules/tableAssignment.js";

interface TableStatusPageProps {
  tableNumbers: string[];
  matchCards: MatchCard[];
  entrantById: Map<string, Entrant>;
  /** 次に呼び出す対戦(無ければ空きの台は押せない)。 */
  nextCard: MatchCard | null;
  readOnly: boolean;
  onOpenCard: (matchCardId: string) => void;
  onCallNext: () => void;
}

/** 台状況。使用中の台はその対戦を、空きの台は次の呼び出しを開く。 */
export function TableStatusPage({
  tableNumbers,
  matchCards,
  entrantById,
  nextCard,
  readOnly,
  onOpenCard,
  onCallNext,
}: TableStatusPageProps) {
  const nameOf = (id: string | null) =>
    id ? (entrantById.get(id)?.name ?? id) : "BYE";

  if (tableNumbers.length === 0) {
    return (
      <p>
        対戦台が設定されていません。管理画面で設定するか、呼び出したあとの対戦の「状態・対戦台を変える」から追加してください。
      </p>
    );
  }

  return (
    <div className="table-strip-grid">
      {tableNumbers.map((n) => {
        const occupying = findOccupyingMatchCard(n, matchCards);
        return (
          <button
            key={n}
            type="button"
            className={occupying ? "tcell" : "tcell free"}
            disabled={
              readOnly || (occupying ? isStreamLocked(occupying) : !nextCard)
            }
            onClick={() =>
              occupying ? onOpenCard(occupying.id) : onCallNext()
            }
          >
            <strong>卓 {n}</strong>
            <span>
              {occupying
                ? `${occupying.status === "CALLED" ? "呼び出し中 · " : ""}${occupying.identifier} · ${nameOf(occupying.entrant1Id)} vs ${nameOf(occupying.entrant2Id)}`
                : nextCard
                  ? `空き · ${nextCard.identifier} を呼び出す`
                  : "空き"}
            </span>
          </button>
        );
      })}
    </div>
  );
}
