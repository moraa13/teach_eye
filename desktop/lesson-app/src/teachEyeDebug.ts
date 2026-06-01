import { invoke } from "@tauri-apps/api/core";

const DEBUG_INGEST =
  "http://127.0.0.1:7711/ingest/ea4dba9c-75d7-4a3b-928e-7c8b2a9adba1";

/**
 * HTTP ingest + append_debug_log IPC. In production stays off unless
 * VITE_TEACHEYE_DEBUG is "1" or "true". In dev, set VITE_TEACHEYE_DEBUG to
 * "0" or "false" to disable (saves JSON.stringify + IPC churn while profiling).
 */
export function isTeachEyeDebugEnabled(): boolean {
  const v = import.meta.env.VITE_TEACHEYE_DEBUG;
  if (import.meta.env.PROD) {
    return v === "1" || v === "true";
  }
  if (v === "0" || v === "false") {
    return false;
  }
  return true;
}

export function teachEyeDebugIngest(payload: Record<string, unknown>): void {
  if (!isTeachEyeDebugEnabled()) {
    return;
  }
  const sessionId =
    typeof payload.sessionId === "string" ? payload.sessionId : "d405cf";
  void fetch(DEBUG_INGEST, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Debug-Session-Id": sessionId,
    },
    body: JSON.stringify(payload),
  }).catch(() => {});
}

/** For call sites that already built JSON.stringify(payload). */
export function teachEyeDebugIngestJsonBody(
  jsonBody: string,
  sessionHeader: string,
): void {
  if (!isTeachEyeDebugEnabled()) {
    return;
  }
  void fetch(DEBUG_INGEST, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Debug-Session-Id": sessionHeader,
    },
    body: jsonBody,
  }).catch(() => {});
}

export function teachEyeDebugAppendLogLine(line: string): void {
  if (!isTeachEyeDebugEnabled()) {
    return;
  }
  void invoke("append_debug_log", { line }).catch(() => {});
}
