import { describe, expect, it } from "vitest";
import type { MatchCard } from "../../../../src/domain/entities/matchCard.js";
import { mergeMatchCard } from "../../../../src/features/sync/syncRunner.js";

function makeCard(overrides: Partial<MatchCard>): MatchCard {
  return {
    id: "card-1",
    poolId: "pool-1",
    identifier: "WF",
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
    entrant1SourcePlacement: null,
    entrant2SourcePlacement: null,
    entrant1Score: null,
    entrant2Score: null,
    entrant1DQ: false,
    entrant2DQ: false,
    entrant1W: false,
    entrant2W: false,
    statusLocalOnly: false,
    tableLocalOnly: false,
    isStreamed: false,
    streamId: null,
    streamOverride: null,
    correctionOf: null,
    discardedLocalResult: null,
    ...overrides,
  } as MatchCard;
}

const override = { streamId: "A", overriddenAt: "2026-12-01T00:00:00.000Z" };

describe("006-stream-unassign-for-result: mergeMatchCard and streams", () => {
  it("keeps the override while start.gg still has the same stream", () => {
    const merged = mergeMatchCard(
      makeCard({ isStreamed: true, streamId: "A", streamOverride: override }),
      makeCard({ isStreamed: true, streamId: "A" }),
    );
    expect(merged.streamOverride).toEqual(override);
    expect(merged.streamId).toBe("A");
  });

  it("keeps the override but takes the new stream id when start.gg changes the stream", () => {
    const merged = mergeMatchCard(
      makeCard({ isStreamed: true, streamId: "A", streamOverride: override }),
      makeCard({ isStreamed: true, streamId: "B" }),
    );
    expect(merged.streamId).toBe("B");
    expect(merged.streamOverride).toEqual(override);
  });

  it("clears the override once start.gg has no stream", () => {
    const merged = mergeMatchCard(
      makeCard({ isStreamed: true, streamId: "A", streamOverride: override }),
      makeCard({ isStreamed: false, streamId: null }),
    );
    expect(merged.isStreamed).toBe(false);
    expect(merged.streamOverride).toBeNull();
  });

  it("keeps the local stream while a result is unsent (005 Edge Cases)", () => {
    const merged = mergeMatchCard(
      makeCard({
        localOnly: true,
        winnerId: "e1",
        isStreamed: false,
        streamId: null,
      }),
      makeCard({ isStreamed: true, streamId: "A", entrant1Id: null }),
    );
    expect(merged.winnerId).toBe("e1");
    expect(merged.isStreamed).toBe(false);
    expect(merged.streamId).toBeNull();
  });

  it("keeps the override while a result entered after the override is unsent", () => {
    const merged = mergeMatchCard(
      makeCard({
        localOnly: true,
        winnerId: "e1",
        isStreamed: true,
        streamId: "A",
        streamOverride: override,
      }),
      makeCard({ isStreamed: true, streamId: "A" }),
    );
    expect(merged.winnerId).toBe("e1");
    expect(merged.streamOverride).toEqual(override);
  });
});
