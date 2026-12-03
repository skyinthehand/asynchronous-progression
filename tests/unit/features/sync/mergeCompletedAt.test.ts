import { describe, expect, it } from "vitest";
import { MatchCardSchema } from "../../../../src/domain/schemas/matchCard.js";
import { mergeMatchCard } from "../../../../src/features/sync/syncRunner.js";

function makeCard(overrides: Record<string, unknown>) {
  return MatchCardSchema.parse({
    id: "card-1",
    poolId: "pool-1",
    identifier: "WF",
    round: 1,
    bracketSide: "WINNERS",
    tableNumber: null,
    entrant1Id: "e1",
    entrant2Id: "e2",
    winnerId: "e1",
    score: "2-0",
    status: "COMPLETED",
    isLocked: false,
    editHistory: [],
    localOnly: false,
    entrant1SourceMatchId: null,
    entrant2SourceMatchId: null,
    ...overrides,
  });
}

const LOCAL = "2026-12-03T10:00:00.000Z";
const REMOTE = "2026-12-03T10:05:00.000Z";

describe("009-call-order-fairness: mergeMatchCard and completedAt", () => {
  it("prefers the local completion time", () => {
    expect(
      mergeMatchCard(
        makeCard({ completedAt: LOCAL }),
        makeCard({ completedAt: REMOTE }),
      ).completedAt,
    ).toBe(LOCAL);
  });

  it("uses start.gg's completion time when there is no local one", () => {
    expect(
      mergeMatchCard(
        makeCard({ completedAt: null }),
        makeCard({ completedAt: REMOTE }),
      ).completedAt,
    ).toBe(REMOTE);
    expect(
      mergeMatchCard(undefined, makeCard({ completedAt: REMOTE })).completedAt,
    ).toBe(REMOTE);
  });

  it("clears it when the match is no longer completed", () => {
    expect(
      mergeMatchCard(
        makeCard({ completedAt: LOCAL }),
        makeCard({
          status: "NOT_STARTED",
          winnerId: null,
          score: null,
          completedAt: null,
        }),
      ).completedAt,
    ).toBeNull();
  });

  it("keeps the local time while an unsent result is kept locally", () => {
    const merged = mergeMatchCard(
      makeCard({ localOnly: true, completedAt: LOCAL }),
      makeCard({
        status: "NOT_STARTED",
        winnerId: null,
        score: null,
        completedAt: null,
      }),
    );
    expect(merged.status).toBe("COMPLETED");
    expect(merged.completedAt).toBe(LOCAL);
  });
});
