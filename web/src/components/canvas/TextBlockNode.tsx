import { Handle, Position } from "reactflow";
import type { NodeProps } from "reactflow";
import type { TextBlockNodeData } from "../../stores/board";

export default function TextBlockNode({ data, selected }: NodeProps<TextBlockNodeData>) {
  const isHeading = data.variant === "heading";

  return (
    <div
      className={`
        w-[260px] rounded-xl px-3 py-2 transition-all
        ${selected ? "ring-2 ring-brand-400 bg-white" : "ring-1 ring-transparent hover:ring-surface-200"}
      `}
    >
      <Handle type="target" position={Position.Left} className="!bg-surface-300 !w-1.5 !h-1.5" />

      {selected && (
        <div className="flex gap-1 mb-1">
          {(["heading", "paragraph"] as const).map((v) => (
            <button
              key={v}
              onClick={() => data.onChange?.({ variant: v })}
              className={`text-[10px] px-1.5 py-0.5 rounded ${
                data.variant === v
                  ? "bg-brand-500 text-white"
                  : "bg-surface-100 text-surface-600 hover:bg-surface-200"
              }`}
            >
              {v === "heading" ? "Заголовок" : "Текст"}
            </button>
          ))}
        </div>
      )}

      <textarea
        value={data.text}
        onChange={(e) => data.onChange?.({ text: e.target.value })}
        placeholder={isHeading ? "Заголовок…" : "Текст блока…"}
        rows={isHeading ? 1 : 3}
        className={`nodrag w-full resize-none bg-transparent focus:outline-none placeholder:text-surface-400 ${
          isHeading
            ? "text-lg font-bold text-surface-900 leading-tight"
            : "text-sm text-surface-700 leading-snug"
        }`}
      />

      <Handle type="source" position={Position.Right} className="!bg-surface-300 !w-1.5 !h-1.5" />
    </div>
  );
}
