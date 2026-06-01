import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.tsx";
import { teachEyeDebugAppendLogLine, teachEyeDebugIngest } from "./teachEyeDebug";

const rootElement = document.getElementById("root");

// #region agent log
teachEyeDebugIngest({
  sessionId: "d405cf",
  runId: "pre-fix",
  hypothesisId: "H1",
  location: "main.tsx:7",
  message: "main_bootstrap",
  data: {
    hasRoot: Boolean(rootElement),
    href: window.location.href,
    readyState: document.readyState,
  },
  timestamp: Date.now(),
});
// #endregion

const mainBootLine = `${JSON.stringify({
  sessionId: "ffe9af",
  runId: "js-bootstrap",
  hypothesisId: "H1",
  location: "main.tsx",
  message: "main.tsx before createRoot",
  data: {
    hasRoot: Boolean(rootElement),
    href: window.location.href,
    readyState: document.readyState,
  },
  timestamp: Date.now(),
})}\n`;
teachEyeDebugAppendLogLine(mainBootLine);

createRoot(rootElement!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
