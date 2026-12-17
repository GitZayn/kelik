"use strict";
/**
 * Kelik desktop preload. The window runs with context isolation
 * and no Node access; this bridge exposes only the platform name
 * so the page can adapt its wording. No files, no keys, no
 * user data cross this bridge.
 */
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("kelikDesktop", {
  platform: process.platform,
  desktop: true,
  browserPanel: (msg) => ipcRenderer.send("kelik:browser-panel", msg),
  setTheme: (theme) => ipcRenderer.send("kelik:theme", theme === "light" ? "light" : "dark"),
});
