import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { setupPwa } from "@/shared/lib/pwa";

setupPwa();
createRoot(document.getElementById("root")!).render(<App />);
