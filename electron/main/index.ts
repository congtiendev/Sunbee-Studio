import { app, BrowserWindow, Menu } from "electron";
import {
  startServerProcess,
  stopServerProcess,
  waitForServerReady,
} from "./server-process.js";
import { chooseProjectDir, openProject, stopProject } from "./project-mode.js";
import { initAutoUpdater } from "./updater.js";
import { createMainWindow } from "./windows.js";

void app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);

  // Built for a checkout (`npm run prod:app`): a window onto its prod, which updates with every deploy.
  const projectDir = app.isPackaged ? await chooseProjectDir() : null;
  if (projectDir) {
    const open = () => {
      const win = createMainWindow();
      void openProject(projectDir, win);
    };
    open();
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) open();
    });
    return;
  }

  const serverUrl = startServerProcess();
  await waitForServerReady(serverUrl);

  const win = createMainWindow(serverUrl);
  initAutoUpdater(win);

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow(serverUrl);
  });
});

app.on("before-quit", () => {
  stopServerProcess();
  stopProject();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
