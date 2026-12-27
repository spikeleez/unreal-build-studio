import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import { App } from "./App";
import { TrayNotificationView } from "./components/tray/TrayNotificationView";
import { TrayPopupView } from "./components/tray/TrayPopupView";
import { TrayPromptView } from "./components/tray/TrayPromptView";
import "./index.css";

const params = new URLSearchParams(window.location.search);
const windowRole = params.get("view");

if (windowRole === "tray" || windowRole === "notify" || windowRole === "prompt") {
  document.documentElement.setAttribute("data-window-role", windowRole);
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {windowRole === "tray" ? (
      <TrayPopupView />
    ) : windowRole === "notify" ? (
      <TrayNotificationView />
    ) : windowRole === "prompt" ? (
      <TrayPromptView />
    ) : (
      <App />
    )}
  </React.StrictMode>
);
