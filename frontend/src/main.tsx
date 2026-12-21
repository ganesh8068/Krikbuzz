import { config } from "./config/env";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles/style.css";
createRoot(document.getElementById("root")!).render(<App />);
if (config.production && "serviceWorker" in navigator)
  void navigator.serviceWorker.register("/sw.js");
