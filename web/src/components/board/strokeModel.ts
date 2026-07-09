export type Point = [number, number];

export type Stroke = {
  id: string;
  gid: string;
  color: string;
  width: number;
  points: Point[];
};

export type BoardNote = {
  id: string;
  x: number;
  y: number;
  w: number;
  text: string;
  color: string;
};

export type BoardEvent = {
  seq: number;
  page: number;
  type: string;
  payload: Record<string, unknown>;
};

export type PageState = {
  strokesByGid: Map<string, Stroke>;
  notesById: Map<string, BoardNote>;
};

export type BoardState = Map<number, PageState>;

export const COLORS = ["#1a1a1a", "#ef4444", "#3b82f6", "#10b981", "#f59e0b", "#8b5cf6", "#ec4899"];
export const WIDTHS = [2, 4, 6, 10, 16];

export const CANVAS_W = 1280;
export const BOARD_H = 800;

export function emptyPageState(): PageState {
  return { strokesByGid: new Map(), notesById: new Map() };
}

export function getPage(state: BoardState, page: number): PageState {
  let ps = state.get(page);
  if (!ps) {
    ps = emptyPageState();
    state.set(page, ps);
  }
  return ps;
}

export function drawStroke(ctx: CanvasRenderingContext2D, stroke: Stroke) {
  if (stroke.points.length < 2) return;
  ctx.strokeStyle = stroke.color;
  ctx.lineWidth = stroke.width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(stroke.points[0][0], stroke.points[0][1]);
  for (let i = 1; i < stroke.points.length; i++) {
    ctx.lineTo(stroke.points[i][0], stroke.points[i][1]);
  }
  ctx.stroke();
}

export function hitTestStroke(stroke: Stroke, p: Point, threshold?: number): boolean {
  const t = threshold ?? stroke.width / 2 + 8;
  const pts = stroke.points;
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0], ay = pts[i][1];
    const bx = pts[i + 1][0], by = pts[i + 1][1];
    const dx = bx - ax, dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    let tParam = lenSq === 0 ? 0 : ((p[0] - ax) * dx + (p[1] - ay) * dy) / lenSq;
    tParam = Math.max(0, Math.min(1, tParam));
    const cx = ax + tParam * dx, cy = ay + tParam * dy;
    const distSq = (p[0] - cx) * (p[0] - cx) + (p[1] - cy) * (p[1] - cy);
    if (distSq <= t * t) return true;
  }
  return false;
}

export function simplifyPoints(points: Point[], minDist = 2): Point[] {
  if (points.length <= 2) return points;
  const result: Point[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const prev = result[result.length - 1];
    const dx = points[i][0] - prev[0];
    const dy = points[i][1] - prev[1];
    if (dx * dx + dy * dy >= minDist * minDist) {
      result.push(points[i]);
    }
  }
  return result;
}

export function applyEvents(state: BoardState, events: BoardEvent[]): BoardState {
  for (const ev of events) {
    const ps = getPage(state, ev.page);
    switch (ev.type) {
      case "stroke": {
        const p = ev.payload as unknown as Stroke;
        const existing = ps.strokesByGid.get(p.gid);
        if (existing) {
          existing.points = [...existing.points, ...p.points];
        } else {
          ps.strokesByGid.set(p.gid, { ...p, points: [...p.points] });
        }
        break;
      }
      case "erase": {
        const gid = ev.payload.gid as string;
        ps.strokesByGid.delete(gid);
        break;
      }
      case "clear": {
        ps.strokesByGid.clear();
        ps.notesById.clear();
        break;
      }
      case "note_add": {
        const n = ev.payload as unknown as BoardNote;
        ps.notesById.set(n.id, { ...n });
        break;
      }
      case "note_update": {
        const p = ev.payload as { id: string; patch: Partial<BoardNote> };
        const note = ps.notesById.get(p.id);
        if (note) Object.assign(note, p.patch);
        break;
      }
      case "note_delete": {
        ps.notesById.delete(ev.payload.id as string);
        break;
      }
    }
  }
  return state;
}