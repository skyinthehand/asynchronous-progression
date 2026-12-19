import { describe, expect, it } from "vitest";
import { poolStage } from "../../../../src/domain/rules/poolStage.js";
import { EntrantSchema } from "../../../../src/domain/schemas/entrant.js";
import { MatchCardSchema } from "../../../../src/domain/schemas/matchCard.js";
import { PoolSchema } from "../../../../src/domain/schemas/pool.js";

function pool(overrides: Record<string, unknown> = {}) {
  return PoolSchema.parse({
    id: "pool-1",
    displayIdentifier: "1",
    tournamentSlug: "t",
    eventId: "e",
    phaseId: "p",
    className: null,
    bracketType: "DOUBLE_ELIMINATION",
    staffName: null,
    lastSyncedAt: null,
    ...overrides,
  });
}

function entrant(attendance: "UNKNOWN" | "PRESENT" | "ABSENT") {
  return EntrantSchema.parse({
    id: `e-${attendance}-${Math.random()}`,
    poolId: "pool-1",
    name: "Alice",
    attendance,
    attendanceRecordedAt: null,
    poolFinished: false,
    nextMatch: null,
    awayPeriods: [],
  });
}

function card(status: "NOT_STARTED" | "CALLED" | "IN_PROGRESS" | "COMPLETED") {
  return MatchCardSchema.parse({
    id: `c-${status}`,
    poolId: "pool-1",
    identifier: "A",
    round: 1,
    bracketSide: "WINNERS",
    tableNumber: null,
    entrant1Id: "e1",
    entrant2Id: "e2",
    winnerId: status === "COMPLETED" ? "e1" : null,
    score: null,
    status,
    isLocked: false,
    editHistory: [],
    localOnly: false,
    entrant1SourceMatchId: null,
    entrant2SourceMatchId: null,
  });
}

describe("poolStage", () => {
  it("is ROLL_CALL while someone's attendance is unknown", () => {
    expect(
      poolStage(
        pool(),
        [entrant("PRESENT"), entrant("UNKNOWN")],
        [card("NOT_STARTED")],
      ),
    ).toBe("ROLL_CALL");
  });

  it("is BRIEFING once everyone is checked but the notice is not explained", () => {
    expect(
      poolStage(
        pool(),
        [entrant("PRESENT"), entrant("ABSENT")],
        [card("NOT_STARTED")],
      ),
    ).toBe("BRIEFING");
  });

  it("is PROGRESS once the notice is explained", () => {
    expect(
      poolStage(
        pool({ noticeExplainedAt: "2026-12-10T10:00:00.000Z" }),
        [entrant("PRESENT")],
        [card("NOT_STARTED")],
      ),
    ).toBe("PROGRESS");
  });

  it.each(["CALLED", "IN_PROGRESS", "COMPLETED"] as const)(
    "is PROGRESS whenever a match is %s",
    (status) => {
      expect(poolStage(pool(), [entrant("UNKNOWN")], [card(status)])).toBe(
        "PROGRESS",
      );
    },
  );

  it("is PROGRESS when progress was started by skipping", () => {
    expect(
      poolStage(
        pool({ progressStartedAt: "2026-12-10T10:00:00.000Z" }),
        [entrant("UNKNOWN")],
        [card("NOT_STARTED")],
      ),
    ).toBe("PROGRESS");
  });
});
