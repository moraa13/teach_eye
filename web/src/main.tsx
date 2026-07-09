import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import "./index.css";
import App from "./App";
import { loadLabels } from "./i18n/labels";

// Best-effort: warm the UI labels bundle before first render. If it fails (offline / cold
// backend), loadLabels() swallows the error and t() will surface raw keys until /labels works.
loadLabels().finally(() => {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </StrictMode>,
  );
});
