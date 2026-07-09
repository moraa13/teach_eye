import { Handle, Position } from "reactflow";
import type { NodeProps } from "reactflow";
import type { CommentNodeData } from "../../stores/board";

export default function CommentNode({ data, selected }: NodeProps<CommentNodeData>) {
  return (
    <div
      className={`
        w-[200px] rounded-2xl rounded-bl-sm border bg-white shadow-card px-3 py-2
        transition-all ${selected ? "border-brand-400 shadow-card-hover" : "border-surface-200"}
      `}
    >
      <Handle type="target" position={Position.Left} className="!bg-surface-300 !w-1.5 !h-1.5" />

      <div className="flex items-center gap-1 mb-1 text-[11px] font-medium text-surface-500">
        <span>💬</span>
        <span className="truncate">{data.author || "Комментарий"}</span>
      </div>

      <textarea
        value={data.text}
        onChange={(e) => data.onChange?.({ text: e.target.value })}
        placeholder="Напиши комментарий…"
        className="nodrag w-full min-h-[44px] resize-none bg-transparent text-xs text-surface-800 leading-snug focus:outline-none placeholder:text-surface-400"
      />

      <Handle type="source" position={Position.Right} className="!bg-surface-300 !w-1.5 !h-1.5" />
    </div>
  );
}
