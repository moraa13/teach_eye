import {
  isTeachEyeDebugEnabled,
  teachEyeDebugAppendLogLine,
  teachEyeDebugIngest,
} from "./teachEyeDebug";

const DEBUG_SESSION = "ffe9af";
const DEBUG_RUN = "white-board-debug-v1";

/** NDJSON to ingest + append_debug_log (Tauri) so file works even if ingest is down. */
export function debugAgentLog(
  location: string,
  message: string,
  data: Record<string, unknown>,
  hypothesisId: string,
) {
  if (!isTeachEyeDebugEnabled()) {
    return;
  }
  const payload: Record<string, unknown> = {
    sessionId: DEBUG_SESSION,
    runId: DEBUG_RUN,
    hypothesisId,
    location,
    message,
    data,
    timestamp: Date.now(),
  };
  teachEyeDebugIngest(payload);
  const line = `${JSON.stringify(payload)}\n`;
  teachEyeDebugAppendLogLine(line);
}
