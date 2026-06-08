import { useMemo } from "react";
import type { BoardBlob } from "../canvas/boardPersist";
import type { TextBlockNodeData, TaskNodeData, ImageNodeData } from "../../stores/board";
import { getSceneColorDef } from "./sceneColors";
import RichText from "./RichText";

type TaskEntry = {
  id: string;
  data: TaskNodeData;
};

type TasksByLayout = {
  left: TaskEntry[];
  right: TaskEntry[];
  above: TaskEntry[];
  below: TaskEntry[];
  replace: TaskEntry[];
};

type Props = {
  blob: BoardBlob;
  sceneTitle?: string;
  sceneIndex?: number;
};

const DIFF_COLOR: Record<string, { bg: string; text: string }> = {
  easy: { bg: "bg-emerald-100", text: "text-emerald-700" },
  medium: { bg: "bg-amber-100", text: "text-amber-700" },
  hard: { bg: "bg-rose-100", text: "text-rose-700" },
};

const DIFF_LABEL: Record<string, string> = { easy: "лёгко", medium: "средне", hard: "сложно" };

function TaskCard({ task, index }: { task: TaskEntry; index: number }) {
  const colorDef = getSceneColorDef(undefined);
  return (
    <div className="flex items-center gap-2 p-2.5 rounded-lg border border-surface-200 bg-white hover:shadow-sm transition-shadow">
      <span className="text-[10px] font-bold text-surface-400 bg-surface-100 rounded-full w-5 h-5 flex items-center justify-center flex-shrink-0">
        {index + 1}
      </span>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 mb-0.5">
          {task.data.task.oge_task_number && (
            <span className="text-[10px] font-bold rounded px-1 py-0.5" style={{ color: colorDef.accent, backgroundColor: `${colorDef.accent}15` }}>
              №{task.data.task.oge_task_number}
            </span>
          )}
          {task.data.task.difficulty && (
            <span className={`text-[10px] font-medium rounded px-1 py-0.5 ${DIFF_COLOR[task.data.task.difficulty]?.bg ?? ""} ${DIFF_COLOR[task.data.task.difficulty]?.text ?? ""}`}>
              {DIFF_LABEL[task.data.task.difficulty] ?? ""}
            </span>
          )}
        </div>
        <p className="text-xs text-surface-700 leading-snug line-clamp-2">
          {task.data.task.title}
        </p>
      </div>
    </div>
  );
}

function TaskList({ tasks, startIndex = 0 }: { tasks: TaskEntry[]; startIndex?: number }) {
  if (tasks.length === 0) return null;
  return (
    <div className="space-y-1.5">
      {tasks.map((task, i) => (
        <TaskCard key={task.id} task={task} index={startIndex + i} />
      ))}
    </div>
  );
}

export default function PreviewArea({ blob, sceneTitle }: Props) {
  const entries = useMemo(() => {
    const textNodes = blob.nodes.filter((n) => n.type === "text");
    const taskNodes = blob.nodes.filter((n) => n.type === "task");
    const imageNodes = blob.nodes.filter((n) => n.type === "image");

    const edgeMap = new Map<string, string[]>();
    const imageEdgeMap = new Map<string, string[]>();
    for (const edge of blob.edges) {
      const sourceIsText = textNodes.some((n) => n.id === edge.source);
      const targetIsTask = taskNodes.some((n) => n.id === edge.target);
      const targetIsImage = imageNodes.some((n) => n.id === edge.target);
      if (sourceIsText && targetIsTask) {
        const existing = edgeMap.get(edge.source) ?? [];
        existing.push(edge.target);
        edgeMap.set(edge.source, existing);
      }
      if (sourceIsText && targetIsImage) {
        const existing = imageEdgeMap.get(edge.source) ?? [];
        existing.push(edge.target);
        imageEdgeMap.set(edge.source, existing);
      }
    }

    return textNodes.map((tn) => {
      const taskIds = edgeMap.get(tn.id) ?? [];
      const tasks = taskIds
        .map((tid) => taskNodes.find((n) => n.id === tid))
        .filter((n): n is NonNullable<typeof n> => n !== undefined)
        .map((n) => ({
          id: n.id,
          data: n.data as unknown as TaskNodeData,
        }))
        .sort((a, b) => (a.data.order_in_scene ?? 0) - (b.data.order_in_scene ?? 0));

      const imageIds = imageEdgeMap.get(tn.id) ?? [];
      const images = imageIds
        .map((iid) => imageNodes.find((n) => n.id === iid))
        .filter((n): n is NonNullable<typeof n> => n !== undefined)
        .map((n) => ({
          id: n.id,
          data: n.data as unknown as ImageNodeData,
        }));

      const tasksByLayout: TasksByLayout = {
        left: tasks.filter((t) => t.data.layout === "left"),
        right: tasks.filter((t) => t.data.layout === "right" || !t.data.layout),
        above: tasks.filter((t) => t.data.layout === "above"),
        below: tasks.filter((t) => t.data.layout === "below"),
        replace: tasks.filter((t) => t.data.layout === "replace"),
      };

      return {
        id: tn.id,
        data: tn.data as unknown as TextBlockNodeData,
        tasks,
        tasksByLayout,
        images,
      };
    });
  }, [blob]);

  return (
    <div className="flex-1 flex flex-col bg-surface-50 overflow-hidden">
      <div className="px-6 py-3 border-b border-surface-200 bg-white flex items-center justify-between">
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
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-medium text-surface-500 bg-surface-100 rounded px-2 py-1">
            Как увидят ученики
          </span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-8">
        {entries.length === 0 ? (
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
          <div className="max-w-3xl mx-auto space-y-8">
            {entries.map((block, blockIndex) => {
              const isNote = !!block.data.reveal;
              const hasReplaceTasks = block.tasksByLayout.replace.length > 0;

              return (
                <div key={block.id || `block-${blockIndex}`} className="group">
                  {/* Above tasks */}
                  {block.tasksByLayout.above.length > 0 && (
                    <div className="mb-3">
                      <TaskList tasks={block.tasksByLayout.above} startIndex={0} />
                    </div>
                  )}

                  {/* Main row with left/right tasks */}
                  <div className="flex items-start gap-4">
                    {/* Left tasks */}
                    {block.tasksByLayout.left.length > 0 && (
                      <div className="flex-shrink-0 w-56">
                        <TaskList tasks={block.tasksByLayout.left} startIndex={block.tasksByLayout.above.length} />
                      </div>
                    )}

                    {/* Text block */}
                    <div className="flex-1 min-w-0">
                      <div className={`rounded-xl p-5 border-2 transition-all ${
                        isNote
                          ? "border-emerald-200 bg-emerald-50/50"
                          : "border-surface-200 bg-white"
                      }`}>
                        {hasReplaceTasks ? (
                          <TaskList tasks={block.tasksByLayout.replace} startIndex={0} />
                        ) : (
                          <>
                            {block.data.text ? (
                              <RichText
                                text={block.data.text}
                                className={
                                  block.data.variant === "heading"
                                    ? "text-xl font-bold text-surface-900 leading-tight"
                                    : "text-sm text-surface-700 leading-relaxed"
                                }
                              />
                            ) : (
                              <span className="text-surface-300 italic text-sm">
                                {block.data.variant === "heading" ? "Заголовок…" : "Текст блока…"}
                              </span>
                            )}
                            {block.data.reveal && (
                              <div className="mt-3 pt-3 border-t border-emerald-200">
                                <span className="inline-block text-[10px] font-semibold text-emerald-600 bg-emerald-100 rounded px-2 py-1">
                                  Для записи · {(block.data.reveal_delay_ms ?? 2000) / 1000}с
                                </span>
                              </div>
                            )}
                          </>
                        )}

                        {block.images && block.images.length > 0 && (
                          <div className="mt-3 flex gap-2 flex-wrap">
                            {block.images.map((img) => (
                              <img
                                key={img.id}
                                src={img.data.url}
                                alt={img.data.alt ?? ""}
                                className="max-h-40 rounded-lg border border-surface-200 object-contain"
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Right tasks */}
                    {block.tasksByLayout.right.length > 0 && (
                      <div className="flex-shrink-0 w-56">
                        <TaskList tasks={block.tasksByLayout.right} startIndex={block.tasksByLayout.above.length} />
                      </div>
                    )}
                  </div>

                  {/* Below tasks */}
                  {block.tasksByLayout.below.length > 0 && (
                    <div className="mt-3">
                      <TaskList tasks={block.tasksByLayout.below} startIndex={block.tasksByLayout.above.length + block.tasksByLayout.left.length + block.tasksByLayout.right.length + block.tasksByLayout.replace.length} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
