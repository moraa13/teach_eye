import { useEffect, useRef, useState } from "react";
import type { BoardBlob } from "../canvas/boardPersist";
import type { TextBlockNodeData, TaskNodeData, ImageNodeData, CommentNodeData } from "../../stores/board";
import { CANVAS_W, sortByPosition, readSceneNodes, type LayoutNode } from "./sceneLayout";
import { getSceneColorDef } from "./sceneColors";
import RichText from "./RichText";
import BookImageBlock from "./BookImageBlock";
import { bankApi } from "../../api";

// Module-level cache so flipping between scenes doesn't refetch stems for the same tasks.
const stemCache = new Map<number, string>();

type Props = {
  blob: BoardBlob;
  sceneTitle?: string;
  sceneIndex?: number;
  selectedNodeId?: string | null;
  onSelectNode?: (nodeId: string) => void;
  onDoubleClickNode?: (nodeId: string) => void;
  onAddComment?: (x: number, y: number) => void;
};

export default function PreviewArea({ blob, sceneTitle, selectedNodeId, onSelectNode, onDoubleClickNode, onAddComment }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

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
  const canvasHeight = nodes.length > 0
    ? Math.max(...nodes.map((n) => n.y)) + 300
    : 600;

  const colorDef = getSceneColorDef(undefined);

  const handleCanvasClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget && onAddComment && e.button === 2) {
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const x = (e.clientX - rect.left) / scale;
      const y = (e.clientY - rect.top) / scale;
      onAddComment(Math.round(x), Math.round(y));
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-surface-50 overflow-hidden">
      <div className="px-6 py-3 border-b border-surface-200 bg-surface-100 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="text-surface-500">
            <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
          <span className="text-sm font-semibold text-surface-900">Предпросмотр</span>
          {sceneTitle && (
            <>
              <span className="text-surface-300">·</span>
              <span className="text-xs text-surface-600">{sceneTitle}</span>
            </>
          )}
        </div>
        <span className="text-[10px] font-medium text-surface-500 bg-surface-100 rounded px-2 py-1">
          Как увидят ученики
        </span>
      </div>

      <div ref={containerRef} className="flex-1 overflow-y-auto p-4">
        {nodes.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center">
            <div className="w-20 h-20 rounded-2xl bg-surface-100 flex items-center justify-center mb-4">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-surface-300">
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            </div>
            <p className="text-sm font-medium text-surface-500 mb-1">Предпросмотр пуст</p>
            <p className="text-xs text-surface-400">Добавьте контент на доску слева</p>
          </div>
        ) : (
          <div
            style={{
              width: CANVAS_W,
              minHeight: canvasHeight,
              transform: `scale(${scale})`,
              transformOrigin: "top left",
              position: "relative",
            }}
            onClick={handleCanvasClick}
            onContextMenu={(e) => {
              e.preventDefault();
              if (onAddComment) {
                const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                const x = (e.clientX - rect.left) / scale;
                const y = (e.clientY - rect.top) / scale;
                onAddComment(Math.round(x), Math.round(y));
              }
            }}
          >
            {nodes.map((node) => (
              <PreviewNode
                key={node.id}
                node={node}
                colorDef={colorDef}
                isSelected={selectedNodeId === node.id}
                onSelect={() => onSelectNode?.(node.id)}
                onDoubleClick={() => onDoubleClickNode?.(node.id)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function PreviewNode({ node, colorDef, isSelected, onSelect, onDoubleClick }: { node: LayoutNode; colorDef: { accent: string }; isSelected?: boolean; onSelect?: () => void; onDoubleClick?: () => void }) {
  const data = node.data as Record<string, unknown>;

  if (node.kind === "comment") {
    const commentData = data as unknown as CommentNodeData;
    if (commentData.resolved) return null;

    return (
      <div
        style={{ position: "absolute", left: node.x, top: node.y }}
        className={`group cursor-pointer transition-all ${isSelected ? "scale-110" : ""}`}
        onClick={(e) => { e.stopPropagation(); onSelect?.(); }}
        onDoubleClick={onDoubleClick}
      >
        <div className="relative">
          <div className="w-8 h-8 rounded-full bg-amber-400 border-2 border-amber-500 shadow-md flex items-center justify-center text-white text-sm">
            💬
          </div>
          {isSelected && (
            <div className="absolute left-10 top-0 bg-surface-100 rounded-lg shadow-lg border border-surface-200 p-3 min-w-[200px] max-w-[300px] z-10">
              <p className="text-xs text-surface-700">{commentData.text || "Пустой комментарий"}</p>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (node.kind === "text") {
    const textData = data as unknown as TextBlockNodeData;
    const isNote = !!textData.reveal;
    const nodeWidth = (data.size as { w?: number })?.w ?? 400;
    const blockStyle = (data.style as string) ?? "plain";
    const styleClasses: Record<string, string> = {
      plain: "border-surface-200 bg-surface-100",
      info: "border-blue-200 bg-blue-50/50",
      warning: "border-amber-200 bg-amber-50/50",
      success: "border-emerald-200 bg-emerald-50/50",
    };

    return (
      <div
        style={{ position: "absolute", left: node.x, top: node.y, width: nodeWidth }}
        className={`rounded-xl p-4 border-2 transition-all ${isSelected ? "ring-2 ring-brand-500 shadow-lg" : ""} ${
          isNote ? "border-emerald-200 bg-emerald-50/50" : (styleClasses[blockStyle] ?? styleClasses.plain)
        }`}
        onClick={() => onSelect?.()}
        onDoubleClick={onDoubleClick}
      >
        {textData.text ? (
          <RichText
            text={textData.text}
            className={textData.variant === "heading" ? "text-lg font-bold text-surface-900 leading-tight" : "text-sm text-surface-700 leading-relaxed"}
          />
        ) : (
          <span className="text-surface-300 italic text-sm">
            {textData.variant === "heading" ? "Заголовок..." : "Текст блока..."}
          </span>
        )}
        {textData.reveal && (
          <div className="mt-2 pt-2 border-t border-emerald-200">
            <span className="inline-block text-[10px] font-semibold text-emerald-600 bg-emerald-100 rounded px-2 py-1">
              Для записи · {(textData.reveal_delay_ms ?? 2000) / 1000}с
            </span>
          </div>
        )}
      </div>
    );
  }

  if (node.kind === "task") {
    const taskData = data as unknown as TaskNodeData;
    const task = taskData.task;
    const nodeWidth = (data.size as { w?: number })?.w ?? 360;

    return (
      <div
        style={{ position: "absolute", left: node.x, top: node.y, width: nodeWidth }}
        className={`transition-all ${isSelected ? "ring-2 ring-brand-500 rounded-2xl shadow-lg" : ""}`}
        onClick={() => onSelect?.()}
        onDoubleClick={onDoubleClick}
      >
        <TaskPreviewCard task={task} colorDef={colorDef} />
      </div>
    );
  }

  if (node.kind === "image") {
    const imgData = data as unknown as ImageNodeData;
    const nodeWidth = (data.size as { w?: number })?.w ?? 300;

    return (
      <div
        style={{ position: "absolute", left: node.x, top: node.y, width: nodeWidth }}
        className={`transition-all ${isSelected ? "ring-2 ring-brand-500 rounded-xl shadow-lg" : ""}`}
        onClick={() => onSelect?.()}
        onDoubleClick={onDoubleClick}
      >
        {/* PreviewArea — это превью у учителя, lightbox в нём не нужен, чтобы клик не уводил
            от выделения узла на канвасе. */}
        <BookImageBlock
          url={imgData.url}
          caption={imgData.caption}
          alt={imgData.alt ?? ""}
          zoomable={false}
        />
      </div>
    );
  }

  return null;
}

// Renders the bank task the way the student sees it: header badge + full stem_html.
// Pulled out of <ShortAnswerCard> so the teacher's right-pane preview matches the live runtime.
function TaskPreviewCard({ task, colorDef }: { task: TaskNodeData["task"]; colorDef: { accent: string } }) {
  const [stemHtml, setStemHtml] = useState<string | null>(() => stemCache.get(task.id) ?? null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const cached = stemCache.get(task.id);
    if (cached !== undefined) {
      setStemHtml(cached);
      return;
    }
    let cancelled = false;
    setLoading(true);
    bankApi
      .getFull(task.id)
      .then((full) => {
        if (cancelled) return;
        stemCache.set(task.id, full.stem_html ?? "");
        setStemHtml(full.stem_html ?? "");
      })
      .catch(() => {
        if (!cancelled) setStemHtml("");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [task.id]);

  const examNum = task.exam_task_number ?? task.oge_task_number;
  const trackLabel = task.task_source === "kege" ? "КЕГЭ" : "ОГЭ";

  return (
    <div className="rounded-2xl border-2 border-surface-200 bg-white shadow-sm p-5 space-y-4">
      {examNum != null && (
        <div
          className="inline-flex items-center gap-1.5 text-xs font-semibold rounded-full px-3 py-1"
          style={{ color: colorDef.accent, backgroundColor: `${colorDef.accent}1f` }}
        >
          <span>{trackLabel}</span>
          <span className="w-1 h-1 rounded-full" style={{ backgroundColor: `${colorDef.accent}80` }} />
          <span>Задание №{examNum}</span>
        </div>
      )}

      {loading && stemHtml === null ? (
        <p className="text-sm text-surface-400 italic">Загружаем условие…</p>
      ) : stemHtml ? (
        // Same rendering surface as the student-facing ShortAnswerCard so the teacher sees
        // tables/images/file links exactly as the lesson runtime will draw them.
        <div
          className="kege-stem text-base text-surface-900 leading-relaxed space-y-3 [&_table]:border-collapse [&_td]:border [&_td]:border-surface-300 [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:border-surface-300 [&_th]:px-2 [&_th]:py-1 [&_img]:max-w-full [&_img]:h-auto [&_img]:my-2 [&_a[download]]:inline-flex [&_a[download]]:items-center [&_a[download]]:gap-1.5 [&_a[download]]:px-3 [&_a[download]]:py-1.5 [&_a[download]]:rounded-lg [&_a[download]]:bg-brand-500/15 [&_a[download]]:text-brand-700 [&_a[download]]:font-medium [&_a[download]]:no-underline"
          dangerouslySetInnerHTML={{ __html: stemHtml }}
        />
      ) : (
        <p className="text-base text-surface-900 leading-relaxed whitespace-pre-line">{task.title}</p>
      )}

      {/* Read-only stand-in for the student's answer field — same shape, no interactivity. */}
      <div className="flex rounded-xl border-2 border-surface-200 overflow-hidden opacity-70">
        <div className="flex-1 px-4 py-3 text-sm text-surface-400 bg-surface-50">Введи ответ…</div>
        <div className="px-5 py-3 bg-brand-500 text-white text-sm font-semibold shrink-0">→</div>
      </div>
    </div>
  );
}
