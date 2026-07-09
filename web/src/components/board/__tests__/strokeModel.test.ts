import { describe, it, expect } from "vitest";
import {
  applyEvents,
  hitTestStroke,
  simplifyPoints,
  getPage,
  type BoardState,
  type BoardEvent,
  type Point,
  type Stroke,
} from "../strokeModel";

function makeState(): BoardState {
  return new Map();
}

describe("applyEvents", () => {
  it("adds a stroke", () => {
    const state = makeState();
    const events: BoardEvent[] = [
      { seq: 1, page: 0, type: "stroke", payload: { id: "st-1", gid: "st-1", color: "#000", width: 4, points: [[0, 0], [10, 10]] } },
    ];
    applyEvents(state, events);
    const ps = state.get(0)!;
    expect(ps.strokesByGid.size).toBe(1);
    expect(ps.strokesByGid.get("st-1")!.points).toEqual([[0, 0], [10, 10]]);
  });

  it("appends to existing stroke by gid (chunked segments)", () => {
    const state = makeState();
    const events: BoardEvent[] = [
      { seq: 1, page: 0, type: "stroke", payload: { id: "st-1", gid: "st-1", color: "#000", width: 4, points: [[0, 0], [10, 10]] } },
      { seq: 2, page: 0, type: "stroke", payload: { id: "st-1b", gid: "st-1", color: "#000", width: 4, points: [[10, 10], [20, 20]] } },
    ];
    applyEvents(state, events);
    const stroke = state.get(0)!.strokesByGid.get("st-1")!;
    expect(stroke.points).toEqual([[0, 0], [10, 10], [10, 10], [20, 20]]);
  });

  it("erases a stroke by gid", () => {
    const state = makeState();
    applyEvents(state, [
      { seq: 1, page: 0, type: "stroke", payload: { id: "st-1", gid: "st-1", color: "#000", width: 4, points: [[0, 0], [10, 10]] } },
    ]);
    applyEvents(state, [{ seq: 2, page: 0, type: "erase", payload: { gid: "st-1" } }]);
    expect(state.get(0)!.strokesByGid.size).toBe(0);
  });

  it("clears all strokes and notes on a page", () => {
    const state = makeState();
    applyEvents(state, [
      { seq: 1, page: 0, type: "stroke", payload: { id: "st-1", gid: "st-1", color: "#000", width: 4, points: [[0, 0], [10, 10]] } },
      { seq: 2, page: 0, type: "note_add", payload: { id: "bn-1", x: 100, y: 100, w: 200, text: "Hi", color: "yellow" } },
    ]);
    expect(state.get(0)!.strokesByGid.size).toBe(1);
    expect(state.get(0)!.notesById.size).toBe(1);
    applyEvents(state, [{ seq: 3, page: 0, type: "clear", payload: {} }]);
    expect(state.get(0)!.strokesByGid.size).toBe(0);
    expect(state.get(0)!.notesById.size).toBe(0);
  });

  it("handles note_add, note_update, note_delete", () => {
    const state = makeState();
    applyEvents(state, [
      { seq: 1, page: 0, type: "note_add", payload: { id: "bn-1", x: 100, y: 100, w: 200, text: "Hello", color: "yellow" } },
    ]);
    expect(state.get(0)!.notesById.get("bn-1")!.text).toBe("Hello");

    applyEvents(state, [
      { seq: 2, page: 0, type: "note_update", payload: { id: "bn-1", patch: { text: "World" } } },
    ]);
    expect(state.get(0)!.notesById.get("bn-1")!.text).toBe("World");

    applyEvents(state, [{ seq: 3, page: 0, type: "note_delete", payload: { id: "bn-1" } }]);
    expect(state.get(0)!.notesById.size).toBe(0);
  });

  it("is idempotent — re-applying same stroke overwrites", () => {
    const state = makeState();
    const ev: BoardEvent = { seq: 1, page: 0, type: "stroke", payload: { id: "st-1", gid: "st-1", color: "#000", width: 4, points: [[0, 0], [10, 10]] } };
    applyEvents(state, [ev]);
    applyEvents(state, [ev]);
    expect(state.get(0)!.strokesByGid.size).toBe(1);
  });

  it("separates pages", () => {
    const state = makeState();
    applyEvents(state, [
      { seq: 1, page: 0, type: "stroke", payload: { id: "st-1", gid: "st-1", color: "#000", width: 4, points: [[0, 0], [10, 10]] } },
      { seq: 2, page: 1, type: "stroke", payload: { id: "st-2", gid: "st-2", color: "#f00", width: 2, points: [[5, 5], [15, 15]] } },
    ]);
    expect(state.get(0)!.strokesByGid.size).toBe(1);
    expect(state.get(1)!.strokesByGid.size).toBe(1);
  });
});

describe("hitTestStroke", () => {
  const stroke: Stroke = { id: "s", gid: "s", color: "#000", width: 4, points: [[0, 0], [100, 0]] };

  it("hits a point on the line", () => {
    expect(hitTestStroke(stroke, [50, 0])).toBe(true);
  });

  it("hits a point near the line", () => {
    expect(hitTestStroke(stroke, [50, 5])).toBe(true);
  });

  it("misses a point far from the line", () => {
    expect(hitTestStroke(stroke, [50, 50])).toBe(false);
  });
});

describe("simplifyPoints", () => {
  it("keeps first and last points", () => {
    const pts: Point[] = [[0, 0], [1, 0], [2, 0], [10, 0]];
    const result = simplifyPoints(pts, 2);
    expect(result[0]).toEqual([0, 0]);
    expect(result[result.length - 1]).toEqual([10, 0]);
  });

  it("removes points closer than minDist", () => {
    const pts: Point[] = [[0, 0], [0.5, 0], [1, 0], [10, 0]];
    const result = simplifyPoints(pts, 2);
    expect(result.length).toBeLessThan(pts.length);
  });

  it("returns short arrays unchanged", () => {
    expect(simplifyPoints([[0, 0]])).toEqual([[0, 0]]);
    expect(simplifyPoints([])).toEqual([]);
  });
});

describe("getPage", () => {
  it("creates page state on demand", () => {
    const state = makeState();
    const ps = getPage(state, 5);
    expect(ps.strokesByGid.size).toBe(0);
    expect(state.has(5)).toBe(true);
  });
});