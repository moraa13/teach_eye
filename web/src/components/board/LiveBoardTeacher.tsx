import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { boardApi } from "../../api";
import BoardCanvas from "./BoardCanvas";
import {
  COLORS, WIDTHS,
  type BoardState, type Point, type Stroke,
  getPage, applyEvents, simplifyPoints, hitTestStroke,
} from "./strokeModel";

type Props = {
  runId: number;
  boardActive: boolean;
  boardPage: number;
  boardPages: number;
  onStateChange: () => void;
};

type Tool = "pen" | "eraser" | "note";

const NOTE_COLORS = ["yellow", "pink", "blue", "green"] as const;
const NOTE_W = 220;
const LIVE_FLUSH_MS = 500;

export default function LiveBoardTeacher({ runId, boardActive, boardPage, boardPages, onStateChange }: Props) {
  const [boardState] = useState<BoardState>(() => new Map());
  const [, forceRerender] = useState(0);
  const bumpRender = useCallback(() => forceRerender((n) => n + 1), []);

  const [tool, setTool] = useState<Tool>("pen");
  const [color, setColor] = useState(COLORS[0]);
  const [width, setWidth] = useState(WIDTHS[1]);
  const [noteColor, setNoteColor] = useState<(typeof NOTE_COLORS)[number]>("yellow");

  const [drawing, setDrawing] = useState(false);
  const [currentPoints, setCurrentPoints] = useState<Point[]>([]);
  const [activeGid, setActiveGid] = useState<string | null>(null);
  const flushTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const flushedCountRef = useRef(0);

  const undoStackRef = useRef<string[]>([]);
  const [clearing, setClearing] = useState(false);
  const [pendingNote, setPendingNote] = useState<{ x: number; y: number; text: string } | null>(null);

  const lastSeqRef = useRef(0);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchBoard = useCallback(async () => {
    try {
      const res = await boardApi.get(runId, lastSeqRef.current);
      if (res.events.length > 0) {
        applyEvents(boardState, res.events);
        lastSeqRef.current = res.last_seq;
        bumpRender();
      }
    } catch { /* ignore */ }
  }, [runId, boardState, bumpRender]);

  useEffect(() => {
    fetchBoard();
    pollRef.current = setInterval(fetchBoard, 2000);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [fetchBoard]);

  const sendEvents = useCallback(
    async (events: { event_type: string; page_index: number; payload: Record<string, unknown> }[]) => {
      try {
        const res = await boardApi.postEvents(runId, events);
        lastSeqRef.current = Math.max(lastSeqRef.current, res.last_seq);
      } catch { /* ignore */ }
    },
    [runId],
  );

  // ── Live ink: flush stroke segments every ~500ms while drawing ───────────────
  // We post deltas (the points added since the last flush), all sharing the same `gid` —
  // the server-side reducer concatenates them. Students see the line grow in near-real-time
  // instead of jumping in at pointer-up.
  const flushSegment = useCallback(() => {
    if (!drawing || !activeGid) return;
    const totalNow = currentPoints.length;
    if (totalNow - flushedCountRef.current < 2) return; // need at least one new segment
    const delta = currentPoints.slice(Math.max(0, flushedCountRef.current - 1));
    flushedCountRef.current = totalNow;
    void sendEvents([{
      event_type: "stroke",
      page_index: boardPage,
      payload: {
        id: activeGid,
        gid: activeGid,
        color,
        width,
        points: delta,
      },
    }]);
  }, [drawing, activeGid, currentPoints, boardPage, color, width, sendEvents]);

  useEffect(() => {
    if (!drawing) {
      if (flushTimerRef.current) { clearInterval(flushTimerRef.current); flushTimerRef.current = null; }
      return;
    }
    flushTimerRef.current = setInterval(flushSegment, LIVE_FLUSH_MS);
    return () => { if (flushTimerRef.current) clearInterval(flushTimerRef.current); flushTimerRef.current = null; };
  }, [drawing, flushSegment]);

  function handlePointerDown(x: number, y: number) {
    if (tool === "eraser") {
      const ps = getPage(boardState, boardPage);
      for (const stroke of ps.strokesByGid.values()) {
        if (hitTestStroke(stroke, [x, y])) {
          ps.strokesByGid.delete(stroke.gid);
          bumpRender();
          void sendEvents([{ event_type: "erase", page_index: boardPage, payload: { gid: stroke.gid } }]);
          break;
        }
      }
      return;
    }
    if (tool === "note") {
      setPendingNote({ x, y, text: "" });
      return;
    }
    // pen
    const gid = `st-${Date.now()}-${Math.floor(Math.random() * 1e6).toString(36)}`;
    setActiveGid(gid);
    setDrawing(true);
    flushedCountRef.current = 0;
    setCurrentPoints([[x, y]]);
  }

  function handlePointerMove(x: number, y: number) {
    if (!drawing) return;
    setCurrentPoints((prev) => [...prev, [x, y]]);
  }

  function handlePointerUp() {
    if (!drawing || !activeGid) {
      setDrawing(false);
      setCurrentPoints([]);
      setActiveGid(null);
      return;
    }
    if (currentPoints.length < 2) {
      setDrawing(false);
      setCurrentPoints([]);
      setActiveGid(null);
      flushedCountRef.current = 0;
      return;
    }
    const simplified = simplifyPoints(currentPoints);

    // Optimistic local render: full stroke under the live gid (replaces any partial flushed copy).
    const ps = getPage(boardState, boardPage);
    const stroke: Stroke = { id: activeGid, gid: activeGid, color, width, points: simplified };
    ps.strokesByGid.set(activeGid, { ...stroke, points: [...simplified] });

    // Final tail segment: points added since the last flush.
    const tail = simplified.slice(Math.max(0, flushedCountRef.current - 1));
    if (tail.length >= 2) {
      void sendEvents([{
        event_type: "stroke",
        page_index: boardPage,
        payload: { id: activeGid, gid: activeGid, color, width, points: tail },
      }]);
    } else if (flushedCountRef.current === 0) {
      // Never flushed → send the whole stroke once.
      void sendEvents([{
        event_type: "stroke",
        page_index: boardPage,
        payload: { id: activeGid, gid: activeGid, color, width, points: simplified },
      }]);
    }

    undoStackRef.current.push(activeGid);
    bumpRender();

    setDrawing(false);
    setCurrentPoints([]);
    setActiveGid(null);
    flushedCountRef.current = 0;
  }

  async function handleUndo() {
    const gid = undoStackRef.current.pop();
    if (!gid) return;
    const ps = getPage(boardState, boardPage);
    ps.strokesByGid.delete(gid);
    bumpRender();
    await sendEvents([{ event_type: "erase", page_index: boardPage, payload: { gid } }]);
  }

  async function handleClear() {
    if (!clearing) { setClearing(true); return; }
    setClearing(false);
    const ps = getPage(boardState, boardPage);
    ps.strokesByGid.clear();
    ps.notesById.clear();
    undoStackRef.current = [];
    bumpRender();
    await sendEvents([{ event_type: "clear", page_index: boardPage, payload: {} }]);
  }

  async function commitPendingNote() {
    if (!pendingNote) return;
    const text = pendingNote.text.trim();
    if (!text) { setPendingNote(null); return; }
    const id = `bn-${Date.now()}-${Math.floor(Math.random() * 1e6).toString(36)}`;
    const note = { id, x: pendingNote.x, y: pendingNote.y, w: NOTE_W, text, color: noteColor };
    const ps = getPage(boardState, boardPage);
    ps.notesById.set(id, note);
    setPendingNote(null);
    bumpRender();
    await sendEvents([{
      event_type: "note_add",
      page_index: boardPage,
      payload: note as unknown as Record<string, unknown>,
    }]);
  }

  async function toggleBoard() {
    await boardApi.setState(runId, { active: !boardActive });
    onStateChange();
  }

  async function goToPage(idx: number) {
    await boardApi.setState(runId, { page: idx });
    onStateChange();
  }

  async function addPage() {
    await boardApi.setState(runId, { add_page: true });
    onStateChange();
  }

  const liveStroke = useMemo(
    () => (drawing && currentPoints.length >= 2 ? { color, width, points: currentPoints } : null),
    [drawing, currentPoints, color, width],
  );

  const canUndo = undoStackRef.current.length > 0;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 flex-wrap">
        <button
          onClick={toggleBoard}
          className={`text-sm font-semibold px-4 py-2 rounded-xl transition-colors ${
            boardActive
              ? "bg-emerald-500 text-white hover:bg-emerald-600"
              : "border border-surface-200 text-surface-700 hover:border-emerald-400 hover:bg-emerald-50"
          }`}
        >
          {boardActive ? "Показано ученикам" : "Показать ученикам"}
        </button>

        <div className="flex items-center gap-1 ml-3">
          <ToolButton active={tool === "pen"} onClick={() => setTool("pen")} title="Карандаш">✏️</ToolButton>
          <ToolButton active={tool === "eraser"} onClick={() => setTool("eraser")} title="Ластик">🧹</ToolButton>
          <ToolButton active={tool === "note"} onClick={() => setTool("note")} title="Заметка">📝</ToolButton>
        </div>

        {tool === "pen" && (
          <>
            <div className="flex items-center gap-1 ml-auto">
              {COLORS.map((c) => (
                <button
                  key={c}
                  onClick={() => setColor(c)}
                  className={`w-7 h-7 rounded-full border-2 transition-all ${
                    color === c ? "border-surface-900 scale-125" : "border-surface-300 hover:scale-110"
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
            <div className="flex items-center gap-1">
              {WIDTHS.map((w) => (
                <button
                  key={w}
                  onClick={() => setWidth(w)}
                  className={`w-8 h-7 rounded-lg flex items-center justify-center transition-all ${
                    width === w ? "bg-brand-500 text-white" : "text-surface-400 hover:bg-surface-100"
                  }`}
                >
                  <div className="rounded-full bg-current" style={{ width: Math.min(w, 14), height: Math.min(w, 14) }} />
                </button>
              ))}
            </div>
          </>
        )}

        {tool === "note" && (
          <div className="flex items-center gap-1 ml-auto">
            {NOTE_COLORS.map((c) => (
              <button
                key={c}
                onClick={() => setNoteColor(c)}
                className={`w-7 h-7 rounded-lg border-2 transition-all ${
                  noteColor === c ? "border-surface-900 scale-110" : "border-surface-300 hover:scale-105"
                }`}
                style={{
                  backgroundColor:
                    c === "yellow" ? "#fef9c3" : c === "pink" ? "#fce7f3" : c === "blue" ? "#dbeafe" : "#f0fdf4",
                }}
              />
            ))}
          </div>
        )}

        <button
          onClick={handleUndo}
          disabled={!canUndo}
          className="text-sm px-3 py-2 rounded-xl border border-surface-200 text-surface-700 hover:border-brand-400 hover:text-brand-600 disabled:opacity-30 disabled:hover:border-surface-200 disabled:hover:text-surface-700 transition-colors"
          title="Отменить последний штрих"
        >
          ↩ Отменить
        </button>

        <button
          onClick={handleClear}
          className={`text-sm px-3 py-2 rounded-xl border transition-colors ${
            clearing
              ? "border-rose-400 bg-rose-50 text-rose-600"
              : "border-surface-200 text-surface-700 hover:border-rose-400 hover:text-rose-600"
          }`}
        >
          {clearing ? "Точно очистить?" : "Очистить"}
        </button>
      </div>

      <div className="rounded-2xl border border-surface-200 bg-white overflow-hidden shadow-card relative">
        <BoardCanvas
          state={boardState}
          page={boardPage}
          mode="draw"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          currentStroke={liveStroke}
        />
        {pendingNote && (
          <div
            className="absolute z-10 rounded-lg shadow-lg border border-black/10 p-2"
            style={{
              left: pendingNote.x,
              top: pendingNote.y,
              width: NOTE_W,
              backgroundColor:
                noteColor === "yellow" ? "#fef9c3" : noteColor === "pink" ? "#fce7f3" :
                noteColor === "blue" ? "#dbeafe" : "#f0fdf4",
            }}
          >
            <textarea
              autoFocus
              value={pendingNote.text}
              onChange={(e) => setPendingNote({ ...pendingNote, text: e.target.value })}
              onBlur={commitPendingNote}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void commitPendingNote(); }
                if (e.key === "Escape") setPendingNote(null);
              }}
              placeholder="Заметка…"
              className="w-full bg-transparent resize-none outline-none text-sm"
              rows={3}
            />
          </div>
        )}
      </div>

      <div className="flex items-center gap-2">
        {Array.from({ length: boardPages }, (_, i) => (
          <button
            key={i}
            onClick={() => goToPage(i)}
            className={`w-8 h-8 rounded-lg text-xs font-bold transition-colors ${
              i === boardPage ? "bg-brand-500 text-white" : "bg-surface-100 text-surface-600 hover:bg-surface-200"
            }`}
          >
            {i + 1}
          </button>
        ))}
        <button
          onClick={addPage}
          className="w-8 h-8 rounded-lg text-xs font-bold bg-surface-100 text-surface-600 hover:bg-brand-500/25 hover:text-brand-600 transition-colors"
        >
          +
        </button>
      </div>
    </div>
  );
}

function ToolButton({
  active, onClick, title, children,
}: {
  active: boolean;
  onClick: () => void;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={`w-9 h-9 rounded-xl text-base transition-colors ${
        active ? "bg-brand-500 text-white shadow" : "bg-surface-100 text-surface-700 hover:bg-surface-200"
      }`}
    >
      {children}
    </button>
  );
}
