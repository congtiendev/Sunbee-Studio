import { BrowserWindow } from "electron";
import { join } from "node:path";

/** Without a URL the window opens empty, for the caller to load (project mode shows a loading page first). */
export function createMainWindow(serverUrl?: string) {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    title: "Sunbee Studio",
    icon: join(import.meta.dirname, "../../build/icon.png"),
  });

  const url = process.env.ELECTRON_RENDERER_URL ?? serverUrl;
  if (url) void win.loadURL(url);

  return win;
}
