import type { TemplateSlot } from "../../api";
import LogicBuilder from "./LogicBuilder";
import EulerBuilder from "./EulerBuilder";
import TableBuilder from "./TableBuilder";
import GraphBuilder from "./GraphBuilder";
import ExecutorBuilder from "./ExecutorBuilder";
import UrlBuilder from "./UrlBuilder";
import TraceBuilder from "./TraceBuilder";
import TruthTableBuilder from "./TruthTableBuilder";

/** Slot types that get a dedicated full-width builder UI instead of a single inline control. */
export const BUILDER_TYPES = new Set<string>([
  "logic_builder", "euler_builder", "table_builder", "graph_builder", "executor_builder", "url_builder", "trace_builder", "truth_table_builder",
]);

type Props = {
  slot: TemplateSlot;
  value: string;
  slotValues: Record<string, string>;
  onChange: (v: string) => void;
};

/** Dispatches a builder slot to its dedicated editor. */
export default function SpecialBuilder(props: Props) {
  switch (props.slot.type) {
    case "logic_builder": {
      const vars = props.slot.options && props.slot.options.length ? props.slot.options : ["x"];
      return <LogicBuilder {...props} vars={vars} showWant={vars.length === 1} />;
    }
    case "euler_builder":
      return <EulerBuilder {...props} />;
    case "table_builder":
      return <TableBuilder {...props} />;
    case "graph_builder":
      return <GraphBuilder {...props} />;
    case "executor_builder":
      return <ExecutorBuilder {...props} />;
    case "url_builder":
      return <UrlBuilder {...props} />;
    case "trace_builder":
      return <TraceBuilder {...props} />;
    case "truth_table_builder":
      return <TruthTableBuilder {...props} />;
    default:
      return null;
  }
}
