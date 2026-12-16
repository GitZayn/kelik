/**
 * Kelik desktop features (3.20.31): global shortcut, notifications,
 * auto-update check, screen capture plan, mouse plan, play-song and
 * network-device discovery. Pure/deterministic logic; the Electron
 * main process (desktop/main.cjs) executes only after permission.
 * Nothing here touches the PC by itself.
 */
import type { PcScope } from "./permissions.js";

export const KELIK_SHORTCUT = "CmdOrCtrl+Shift+K";
export const KELIK_DOWNLOAD_URL = "https://kelik.zee-developers.co.uk/";
export const KELIK_REGISTRY_URL = "https://registry.npmjs.org/kelik/latest";

export function isValidShortcut(s: string): boolean {
  return /^(CmdOrCtrl|CommandOrControl|Ctrl|Alt|Shift|Super)(\+(CmdOrCtrl|CommandOrControl|Ctrl|Alt|Shift|Super))*\+[A-Za-z0-9]$/.test(s.trim());
}

export function compareVersions(a: string, b: string): number {
  const pa = a.replace(/^v/, "").split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/, "").split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}

export interface UpdateCheck { current: string; latest: string; available: boolean; message: string; downloadUrl: string }
/** Auto-update check result. Kelik never installs silently: it notifies and links. */
export function updateCheck(current: string, latest: string): UpdateCheck {
  const available = compareVersions(latest, current) > 0;
  return {
    current, latest, available, downloadUrl: KELIK_DOWNLOAD_URL,
    message: available
      ? `Kelik ${latest} is available (you have ${current}). Download it from ${KELIK_DOWNLOAD_URL} — Kelik never updates itself without you.`
      : `Kelik ${current} is up to date.`,
  };
}

export type NotificationKind = "ready" | "update" | "permission" | "done" | "devices";
export function notificationFor(kind: NotificationKind, detail = ""): { title: string; body: string } {
  const map: Record<NotificationKind, { title: string; body: string }> = {
    ready: { title: "Kelik is ready", body: `Press ${KELIK_SHORTCUT} anywhere, then speak English.` },
    update: { title: "Kelik update available", body: detail || "A new Kelik version is available." },
    permission: { title: "Kelik needs your permission", body: detail || "Kelik is asking before using your PC." },
    done: { title: "Kelik finished", body: detail || "Done." },
    devices: { title: "Devices on your network", body: detail || "No devices found." },
  };
  return map[kind];
}

export interface DesktopActionPlan { kind: string; scope: PcScope; summary: string; target?: string; url?: string }

/** "Play a Pakistani song" -> step-by-step YouTube flow in the browser, after permission. */
export function songPlan(query: string): DesktopActionPlan {
  const q = query.replace(/\b(in|on|inside)\s+(youtube|you tube|spotify|chrome|your browser|the browser)\b/gi, " ")
    .replace(/^(kelik[, ]*)?(open|play|watch|search|put on|listen to)(\s+(song|music|gaana))?\s+/i, "")
    .replace(/\s+(song|music|gaana|chalao|lagao)\s*$/i, "").replace(/\s+/g, " ").trim() || "Pasoori Ali Sethi Shae Gill";
  return {
    kind: "play-song", scope: "browser.use", target: q,
    summary: `Opening YouTube, then searching for "${q}" step by step and clicking the best match.`,
    url: "https://www.youtube.com/",
  };
}

export function screenCapturePlan(): DesktopActionPlan {
  return { kind: "see-screen", scope: "pc.screen.view", summary: "Take one screenshot of your screen so Kelik can read what is on it. Kelik does not watch your screen continuously." };
}

export function mousePlan(action: "move" | "click" | "scroll", x?: number, y?: number): DesktopActionPlan {
  if ((action === "move" || action === "click") && (!Number.isFinite(x) || !Number.isFinite(y) || (x as number) < 0 || (y as number) < 0)) {
    throw new TypeError("mouse move/click needs non-negative x and y coordinates");
  }
  return { kind: "mouse", scope: "pc.mouse", target: `${action}${x !== undefined ? ` ${x},${y}` : ""}`, summary: `Use your mouse: ${action}${x !== undefined ? ` at ${x}, ${y}` : ""}.` };
}

export interface NetworkDevice { name?: string; ip: string; mac?: string; online: boolean }
/** Parse `arp -a` output (Windows/macOS/Linux) into devices. Local only, no scanning of others. */
export function parseArpDevices(text: string): NetworkDevice[] {
  const out: NetworkDevice[] = [];
  const seen = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    const ip = /\b(\d{1,3}(?:\.\d{1,3}){3})\b/.exec(line)?.[1];
    if (!ip || seen.has(ip)) continue;
    const mac = /\b([0-9a-f]{2}(?:[:-][0-9a-f]{2}){5})\b/i.exec(line)?.[1]?.toLowerCase().replace(/-/g, ":");
    const nameMatch = /^([A-Za-z0-9][\w.-]*)\s+\(/.exec(line.trim());
    seen.add(ip);
    out.push({ name: nameMatch?.[1], ip, mac, online: !/incomplete/i.test(line) });
  }
  return out;
}

export function networkDevicesPlan(): DesktopActionPlan {
  return { kind: "network-devices", scope: "network.access", summary: "List devices connected to your own network (name, IP address and online or not). Kelik cannot see inside other devices." };
}

export function describeDevices(devices: NetworkDevice[]): string {
  if (devices.length === 0) return "No devices found on your network yet.";
  return devices.map((d) => `${d.name ?? "Device"} — ${d.ip}${d.mac ? ` (${d.mac})` : ""} — ${d.online ? "online" : "offline"}`).join("\n");
}
