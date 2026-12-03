import { describe, expect, it } from "vitest";
import {
  parseStationNumber,
  planStationAddition,
  suggestNextStationNumber,
} from "../../../../src/domain/rules/stationAddition.js";

const stations = [
  { stationId: "900", number: "1" },
  { stationId: "901", number: "3" },
];

describe("parseStationNumber", () => {
  it.each(["", " ", "0", "-1", "1.5", "abc", "1a"])("rejects %j", (input) => {
    expect(parseStationNumber(input)).toBeNull();
  });

  it("accepts positive integers, ignoring surrounding spaces and leading zeros", () => {
    expect(parseStationNumber("7")).toBe(7);
    expect(parseStationNumber(" 12 ")).toBe(12);
    expect(parseStationNumber("03")).toBe(3);
  });
});

describe("suggestNextStationNumber", () => {
  it("returns max + 1", () => {
    expect(suggestNextStationNumber(["1", "5", "3"])).toBe("6");
  });

  it("returns 1 when there are no numbers", () => {
    expect(suggestNextStationNumber([])).toBe("1");
  });

  it("ignores numbers that cannot be read as integers", () => {
    expect(suggestNextStationNumber(["A", "2"])).toBe("3");
  });
});

describe("planStationAddition", () => {
  it("returns invalid for non-positive-integer input", () => {
    for (const input of ["", "0", "-1", "1.5", "abc"]) {
      expect(
        planStationAddition({ input, stations, poolTableNumbers: [] }).kind,
      ).toBe("invalid");
    }
  });

  it("returns already-in-pool when the pool has the number (normalized)", () => {
    const plan = planStationAddition({
      input: "03",
      stations,
      poolTableNumbers: ["3"],
    });
    expect(plan.kind).toBe("already-in-pool");
  });

  it("checks invalid before already-in-pool", () => {
    const plan = planStationAddition({
      input: "x",
      stations,
      poolTableNumbers: ["x"],
    });
    expect(plan.kind).toBe("invalid");
  });

  it("returns use-existing with start.gg's number string when registered", () => {
    expect(
      planStationAddition({ input: "03", stations, poolTableNumbers: ["1"] }),
    ).toEqual({ kind: "use-existing", tableNumber: "3", stationId: "901" });
  });

  it("returns create with the normalized number when not registered", () => {
    expect(
      planStationAddition({ input: "04", stations, poolTableNumbers: [] }),
    ).toEqual({ kind: "create", tableNumber: "4", number: 4 });
  });

  it("returns unknown when the station list is unavailable", () => {
    expect(
      planStationAddition({ input: "4", stations: null, poolTableNumbers: [] }),
    ).toEqual({ kind: "unknown", tableNumber: "4", number: 4 });
  });

  it("still detects invalid / already-in-pool without the station list", () => {
    expect(
      planStationAddition({ input: "0", stations: null, poolTableNumbers: [] })
        .kind,
    ).toBe("invalid");
    expect(
      planStationAddition({
        input: "2",
        stations: null,
        poolTableNumbers: ["2"],
      }).kind,
    ).toBe("already-in-pool");
  });
});
