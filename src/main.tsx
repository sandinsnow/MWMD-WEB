import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./styles.css";

/** React 18 挂载入口。 */
const rootEl = document.getElementById("root");
if (rootEl) {
  createRoot(rootEl).render(<App />);
}
