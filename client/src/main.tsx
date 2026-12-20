import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Offline alarms still work while the app is open if registration is unavailable.
    });
  });
}

// Lets the server count streak days on this device's calendar.
document.cookie = `athlyt_tz=${Intl.DateTimeFormat().resolvedOptions().timeZone}; path=/; max-age=31536000; samesite=lax`;

createRoot(document.getElementById("root")!).render(<App />);
