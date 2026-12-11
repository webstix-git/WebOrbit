import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import "@fontsource-variable/inter";
// Midwest face (the files load only when a Midwest page uses them).
import "@fontsource/libre-franklin/400.css";
import "@fontsource/libre-franklin/500.css";
import "@fontsource/libre-franklin/600.css";
import "@fontsource/libre-franklin/700.css";
import "@fontsource/libre-franklin/800.css";
import "./index.css";
import { applyBrand } from "@/platform/brand/brand";
import App from "@/app/App";
import { reloadForNewVersion } from "@/platform/layout/error-boundary";

applyBrand();

// A page file from the previous deploy is gone: load the new version instead of failing (see error-boundary.tsx).
window.addEventListener("vite:preloadError", (e) => {
  if (reloadForNewVersion()) e.preventDefault();
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
