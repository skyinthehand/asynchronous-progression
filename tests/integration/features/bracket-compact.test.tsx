import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MatchCardSchema } from "../../../src/domain/schemas/matchCard.js";
import {
  BracketBoard,
  ROW_HEIGHT,
} from "../../../src/features/pool-progress/BracketBoard.js";

const HEADER_HEIGHT = 24;
const OLD_ROW_HEIGHT = 160;

function card(
  id: string,
  round: number,
  sources: [string | null, string | null],
) {
  return MatchCardSchema.parse({
    id,
    poolId: "pool-1",
    identifier: id,
    round,
    bracketSide: "WINNERS",
    tableNumber: null,
    entrant1Id: round === 1 ? `${id}-a` : null,
    entrant2Id: round === 1 ? `${id}-b` : null,
    winnerId: null,
    score: null,
    status: "NOT_STARTED",
    isLocked: false,
    editHistory: [],
    localOnly: false,
    entrant1SourceMatchId: sources[0],
    entrant2SourceMatchId: sources[1],
  });
}

/** 24人のプールの勝者側(1回戦12試合 → 6 → 3 …)に近い形を作る。 */
function winnersBracket() {
  const cards = [];
  let previous = Array.from({ length: 12 }, (_, i) =>
    card(`r1-${i}`, 1, [null, null]),
  );
  cards.push(...previous);
  let round = 2;
  while (previous.length > 1) {
    const next = [];
    for (let i = 0; i < previous.length; i += 2) {
      next.push(
        card(`r${round}-${i / 2}`, round, [
          previous[i]?.id ?? null,
          previous[i + 1]?.id ?? null,
        ]),
      );
    }
    cards.push(...next);
    previous = next;
    round++;
  }
  return cards;
}

describe("010-usability-signifiers: compact bracket (US5)", () => {
  it("draws the bracket at half or less of the previous height", () => {
    const { container } = render(
      <BracketBoard
        matchCards={winnersBracket()}
        entrantById={new Map()}
        nextCardIds={new Set()}
        blockedCardIds={new Set()}
        onRecordResult={() => {}}
        tableNumbers={[]}
        onAssignTable={async () => true}
        onSetInProgress={() => {}}
        onSetNotStarted={() => {}}
        onSetCalled={() => {}}
      />,
    );
    const tree = container.querySelector(".bracket-tree") as HTMLElement;
    const height = Number.parseInt(tree.style.height, 10);
    const rows = (height - HEADER_HEIGHT) / ROW_HEIGHT;
    expect(Number.isInteger(rows)).toBe(true);
    expect(ROW_HEIGHT).toBe(72);
    expect(height).toBeLessThanOrEqual(
      (HEADER_HEIGHT + rows * OLD_ROW_HEIGHT) / 2,
    );
  });
});
