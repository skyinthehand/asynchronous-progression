import { describe, expect, it } from "vitest";
import { computeNextActions } from "../../../../src/domain/rules/nextActions.js";
import { EntrantSchema } from "../../../../src/domain/schemas/entrant.js";
import { MatchCardSchema } from "../../../../src/domain/schemas/matchCard.js";

function card(id: string, overrides: Record<string, unknown> = {}) {
  return MatchCardSchema.parse({
    id,
    poolId: "pool-1",
    identifier: id,
    round: 1,
    bracketSide: "WINNERS",
    tableNumber: null,
    entrant1Id: `${id}-1`,
    entrant2Id: `${id}-2`,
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

const cards = [
  card("A", { status: "IN_PROGRESS", tableNumber: "10" }),
  card("B", { status: "IN_PROGRESS", tableNumber: "2" }),
  card("C", { status: "CALLED", tableNumber: "3" }),
  card("D"),
  card("E", { status: "COMPLETED" }),
];
const suggestD = [{ matchCardId: "D", table: "4" }];

function kinds(actions: ReturnType<typeof computeNextActions>) {
  return actions.map((a) => `${a.kind}:${a.matchCardId}`);
}

describe("computeNextActions", () => {
  it("orders call, start, result; matches of the same kind by table number", () => {
    expect(kinds(computeNextActions(cards, suggestD, []))).toEqual([
      "CALL:D",
      "START:C",
      "RESULT:B",
      "RESULT:A",
    ]);
  });

  it("puts the call last when the only callable match has an away entrant", () => {
    const away = EntrantSchema.parse({
      id: "D-1",
      poolId: "pool-1",
      name: "Alice",
      attendance: "PRESENT",
      attendanceRecordedAt: null,
      poolFinished: false,
      awayPeriods: [
        { startedAt: "2026-12-19T10:00:00.000Z", endedAt: null, reason: null },
      ],
    });
    expect(kinds(computeNextActions(cards, suggestD, [away])).at(-1)).toBe(
      "CALL:D",
    );
  });

  it("leaves out streamed matches and returns nothing when all is done", () => {
    expect(
      computeNextActions(
        [
          card("A", { status: "IN_PROGRESS", isStreamed: true, streamId: "1" }),
          card("E", { status: "COMPLETED" }),
        ],
        [],
        [],
      ),
    ).toEqual([]);
  });
});
