"use strict";
/**
 * Kelik desktop preload. The window runs with context isolation
 * and no Node access; this bridge exposes only the platform name
 * so the page can adapt its wording. No files, no keys, no
 * user data cross this bridge.
 */
const { contextBridge } = require("electron");

contextBridge.exposeInMainWorld("kelikDesktop", {
  platform: process.platform,
  desktop: true,
});
