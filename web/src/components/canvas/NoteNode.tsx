import { Handle, Position } from "reactflow";
import type { NodeProps } from "reactflow";
import type { NoteNodeData } from "../../stores/board";

// Sticky-note palette: [background, ring-when-selected].
export const NOTE_COLORS: Record<string, { bg: string; ring: string }> = {
  yellow: { bg: "bg-amber-100", ring: "ring-amber-400" },
  pink: { bg: "bg-rose-100", ring: "ring-rose-400" },
  blue: { bg: "bg-sky-100", ring: "ring-sky-400" },
  green: { bg: "bg-emerald-100", ring: "ring-emerald-400" },
};

export default function NoteNode({ data, selected }: NodeProps<NoteNodeData>) {
  const color = NOTE_COLORS[data.color] ? data.color : "yellow";
  const { bg, ring } = NOTE_COLORS[color];

  return (
    <div
      className={`
        w-[180px] min-h-[120px] rounded-md shadow-card px-3 py-2.5 ${bg}
        transition-all ${selected ? `ring-2 ${ring}` : "ring-1 ring-black/5"}
      `}
    >
      <Handle type="target" position={Position.Left} className="!bg-amber-300 !w-1.5 !h-1.5" />

      {selected && (
        <div className="flex gap-1 mb-1.5">
          {Object.entries(NOTE_COLORS).map(([key, c]) => (
            <button
              key={key}
              onClick={() => data.onChange?.({ color: key })}
              className={`w-3.5 h-3.5 rounded-full ${c.bg} border border-black/10 ${
                key === color ? "ring-2 ring-offset-1 ring-surface-400" : ""
              }`}
              title={key}
            />
          ))}
        </div>
      )}

      <textarea
        value={data.text}
        onChange={(e) => data.onChange?.({ text: e.target.value })}
        placeholder="Заметка…"
        className="nodrag w-full h-[84px] resize-none bg-transparent text-xs text-surface-800 leading-snug focus:outline-none placeholder:text-surface-500/60"
      />

      <Handle type="source" position={Position.Right} className="!bg-amber-300 !w-1.5 !h-1.5" />
    </div>
  );
}
