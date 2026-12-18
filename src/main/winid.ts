// Windows taskbar identity, shared by the Ember Electron apps (copy kept identical in each).
// Windows groups taskbar buttons, pins, the Start menu entry and notifications by AppUserModelID.
// The app announces its ID at startup, but the installer's shortcuts don't carry it, so Windows
// could not match the running app to its shortcut: blank or "Electron" taskbar buttons, and pins
// that don't line up after an update. Copies run from source get their own ".dev" ID so test runs
// never take over the installed app's taskbar identity.
import { app, shell } from "electron";
import { readdirSync } from "node:fs";
import path from "node:path";

export function appUserModelId(id: string): string {
  return app.isPackaged ? id : `${id}.dev`;
}

/** Give this app's own shortcuts (Start menu, desktop, taskbar pins) its ID and icon. Installed builds only. */
export function fixShortcuts(id: string): void {
  if (process.platform !== "win32" || !app.isPackaged) return;
  const exe = process.execPath.toLowerCase();
  const appData = app.getPath("appData");
  const dirs = [
    path.join(appData, "Microsoft", "Windows", "Start Menu", "Programs"),
    app.getPath("desktop"),
    path.join(appData, "Microsoft", "Internet Explorer", "Quick Launch", "User Pinned", "TaskBar"),
  ];
  for (const dir of dirs) {
    let names: string[] = [];
    try {
      names = readdirSync(dir);
    } catch {
      continue;
    }
    for (const name of names) {
      if (!name.toLowerCase().endsWith(".lnk")) continue;
      const file = path.join(dir, name);
      try {
        const link = shell.readShortcutLink(file);
        if (!link.target || path.resolve(link.target).toLowerCase() !== exe) continue;
        if (link.appUserModelId === id && link.icon) continue;
        shell.writeShortcutLink(file, "update", { target: process.execPath, appUserModelId: id, icon: process.execPath, iconIndex: 0 });
      } catch {
        /* unreadable or locked shortcut: leave it */
      }
    }
  }
}
