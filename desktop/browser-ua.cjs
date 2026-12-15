"use strict";
/**
 * Kelik Browser user agent: plain Chrome UA with Electron/app
 * tokens removed. Sites (YouTube thumbnails/rendering) serve a
 * degraded page when they see "Electron/…" in the UA.
 */
function cleanUserAgent(ua) {
  return String(ua || "")
    .replace(/\s*Electron\/[\d.]+/gi, "")
    .replace(/\s*Kelik(?: Voice| Browser)?\/[\d.]+/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}
module.exports = { cleanUserAgent };
