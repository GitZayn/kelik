/**
 * Kelik desktop features (3.20.31): global shortcut, notifications,
 * auto-update check, screen capture plan, mouse plan, play-song and
 * network-device discovery. Pure/deterministic logic; the Electron
 * main process (desktop/main.cjs) executes only after permission.
 * Nothing here touches the PC by itself.
 */
import type { PcScope } from "./permissions.js";
export declare const KELIK_SHORTCUT = "CmdOrCtrl+Shift+K";
export declare const KELIK_DOWNLOAD_URL = "https://kelik.zee-developers.co.uk/";
export declare const KELIK_REGISTRY_URL = "https://registry.npmjs.org/kelik/latest";
export declare function isValidShortcut(s: string): boolean;
export declare function compareVersions(a: string, b: string): number;
export interface UpdateCheck {
    current: string;
    latest: string;
    available: boolean;
    message: string;
    downloadUrl: string;
}
/** Auto-update check result. Kelik never installs silently: it notifies and links. */
export declare function updateCheck(current: string, latest: string): UpdateCheck;
export type NotificationKind = "ready" | "update" | "permission" | "done" | "devices";
export declare function notificationFor(kind: NotificationKind, detail?: string): {
    title: string;
    body: string;
};
export interface DesktopActionPlan {
    kind: string;
    scope: PcScope;
    summary: string;
    target?: string;
    url?: string;
}
/** "Play a Pakistani song" -> step-by-step YouTube flow in the browser, after permission. */
export declare function songPlan(query: string): DesktopActionPlan;
export declare function screenCapturePlan(): DesktopActionPlan;
export declare function mousePlan(action: "move" | "click" | "scroll", x?: number, y?: number): DesktopActionPlan;
export interface NetworkDevice {
    name?: string;
    ip: string;
    mac?: string;
    online: boolean;
}
/** Parse `arp -a` output (Windows/macOS/Linux) into devices. Local only, no scanning of others. */
export declare function parseArpDevices(text: string): NetworkDevice[];
export declare function networkDevicesPlan(): DesktopActionPlan;
export declare function describeDevices(devices: NetworkDevice[]): string;
