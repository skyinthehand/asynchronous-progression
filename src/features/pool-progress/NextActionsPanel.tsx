import { useState } from "react";
import type { Entrant } from "../../domain/entities/entrant.js";
import type { MatchCard } from "../../domain/entities/matchCard.js";
import type { NextAction } from "../../domain/rules/nextActions.js";

interface NextActionsPanelProps {
  actions: NextAction[];
  matchCards: MatchCard[];
  entrantById: Map<string, Entrant>;
  onCall: () => void;
  onStart: (matchCardId: string) => void;
  onEnterResult: (matchCardId: string) => void;
}

const BUTTON: Record<NextAction["kind"], string> = {
  CALL: "卓を選んで呼び出す",
  START: "進行中にする",
  RESULT: "結果を入力",
};

/**
 * 010-usability-signifiers(#7): 進行の段階で「今やること」を1件だけ示す。
 * 画面の情報を増やさないよう、残りは「ほか N 件」を押したときだけ出す。
 */
export function NextActionsPanel({
  actions,
  matchCards,
  entrantById,
  onCall,
  onStart,
  onEnterResult,
}: NextActionsPanelProps) {
  const [restOpen, setRestOpen] = useState(false);
  const cardById = new Map(matchCards.map((card) => [card.id, card]));
  const nameOf = (id: string | null) =>
    id ? (entrantById.get(id)?.name ?? id) : "BYE";

  function run(action: NextAction) {
    if (action.kind === "CALL") onCall();
    else if (action.kind === "START") onStart(action.matchCardId);
    else onEnterResult(action.matchCardId);
  }

  const items = actions.flatMap((action) => {
    const card = cardById.get(action.matchCardId);
    return card ? [{ action, card }] : [];
  });
  const [first, ...rest] = items;

  if (!first) {
    const finished =
      matchCards.length > 0 &&
      matchCards.every((card) => card.status === "COMPLETED");
    return (
      <p className="next-card-empty">
        {finished
          ? "プール終了 — すべての対戦の結果が入りました。"
          : "今すぐ操作できる対戦はありません。配信台の対戦の結果や、対戦相手が決まるのを待っています。"}
      </p>
    );
  }

  return (
    <div className="next-card">
      <div className="next-card-main">
        <span className="next-card-kicker">今やること</span>
        <span className="next-card-entrants">
          {nameOf(first.card.entrant1Id)}
          <span className="vs">vs</span>
          {nameOf(first.card.entrant2Id)}
        </span>
        <button
          type="button"
          className="btn-primary"
          onClick={() => run(first.action)}
        >
          {BUTTON[first.action.kind]}
        </button>
        {rest.length > 0 && (
          <button
            type="button"
            className="btn-link"
            aria-expanded={restOpen}
            onClick={() => setRestOpen((open) => !open)}
          >
            {restOpen ? "閉じる" : `ほか ${rest.length} 件`}
          </button>
        )}
      </div>
      {restOpen && rest.length > 0 && (
        <ul className="next-actions-rest">
          {rest.map(({ action, card }) => (
            <li key={card.id}>
              <span className="next-actions-names">
                {nameOf(card.entrant1Id)}
                <span className="vs">vs</span>
                {nameOf(card.entrant2Id)}
              </span>
              <button
                type="button"
                aria-label={`${card.identifier} ${BUTTON[action.kind]}`}
                onClick={() => run(action)}
              >
                {BUTTON[action.kind]}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
