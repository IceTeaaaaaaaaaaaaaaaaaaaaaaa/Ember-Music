import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./styles/app.css";
import { App, MiniApp } from "./App";

const mini = location.hash === "#mini";
createRoot(document.getElementById("root")!).render(mini ? <MiniApp /> : <App />);
