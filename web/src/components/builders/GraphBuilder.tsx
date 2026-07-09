/**
 * Thin shim — the form-based editor was replaced by a visual SVG canvas.
 * Kept as a separate file so the dispatch table in `builders/index.tsx`
 * doesn't need to know about the new component name.
 */
import GraphCanvas from "./GraphCanvas";
import type { TemplateSlot } from "../../api";

type Props = {
  slot: TemplateSlot;
  value: string;
  slotValues: Record<string, string>;
  onChange: (v: string) => void;
};

export default function GraphBuilder(props: Props) {
  return <GraphCanvas {...props} />;
}
