import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ErrorBoundary } from "../ui/ErrorBoundary";
import "../ui/global.css";
import { Library } from "./Library";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <Library />
    </ErrorBoundary>
  </StrictMode>,
);
