import React from "react";
import { installWorkspaceWarmup } from "./shared/product/offlineShell.js";
import ReactDOM from "react-dom/client";
import App from "./App";
import { startMobileStatusTint } from "./shared/ui/mobileStatusTint.js";

installWorkspaceWarmup();
startMobileStatusTint();
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

if ("serviceWorker" in navigator) {
  // Only a mounted workspace requests its own static training data. Fetch
  // through the normal service worker route, without evaluating the module.
  window.addEventListener("tm-training-idle", () => {
    const path = document.querySelector('meta[name="tanmay-training-offline"]')?.getAttribute("content");
    if (!path || !/^\/assets\/trenink-data-[\w-]{8,}\.js$/.test(path)) return;
    const warm = () => {
      if ("connection" in navigator && (navigator.connection as { saveData?: boolean })?.saveData) return;
      if (!navigator.serviceWorker.controller) {
        navigator.serviceWorker.addEventListener("controllerchange", warm, { once: true });
        return;
      }
      if (!navigator.onLine) { window.addEventListener("online", warm, { once: true }); return; }
      if (document.hidden) { document.addEventListener("visibilitychange", warm, { once: true }); return; }
      void fetch(path, { mode: "same-origin", credentials: "same-origin", redirect: "manual", priority: "low" })
        .then(response => response.body?.cancel()).catch(() => {});
    };
    void navigator.serviceWorker.ready.then(() => {
      window.setTimeout(() => {
        if (window.requestIdleCallback) window.requestIdleCallback(warm, { timeout: 5000 });
        else warm();
      }, 2000);
    }).catch(() => {});
  }, { once: true });
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}
