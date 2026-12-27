import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ErrorBoundary } from "../ui/ErrorBoundary";
import "../ui/global.css";
import { Welcome } from "./Welcome";
import { Library } from "./Library";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <Welcome>
        <Library />
      </Welcome>
    </ErrorBoundary>
  </StrictMode>,
);
