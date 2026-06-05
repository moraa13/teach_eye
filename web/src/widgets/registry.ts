import type { FC } from "react";
import type { WidgetProps } from "./types";
import ShortAnswerWidget from "./ShortAnswerWidget";
import BinaryGame from "./BinaryGame";
import TextVolumePick from "./TextVolumePick";
import CodeTable from "./CodeTable";
import LogicPick from "./LogicPick";
import OrderDrag from "./OrderDrag";
import EulerCount from "./EulerCount";
import RoadTable from "./RoadTable";
import GraphPaths from "./GraphPaths";
import ExecutorGame from "./ExecutorGame";
import TraceCount from "./TraceCount";

/**
 * Maps a widget_type (from task_to_widget on the server) to its interactive React renderer.
 * Unknown types fall back to short_answer in WidgetHost. Add new task widgets here.
 */
export const WIDGET_REGISTRY: Record<string, FC<WidgetProps>> = {
  short_answer: ShortAnswerWidget,
  binary_game: BinaryGame,
  text_volume_pick: TextVolumePick,
  code_table: CodeTable,
  logic_pick: LogicPick,
  order_drag: OrderDrag,
  euler: EulerCount,
  road_table: RoadTable,
  graph_paths: GraphPaths,
  executor_game: ExecutorGame,
  trace_count: TraceCount,
};
