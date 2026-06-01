/** Режим доски (без React context — работает внутри порталов tldraw). */
export type TeachEyeBoardInteractionMode = "author" | "student";

let currentBoardMode: TeachEyeBoardInteractionMode = "author";
const listeners = new Set<() => void>();

export function subscribeTeachEyeBoardMode(callback: () => void) {
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}

export function getTeachEyeBoardInteractionMode(): TeachEyeBoardInteractionMode {
  return currentBoardMode;
}

export function setTeachEyeBoardInteractionMode(mode: TeachEyeBoardInteractionMode) {
  if (currentBoardMode === mode) return;
  currentBoardMode = mode;
  for (const cb of listeners) cb();
}

export function isTeachEyeBoardStudentMode(): boolean {
  return currentBoardMode === "student";
}
