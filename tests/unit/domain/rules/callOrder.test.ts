import { describe, expect, it } from "vitest";
import type { MatchCard } from "../../../../src/domain/entities/matchCard.js";
import {
  computeCallableAt,
  roundStage,
} from "../../../../src/domain/rules/callOrder.js";
import { MatchCardSchema } from "../../../../src/domain/schemas/matchCard.js";

function makeCard(overrides: Record<string, unknown>): MatchCard {
  return MatchCardSchema.parse({
    id: "card",
    poolId: "pool-1",
    identifier: "A",
    round: 1,
    bracketSide: "WINNERS",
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
    ...overrides,
  });
}

describe("roundStage", () => {
  it("orders W1, L1, W2, L2, L3, W3, L4, L5 as 1..8", () => {
    const order = [
      makeCard({ bracketSide: "WINNERS", round: 1 }),
      makeCard({ bracketSide: "LOSERS", round: -1 }),
      makeCard({ bracketSide: "WINNERS", round: 2 }),
      makeCard({ bracketSide: "LOSERS", round: -2 }),
      makeCard({ bracketSide: "LOSERS", round: -3 }),
      makeCard({ bracketSide: "WINNERS", round: 3 }),
      makeCard({ bracketSide: "LOSERS", round: -4 }),
      makeCard({ bracketSide: "LOSERS", round: -5 }),
    ].map(roundStage);
    expect(order).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("uses the plain round for other formats", () => {
    expect(roundStage(makeCard({ bracketSide: "N/A", round: 3 }))).toBe(3);
  });
});

describe("computeCallableAt", () => {
  const early = makeCard({
    id: "early",
    status: "COMPLETED",
    completedAt: "2026-12-03T10:00:00.000Z",
  });
  const late = makeCard({
    id: "late",
    status: "COMPLETED",
    completedAt: "2026-12-03T10:20:00.000Z",
  });
  const unknown = makeCard({ id: "unknown", status: "COMPLETED" });
  const cardById = new Map(
    [early, late, unknown].map((card) => [card.id, card]),
  );

  it("is the later completion time of the two source matches", () => {
    const card = makeCard({
      entrant1SourceMatchId: "early",
      entrant2SourceMatchId: "late",
    });
    expect(computeCallableAt(card, cardById)).toBe(
      Date.parse("2026-12-03T10:20:00.000Z"),
    );
  });

  it("treats a missing source, an unknown card or a missing time as 0", () => {
    expect(computeCallableAt(makeCard({}), cardById)).toBe(0);
    expect(
      computeCallableAt(
        makeCard({
          entrant1SourceMatchId: "nope",
          entrant2SourceMatchId: "unknown",
        }),
        cardById,
      ),
    ).toBe(0);
    expect(
      computeCallableAt(makeCard({ entrant1SourceMatchId: "early" }), cardById),
    ).toBe(Date.parse("2026-12-03T10:00:00.000Z"));
  });
});
