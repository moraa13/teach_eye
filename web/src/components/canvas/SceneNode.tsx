import { Handle, Position } from "reactflow";
import type { NodeProps } from "reactflow";
import type { SceneNodeData } from "../../stores/board";

export default function SceneNode({ data, selected }: NodeProps<SceneNodeData>) {
  return (
    <div
      className={`
        min-w-[160px] rounded-2xl border-2 bg-white shadow-card px-4 py-3
        transition-all cursor-default
        ${selected ? "border-brand-500 shadow-card-hover" : "border-surface-200"}
      `}
    >
      <Handle type="target" position={Position.Left} className="!bg-brand-400" />
      <div className="text-xs font-semibold text-brand-500 uppercase tracking-wide mb-1">
        Сцена {data.sceneIndex + 1}
      </div>
      <div className="text-sm font-medium text-surface-900 leading-tight">{data.label}</div>
      {data.taskCount > 0 && (
        <div className="mt-2 inline-flex items-center gap-1 text-xs text-surface-700 bg-surface-100 rounded-full px-2 py-0.5">
          <span>📋</span> {data.taskCount} задан.
        </div>
      )}
      <Handle type="source" position={Position.Right} className="!bg-brand-400" />
    </div>
  );
}
