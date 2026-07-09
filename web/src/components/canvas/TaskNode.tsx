import { Handle, Position } from "reactflow";
import type { NodeProps } from "reactflow";
import type { TaskNodeData } from "../../stores/board";

const DIFF_COLOR: Record<string, string> = {
  easy: "bg-emerald-100 text-emerald-700",
  medium: "bg-amber-100 text-amber-700",
  hard: "bg-rose-100 text-rose-700",
};

export default function TaskNode({ data, selected }: NodeProps<TaskNodeData>) {
  const { task } = data;

  const borderColor = selected
    ? "border-brand-500 shadow-card-hover"
    : "border-surface-200";

  return (
    <div
      className={`
        w-[200px] rounded-xl border-2 bg-white shadow-card px-3 py-2.5
        transition-all cursor-default ${borderColor}
      `}
    >
      <Handle type="target" position={Position.Left} className="!bg-brand-300" />

      <div className="flex items-center gap-1.5 mb-1">
        {task.oge_task_number && (
          <span className="text-[11px] font-bold text-brand-500 bg-brand-500/15 rounded-md px-1.5 py-0.5">
            №{task.oge_task_number}
          </span>
        )}
        {task.difficulty && (
          <span className={`text-[11px] font-medium rounded-md px-1.5 py-0.5 ${DIFF_COLOR[task.difficulty] ?? ""}`}>
            {task.difficulty === "easy" ? "лёгко" : task.difficulty === "medium" ? "средне" : "сложно"}
          </span>
        )}
      </div>

      <p className="text-xs text-surface-700 leading-snug line-clamp-2">{task.title}</p>

      <Handle type="source" position={Position.Right} className="!bg-brand-300" />
    </div>
  );
}
