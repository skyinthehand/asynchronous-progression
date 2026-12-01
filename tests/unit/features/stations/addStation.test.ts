import type { GraphQLClient } from "graphql-request";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Pool } from "../../../../src/domain/entities/pool.js";
import {
  addStation,
  applyAddedStation,
  resetLastKnownStationsForTest,
  suggestStationNumberForInput,
} from "../../../../src/features/stations/addStation.js";

const stationsResponse = {
  tournament: {
    id: "77",
    stations: {
      nodes: [
        { id: 900, number: 1 },
        { id: 901, number: 2 },
      ],
    },
  },
};

/** 1回目: 一覧、2回目以降: upsertStation の応答(または失敗)を返す。 */
function makeClient(...responses: Array<unknown | Error>): {
  client: GraphQLClient;
  request: ReturnType<typeof vi.fn>;
} {
  const request = vi.fn();
  for (const response of responses) {
    if (response instanceof Error) request.mockRejectedValueOnce(response);
    else request.mockResolvedValueOnce(response);
  }
  return { client: { request } as unknown as GraphQLClient, request };
}

beforeEach(() => {
  resetLastKnownStationsForTest();
});

describe("addStation", () => {
  it("returns invalid without contacting start.gg", async () => {
    const { client, request } = makeClient();
    const result = await addStation({
      client,
      tournamentSlug: "t",
      input: "0",
      poolTableNumbers: [],
    });
    expect(result.kind).toBe("invalid");
    expect(request).not.toHaveBeenCalled();
  });

  it("returns already-in-pool without contacting start.gg", async () => {
    const { client, request } = makeClient();
    const result = await addStation({
      client,
      tournamentSlug: "t",
      input: "2",
      poolTableNumbers: ["2"],
    });
    expect(result.kind).toBe("already-in-pool");
    expect(request).not.toHaveBeenCalled();
  });

  it("returns pending when there is no client", async () => {
    const result = await addStation({
      client: null,
      tournamentSlug: "t",
      input: "5",
      poolTableNumbers: [],
    });
    expect(result).toMatchObject({
      kind: "added",
      tableNumber: "5",
      registration: "pending",
    });
  });

  it("returns pending with the reason when fetching the list fails", async () => {
    const { client } = makeClient(new Error("Network request failed"));
    const result = await addStation({
      client,
      tournamentSlug: "t",
      input: "5",
      poolTableNumbers: [],
    });
    expect(result).toEqual({
      kind: "added",
      tableNumber: "5",
      registration: "pending",
      reason: "Network request failed",
    });
  });

  it("returns pending when the list is truncated", async () => {
    const nodes = Array.from({ length: 100 }, (_, index) => ({
      id: 1000 + index,
      number: index + 1,
    }));
    const { client, request } = makeClient({
      tournament: { id: "77", stations: { nodes } },
    });
    const result = await addStation({
      client,
      tournamentSlug: "t",
      input: "500",
      poolTableNumbers: [],
    });
    expect(result).toMatchObject({ kind: "added", registration: "pending" });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("returns existing without creating when start.gg already has the number", async () => {
    const { client, request } = makeClient(stationsResponse);
    const result = await addStation({
      client,
      tournamentSlug: "t",
      input: "2",
      poolTableNumbers: ["1"],
    });
    expect(result).toEqual({
      kind: "added",
      tableNumber: "2",
      registration: "existing",
    });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("creates the station when start.gg does not have the number", async () => {
    const { client, request } = makeClient(stationsResponse, {
      upsertStation: { id: 950, number: 3 },
    });
    const result = await addStation({
      client,
      tournamentSlug: "t",
      input: "3",
      poolTableNumbers: [],
    });
    expect(result).toEqual({
      kind: "added",
      tableNumber: "3",
      registration: "created",
    });
    expect(request).toHaveBeenLastCalledWith(expect.any(String), {
      tournamentId: "77",
      number: 3,
    });
  });

  it("returns pending with the reason when creating fails", async () => {
    const { client } = makeClient(stationsResponse, new Error("Unauthorized"));
    const result = await addStation({
      client,
      tournamentSlug: "t",
      input: "3",
      poolTableNumbers: [],
    });
    expect(result).toEqual({
      kind: "added",
      tableNumber: "3",
      registration: "pending",
      reason: "Unauthorized",
    });
  });
});

describe("suggestStationNumberForInput", () => {
  it("uses the latest start.gg list", async () => {
    const { client } = makeClient(stationsResponse);
    expect(
      await suggestStationNumberForInput({
        client,
        tournamentSlug: "t",
        poolTableNumbers: [],
      }),
    ).toBe("3");
  });

  it("falls back to the last known list when offline", async () => {
    const { client } = makeClient(
      stationsResponse,
      new Error("Network request failed"),
    );
    await suggestStationNumberForInput({
      client,
      tournamentSlug: "t",
      poolTableNumbers: [],
    });
    expect(
      await suggestStationNumberForInput({
        client,
        tournamentSlug: "t",
        poolTableNumbers: [],
      }),
    ).toBe("3");
  });

  it("falls back to the pool's tables when nothing is known", async () => {
    expect(
      await suggestStationNumberForInput({
        client: null,
        tournamentSlug: null,
        poolTableNumbers: ["4", "7"],
      }),
    ).toBe("8");
  });
});

describe("applyAddedStation", () => {
  const pool = {
    tableNumbers: ["1"],
    pendingStationNumbers: [],
  } as unknown as Pool;

  it("appends the table number", () => {
    expect(
      applyAddedStation(pool, {
        kind: "added",
        tableNumber: "2",
        registration: "created",
      }),
    ).toMatchObject({ tableNumbers: ["1", "2"], pendingStationNumbers: [] });
  });

  it("also records pending registrations", () => {
    expect(
      applyAddedStation(pool, {
        kind: "added",
        tableNumber: "2",
        registration: "pending",
      }),
    ).toMatchObject({ tableNumbers: ["1", "2"], pendingStationNumbers: ["2"] });
  });

  it("returns the pool unchanged for non-added results", () => {
    expect(applyAddedStation(pool, { kind: "invalid", message: "x" })).toBe(
      pool,
    );
  });
});
