// Phone entry: start the engine (installs window.ember), then the same React UI as desktop.
import { startBackend } from "./backend";

document.documentElement.classList.add("mobile");
void import("../../src/renderer/src/main");
void startBackend();
