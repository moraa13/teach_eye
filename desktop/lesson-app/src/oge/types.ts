/** Режимы мастерской ОГЭ (оверлеи привязаны к TaskArtifact, см. план). */
export const OGE_WORKSPACE_MODES = ["counter", "beacon", "logic", "sandbox"] as const;
export type OgeWorkspaceMode = (typeof OGE_WORKSPACE_MODES)[number];

export const OGE_MODE_LABELS: Record<OgeWorkspaceMode, string> = {
  counter: "Счёт / объём (рамка)",
  beacon: "Граф / маяки",
  logic: "Логика / фильтр",
  sandbox: "Робот / сетка",
};

export type OgeCalibration = {
  offsetX: number;
  offsetY: number;
  scale: number;
};

export type OgeWorkspace = {
  active_mode: OgeWorkspaceMode;
  /** Корневой frame (TaskArtifact) на tldraw-холсте. */
  task_frame_id?: string;
  /** Шейп изображения со скрином условия — в идеале внутри frame. */
  image_shape_id?: string;
  calibration?: Partial<OgeCalibration>;
};

export function isOgeWorkspaceMode(value: string): value is OgeWorkspaceMode {
  return (OGE_WORKSPACE_MODES as readonly string[]).includes(value);
}
