import { useRef, useEffect, useState } from "react";
import { CANVAS_W, BOARD_H, drawStroke, type BoardState, type BoardNote, type PageState } from "./strokeModel";

type Props = {
  state: BoardState;
  page: number;
  mode: "draw" | "view";
  onPointerDown?: (x: number, y: number) => void;
  onPointerMove?: (x: number, y: number) => void;
  onPointerUp?: () => void;
  currentStroke?: { color: string; width: number; points: [number, number][] } | null;
};

export default function BoardCanvas({ state, page, mode, onPointerDown, onPointerMove, onPointerUp, currentStroke }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setScale(Math.min(1, el.clientWidth / CANVAS_W));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, CANVAS_W, BOARD_H);
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, CANVAS_W, BOARD_H);

    const ps: PageState | undefined = state.get(page);
    if (ps) {
      for (const stroke of ps.strokesByGid.values()) {
        drawStroke(ctx, stroke);
      }
    }

    if (currentStroke && currentStroke.points.length >= 2) {
      drawStroke(ctx, { id: "_live", gid: "_live", color: currentStroke.color, width: currentStroke.width, points: currentStroke.points });
    }
  }, [state, page, currentStroke]);

  function toCanvasCoords(e: React.PointerEvent): [number, number] {
    const canvas = canvasRef.current;
    if (!canvas) return [0, 0];
    const rect = canvas.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / rect.width) * CANVAS_W);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * BOARD_H);
    return [x, y];
  }

  const ps: PageState | undefined = state.get(page);
  const notes: BoardNote[] = ps ? Array.from(ps.notesById.values()) : [];

  return (
    <div ref={containerRef} className="w-full overflow-hidden">
      <div
        style={{
          width: CANVAS_W,
          height: BOARD_H,
          transform: `scale(${scale})`,
          transformOrigin: "top left",
          position: "relative",
        }}
      >
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={BOARD_H}
          className={`absolute inset-0 ${mode === "draw" ? "cursor-crosshair" : "cursor-default"}`}
          style={{ touchAction: "none" }}
          onPointerDown={(e) => {
            if (mode !== "draw" || !onPointerDown) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            const [x, y] = toCanvasCoords(e);
            onPointerDown(x, y);
          }}
          onPointerMove={(e) => {
            if (mode !== "draw" || !onPointerMove) return;
            const [x, y] = toCanvasCoords(e);
            onPointerMove(x, y);
          }}
          onPointerUp={() => {
            if (mode !== "draw" || !onPointerUp) return;
            onPointerUp();
          }}
        />
        {notes.map((n) => (
          <div
            key={n.id}
            className="absolute rounded-lg shadow-md p-2 text-sm border border-black/10"
            style={{
              left: n.x,
              top: n.y,
              width: n.w,
              backgroundColor: n.color === "yellow" ? "#fef9c3" : n.color === "pink" ? "#fce7f3" : n.color === "blue" ? "#dbeafe" : "#f0fdf4",
            }}
          >
            {n.text}
          </div>
        ))}
      </div>
    </div>
  );
}