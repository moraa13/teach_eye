import { useRef, useState, useEffect, useCallback } from "react";
import { motion } from "framer-motion";

type Point = { x: number; y: number };
type Stroke = {
  points: Point[];
  color: string;
  width: number;
  tool: "pen" | "eraser";
};

const COLORS = ["#1a1a1a", "#ef4444", "#3b82f6", "#10b981", "#f59e0b", "#8b5cf6", "#ec4899"];
const WIDTHS = [2, 4, 6, 10, 16];

export default function Whiteboard({ onClose }: { onClose: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [color, setColor] = useState("#1a1a1a");
  const [width, setWidth] = useState(4);
  const [tool, setTool] = useState<"pen" | "eraser">("pen");
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [currentStroke, setCurrentStroke] = useState<Stroke | null>(null);
  const [position, setPosition] = useState({ x: 80, y: 60 });
  const [isDraggingWindow, setIsDraggingWindow] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const canvasWidth = 700;
  const canvasHeight = 450;

  const getPoint = useCallback((e: React.MouseEvent | React.TouchEvent): Point => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const clientX = "touches" in e ? e.touches[0].clientX : e.clientX;
    const clientY = "touches" in e ? e.touches[0].clientY : e.clientY;
    return {
      x: ((clientX - rect.left) / rect.width) * canvas.width,
      y: ((clientY - rect.top) / rect.height) * canvas.height,
    };
  }, []);

  const startDrawing = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDrawing(true);
    const point = getPoint(e);
    setCurrentStroke({
      points: [point],
      color: tool === "eraser" ? "#FFFFFF" : color,
      width: tool === "eraser" ? width * 4 : width,
      tool,
    });
  }, [getPoint, color, width, tool]);

  const draw = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    if (!isDrawing || !currentStroke) return;
    e.preventDefault();
    const point = getPoint(e);
    setCurrentStroke((prev) => prev ? { ...prev, points: [...prev.points, point] } : null);
  }, [isDrawing, currentStroke, getPoint]);

  const stopDrawing = useCallback(() => {
    if (currentStroke) {
      setStrokes((prev) => [...prev, currentStroke]);
    }
    setIsDrawing(false);
    setCurrentStroke(null);
  }, [currentStroke]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const drawStroke = (stroke: Stroke) => {
      if (stroke.points.length < 2) return;
      ctx.strokeStyle = stroke.color;
      ctx.lineWidth = stroke.width;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
      for (let i = 1; i < stroke.points.length; i++) {
        ctx.lineTo(stroke.points[i].x, stroke.points[i].y);
      }
      ctx.stroke();
    };

    strokes.forEach(drawStroke);
    if (currentStroke) drawStroke(currentStroke);
  }, [strokes, currentStroke]);

  const handleWindowMouseDown = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest("[data-no-drag]")) return;
    setIsDraggingWindow(true);
    setDragOffset({
      x: e.clientX - position.x,
      y: e.clientY - position.y,
    });
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (isDraggingWindow) {
        setPosition({
          x: Math.max(0, e.clientX - dragOffset.x),
          y: Math.max(0, e.clientY - dragOffset.y),
        });
      }
    };
    const handleMouseUp = () => setIsDraggingWindow(false);

    if (isDraggingWindow) {
      window.addEventListener("mousemove", handleMouseMove);
      window.addEventListener("mouseup", handleMouseUp);
    }
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [isDraggingWindow, dragOffset]);

  const clearCanvas = () => setStrokes([]);
  const undo = () => setStrokes((prev) => prev.slice(0, -1));

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ duration: 0.2 }}
      className="fixed z-50 rounded-2xl shadow-2xl overflow-hidden"
      style={{
        left: position.x,
        top: position.y,
        width: canvasWidth + 64,
        height: canvasHeight + 100,
      }}
      onMouseDown={handleWindowMouseDown}
    >
      {/* Toolbar — left side */}
      <div
        data-no-drag="true"
        className="absolute left-0 top-0 bottom-0 w-14 bg-surface-900 flex flex-col items-center py-3 gap-2 z-10 rounded-l-2xl"
      >
        {/* Pen */}
        <button
          onClick={() => setTool("pen")}
          className={`w-10 h-10 rounded-xl flex items-center justify-center text-lg transition-all ${
            tool === "pen" ? "bg-brand-500 text-white shadow-lg" : "text-surface-400 hover:bg-surface-800"
          }`}
          title="Карандаш"
        >
          ✏️
        </button>

        {/* Eraser */}
        <button
          onClick={() => setTool("eraser")}
          className={`w-10 h-10 rounded-xl flex items-center justify-center text-lg transition-all ${
            tool === "eraser" ? "bg-brand-500 text-white shadow-lg" : "text-surface-400 hover:bg-surface-800"
          }`}
          title="Ластик"
        >
          🧹
        </button>

        <div className="w-8 h-px bg-surface-700 my-1" />

        {/* Colors */}
        {COLORS.map((c) => (
          <button
            key={c}
            onClick={() => { setColor(c); setTool("pen"); }}
            className={`w-8 h-8 rounded-full border-2 transition-all ${
              color === c && tool === "pen"
                ? "border-white scale-125 shadow-lg"
                : "border-surface-600 hover:scale-110"
            }`}
            style={{ backgroundColor: c }}
          />
        ))}

        <div className="w-8 h-px bg-surface-700 my-1" />

        {/* Widths */}
        {WIDTHS.map((w) => (
          <button
            key={w}
            onClick={() => setWidth(w)}
            className={`w-10 h-7 rounded-lg flex items-center justify-center transition-all ${
              width === w ? "bg-brand-500 text-white" : "text-surface-400 hover:bg-surface-800"
            }`}
            title={`${w}px`}
          >
            <div
              className="rounded-full bg-current"
              style={{ width: Math.min(w, 16), height: Math.min(w, 16) }}
            />
          </button>
        ))}

        <div className="flex-1" />

        {/* Undo */}
        <button
          onClick={undo}
          disabled={strokes.length === 0}
          className="w-10 h-10 rounded-xl flex items-center justify-center text-surface-400 hover:bg-surface-800 disabled:opacity-20 transition-all"
          title="Отменить"
        >
          ↩️
        </button>

        {/* Clear */}
        <button
          onClick={clearCanvas}
          disabled={strokes.length === 0}
          className="w-10 h-10 rounded-xl flex items-center justify-center text-rose-400 hover:bg-rose-900/30 disabled:opacity-20 transition-all"
          title="Очистить"
        >
          🗑️
        </button>
      </div>

      {/* Canvas area */}
      <div
        className="absolute left-14 top-0 right-0 bottom-0 bg-white rounded-r-2xl"
        data-no-drag="true"
      >
        <canvas
          ref={canvasRef}
          width={canvasWidth}
          height={canvasHeight}
          className="w-full h-full cursor-crosshair touch-none"
          onMouseDown={startDrawing}
          onMouseMove={draw}
          onMouseUp={stopDrawing}
          onMouseLeave={stopDrawing}
          onTouchStart={startDrawing}
          onTouchMove={draw}
          onTouchEnd={stopDrawing}
        />
      </div>

      {/* Close button */}
      <button
        data-no-drag="true"
        onClick={onClose}
        className="absolute -top-2 -right-2 w-8 h-8 rounded-full bg-rose-500 text-white text-sm font-bold flex items-center justify-center shadow-lg hover:bg-rose-600 transition-colors z-20"
      >
        ✕
      </button>
    </motion.div>
  );
}
