import { describe, expect, it } from "vitest";
import { finalMatchSide } from "../../../../src/domain/rules/finalMatch.js";
import { MatchCardSchema } from "../../../../src/domain/schemas/matchCard.js";

function card(id: string, bracketSide: string, round: number) {
  return MatchCardSchema.parse({
    id,
    poolId: "pool-1",
    identifier: id,
    round,
    bracketSide,
    tableNumber: null,
    entrant1Id: "e1",
    entrant2Id: "e2",
    winnerId: null,
    score: null,
    status: "NOT_STARTED",
    isLocked: false,
    editHistory: [],
    localOnly: false,
    entrant1SourceMatchId: null,
    entrant2SourceMatchId: null,
  });
}

describe("finalMatchSide", () => {
  const cards = [
    card("w1", "WINNERS", 1),
    card("wf", "WINNERS", 2),
    card("l1", "LOSERS", -1),
    card("lf", "LOSERS", -2),
  ];

  it("identifies the last match of each side", () => {
    expect(finalMatchSide(cards[1], cards)).toBe("WINNERS");
    expect(finalMatchSide(cards[3], cards)).toBe("LOSERS");
  });

  it("returns null for other matches", () => {
    expect(finalMatchSide(cards[0], cards)).toBeNull();
    expect(finalMatchSide(cards[2], cards)).toBeNull();
  });

  it("only has a winners-side final in single elimination", () => {
    const single = [card("r1", "WINNERS", 1), card("f", "WINNERS", 2)];
    expect(finalMatchSide(single[1], single)).toBe("WINNERS");
  });

  it("returns null for round robin cards", () => {
    const rr = card("x", "N/A", 1);
    expect(finalMatchSide(rr, [rr])).toBeNull();
  });
});
