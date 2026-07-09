import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import type { BoardBlob } from "../canvas/boardPersist";
import type { TextBlockNodeData, TaskNodeData } from "../../stores/board";
import { CANVAS_W, sortByPosition, readSceneNodes, buildOrderedWidgetsFromScene } from "./sceneLayout";
import RichText from "./RichText";
import WidgetHost from "../../widgets/WidgetHost";

type Props = {
  blob: BoardBlob;
  sceneTitle?: string;
  onClose: () => void;
};

type LocalWidget = {
  id: number;
  widget_type: string;
  title: string;
  order_index: number;
  layout?: Record<string, unknown>;
  config: Record<string, unknown>;
  position?: { x: number; y: number };
};

export default function ScenePlayPreview({ blob, sceneTitle, onClose }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [solvedIds, setSolvedIds] = useState<Set<number>>(new Set());
  const [revealedCount, setRevealedCount] = useState(1);
  const [activeWidgetId, setActiveWidgetId] = useState<number | null>(null);
  const [revealedBlockCount, setRevealedBlockCount] = useState(1);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setScale(Math.min(1, (el.clientWidth - 32) / CANVAS_W));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const nodes = sortByPosition(readSceneNodes(blob));
  const textNodes = nodes.filter((n) => n.kind === "text");
  const taskNodes = nodes.filter((n) => n.kind === "task");

  const textBlocks = textNodes.map((n, i) => {
    const d = n.data as unknown as TextBlockNodeData;
    return {
      id: n.id,
      text: d.text,
      variant: d.variant,
      reveal: d.reveal ?? false,
      reveal_delay_ms: d.reveal_delay_ms ?? 2000,
      order_index: i,
      position: { x: n.x, y: n.y },
      widget_ids: [] as number[],
    };
  });

  const widgets: LocalWidget[] = useMemo(() => {
    return taskNodes.map((n, i) => {
      const d = n.data as unknown as TaskNodeData;
      const task = d.task;
      return {
        id: i + 1,
        widget_type: "short_answer",
        title: task.title ?? "",
        order_index: i,
        config: {
          question: task.title ?? "",
          correct_answer: "",
          task_id: task.id,
          oge_task_number: task.oge_task_number,
          difficulty: task.difficulty,
        },
        position: { x: n.x, y: n.y },
      };
    });
  }, [taskNodes]);

  const orderedWidgets = useMemo(() => {
    const scene = {
      id: 0,
      title: sceneTitle ?? "",
      scene_type: "board" as const,
      order_index: 0,
      layout: { board: blob },
      notes_text: "",
      widgets: widgets as any,
      text_blocks: textBlocks as any,
    };
    const ordered = buildOrderedWidgetsFromScene(scene as any);
    return ordered as LocalWidget[];
  }, [blob, widgets, textBlocks, sceneTitle]);

  useEffect(() => {
    if (orderedWidgets.length > 0 && activeWidgetId === null) {
      setActiveWidgetId(orderedWidgets[0].id);
    }
  }, [orderedWidgets, activeWidgetId]);

  const handleCorrect = (widgetId: number) => {
    setSolvedIds((prev) => {
      const next = new Set(prev);
      next.add(widgetId);
      return next;
    });
    setTimeout(() => {
      const nextUnsolved = orderedWidgets.find((w) => !solvedIds.has(w.id) && w.id !== widgetId);
      if (nextUnsolved) {
        setActiveWidgetId(nextUnsolved.id);
        setRevealedCount((c) => Math.max(c, orderedWidgets.indexOf(nextUnsolved) + 1));
      }
    }, 500);
  };

  const canvasHeight = nodes.length > 0
    ? Math.max(...nodes.map((n) => n.y)) + 400
    : 600;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.95, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.95, y: 20 }}
        className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-3 border-b border-surface-200 bg-emerald-50">
          <div className="flex items-center gap-3">
            <span className="text-emerald-600 text-lg">▶</span>
            <span className="text-sm font-semibold text-surface-900">Предпросмотр: как увидят ученики</span>
            {sceneTitle && (
              <span className="text-xs text-surface-500">· {sceneTitle}</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setRevealedBlockCount((c) => Math.min(c + 1, textBlocks.length));
              }}
              disabled={revealedBlockCount >= textBlocks.length}
              className="text-xs px-3 py-1.5 rounded-lg bg-white border border-surface-200 text-surface-700 hover:bg-surface-50 disabled:opacity-30 transition-colors"
            >
              След. блок
            </button>
            <button
              onClick={onClose}
              className="text-surface-500 hover:text-surface-900 text-lg w-8 h-8 flex items-center justify-center rounded-lg hover:bg-white transition-colors"
            >
              ✕
            </button>
          </div>
        </div>

        <div ref={containerRef} className="flex-1 overflow-y-auto p-4 bg-surface-50">
          <div
            style={{
              width: CANVAS_W,
              minHeight: canvasHeight,
              transform: `scale(${scale})`,
              transformOrigin: "top left",
              position: "relative",
            }}
          >
            {textBlocks
              .filter((b) => b.order_index < revealedBlockCount)
              .sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x)
              .map((block) => (
                <div
                  key={block.id}
                  style={{
                    position: "absolute",
                    left: block.position.x,
                    top: block.position.y,
                    width: 400,
                  }}
                  className="rounded-xl p-4 border-2 border-surface-200 bg-white"
                >
                  {block.reveal ? (
                    <RevealBlock text={block.text} delayMs={block.reveal_delay_ms} />
                  ) : (
                    <RichText
                      text={block.text}
                      className={block.variant === "heading" ? "text-base font-bold text-surface-900" : "text-sm text-surface-700"}
                    />
                  )}
                </div>
              ))}

            {orderedWidgets.slice(0, revealedCount).map((w) => {
              const isSolved = solvedIds.has(w.id);
              const isActive = activeWidgetId === w.id;

              return (
                <div
                  key={w.id}
                  style={{
                    position: "absolute",
                    left: w.position?.x ?? 500,
                    top: w.position?.y ?? 100,
                    width: 240,
                  }}
                  className={`rounded-xl border-2 p-3 transition-all ${
                    isSolved
                      ? "border-emerald-300 bg-emerald-50"
                      : isActive
                      ? "border-brand-400 bg-white shadow-lg"
                      : "border-surface-200 bg-white opacity-50"
                  }`}
                >
                  {isSolved ? (
                    <div className="flex items-center gap-2">
                      <span className="text-emerald-500 text-lg">✓</span>
                      <p className="text-xs text-surface-600 line-clamp-2">{w.title}</p>
                    </div>
                  ) : (
                    <WidgetHost
                      widget={w as any}
                      mode="play"
                      onCorrect={() => handleCorrect(w.id)}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}

function RevealBlock({ text, delayMs }: { text: string; delayMs: number }) {
  const segments = text.split("..").map((s) => s.trim()).filter(Boolean);
  const [visibleCount, setVisibleCount] = useState(0);

  useEffect(() => {
    if (segments.length === 0) return;
    setVisibleCount(1);
    let count = 1;
    const interval = setInterval(() => {
      count++;
      if (count >= segments.length) {
        setVisibleCount(segments.length);
        clearInterval(interval);
      } else {
        setVisibleCount(count);
      }
    }, delayMs);
    return () => clearInterval(interval);
  }, [text, delayMs, segments.length]);

  return (
    <div className="space-y-1">
      {segments.slice(0, visibleCount).map((seg, i) => (
        <motion.p
          key={i}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="text-sm text-surface-700"
        >
          {seg}
        </motion.p>
      ))}
    </div>
  );
}
