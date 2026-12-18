"use strict";
/** Kelik Windows capability map (Zain list 2026-12-18).
 * Honest status: implemented = code path exists; gated =
 * permission first; refused = never; planned = mapped only,
 * NOT claimed working. Intent examples Roman Urdu/English. */
const CAPABILITIES = [
 {
  "category": "Desktop/UI",
  "operation": "Open/close/minimise/maximise windows",
  "intentExamples": "notepad kholo / close paint",
  "method": "safe app table + process check",
  "permission": "none/close gated",
  "verification": "process running/gone",
  "risk": "medium",
  "status": "implemented"
 },
 {
  "category": "Desktop/UI",
  "operation": "Settings pages (Wi-Fi/Bluetooth/display/sound/apps/update)",
  "intentExamples": "wifi settings kholo",
  "method": "ms-settings URI",
  "permission": "none",
  "verification": "launch result",
  "risk": "low",
  "status": "implemented"
 },
 {
  "category": "Desktop/UI",
  "operation": "Screenshot",
  "intentExamples": "screenshot lo / screen ki tasveer lo",
  "method": "PowerShell capture to Pictures",
  "permission": "none",
  "verification": "PNG exists >0 bytes",
  "risk": "medium privacy",
  "status": "implemented"
 },
 {
  "category": "Desktop/UI",
  "operation": "Lock/sleep/restart/shutdown",
  "intentExamples": "pc lock karo / restart karo",
  "method": "Windows power APIs",
  "permission": "gated",
  "verification": "state after approval",
  "risk": "high",
  "status": "gated"
 },
 {
  "category": "Desktop/UI",
  "operation": "Virtual desktops/snap/multi-monitor arrange",
  "intentExamples": "dusra desktop banao",
  "method": "UI Automation/mouse",
  "permission": "gated",
  "verification": "screen state",
  "risk": "medium",
  "status": "planned"
 },
 {
  "category": "Desktop/UI",
  "operation": "Wallpaper/theme/personalise",
  "intentExamples": "wallpaper badlo",
  "method": "Settings/system APIs",
  "permission": "gated",
  "verification": "setting read-back",
  "risk": "low",
  "status": "planned"
 },
 {
  "category": "Files",
  "operation": "List/find/largest files",
  "intentExamples": "downloads ki bari files dikhao",
  "method": "fs scan Downloads/Documents/Desktop/Pictures",
  "permission": "none",
  "verification": "count+names read",
  "risk": "low",
  "status": "implemented"
 },
 {
  "category": "Files",
  "operation": "Create/rename/copy/move folders/files",
  "intentExamples": "folder banao / copy Downloads/report.pdf to Documents",
  "method": "fs exact path inside home only; never mapped from search text; no overwrite without separate approval; folder overwrite refused",
  "permission": "gated write",
  "verification": "destination exists + size/hash/manifest match; move/rename source gone",
  "risk": "medium",
  "status": "gated"
 },
 {
  "category": "Files",
  "operation": "Delete to Recycle Bin",
  "intentExamples": "ye file hatao",
  "method": "executor trash route",
  "permission": "gated",
  "verification": "gone from source",
  "risk": "high",
  "status": "implemented"
 },
 {
  "category": "Files",
  "operation": "Recycle Bin count",
  "intentExamples": "recycle bin mein kitna hai",
  "method": "Shell.Application",
  "permission": "none",
  "verification": "count read",
  "risk": "low",
  "status": "implemented"
 },
 {
  "category": "Files",
  "operation": "ZIP compress/extract",
  "intentExamples": "folder zip karo / extract Downloads/a.zip to Documents",
  "method": "pure Node ZIP (deflate+CRC32), no shell path; extract preflights zip-slip/symlink/caps/collisions before writing",
  "permission": "gated write",
  "verification": "archive re-read CRC/inflate; extracted size+CRC per file",
  "risk": "medium",
  "status": "gated"
 },
 {
  "category": "Files",
  "operation": "Permissions/share/network drive",
  "intentExamples": "folder share karo",
  "method": "SMB/ACL",
  "permission": "gated/admin",
  "verification": "share read-back",
  "risk": "high",
  "status": "planned"
 },
 {
  "category": "Apps",
  "operation": "Open known apps",
  "intentExamples": "calculator kholo",
  "method": "safe launch table",
  "permission": "none",
  "verification": "process running",
  "risk": "low",
  "status": "implemented"
 },
 {
  "category": "Apps",
  "operation": "Running programs",
  "intentExamples": "konse program chal rahe hain",
  "method": "process list",
  "permission": "none",
  "verification": "names read",
  "risk": "low",
  "status": "implemented"
 },
 {
  "category": "Apps",
  "operation": "Installed apps list",
  "intentExamples": "installed apps dikhao",
  "method": "registry uninstall keys read-only",
  "permission": "none",
  "verification": "names read",
  "risk": "low",
  "status": "implemented"
 },
 {
  "category": "Apps",
  "operation": "Unused apps + speed advice",
  "intentExamples": "6 mahine se use nahi hui apps batao, band karne se PC tez hoga ya nahi",
  "method": "uninstall entries + prefetch/recent last-used evidence + startup names, read-only; online speed advice via hidden backend search",
  "permission": "none",
  "verification": "apps classified unused/likely/recent/unknown from evidence read; nothing disabled",
  "risk": "low",
  "status": "implemented"
 },
 {
  "category": "Apps",
  "operation": "Install/uninstall",
  "intentExamples": "app install karo",
  "method": "winget route",
  "permission": "gated",
  "verification": "package present/absent",
  "risk": "high",
  "status": "implemented"
 },
 {
  "category": "Apps",
  "operation": "Default apps/startup apps change",
  "intentExamples": "startup apps band karo",
  "method": "Settings/registry",
  "permission": "gated",
  "verification": "read-back",
  "risk": "medium",
  "status": "planned"
 },
 {
  "category": "Apps",
  "operation": "Startup apps list",
  "intentExamples": "startup par kya chalta hai",
  "method": "Win32_StartupCommand read-only list + per-app keep/usually-safe/check-first advice; safe-to-turn-off checked online via hidden backend search (generic query, app names never leave the PC); search failure = partial, no skill",
  "permission": "none",
  "verification": "startup names read (not running programs); online half sourced or partial",
  "risk": "low",
  "status": "implemented"
 },
 {
  "category": "Hardware",
  "operation": "CPU/RAM/system info",
  "intentExamples": "ram kitni hai / pc slow hai",
  "method": "os counters",
  "permission": "none",
  "verification": "values read",
  "risk": "low",
  "status": "implemented"
 },
 {
  "category": "Hardware",
  "operation": "GPU/driver",
  "intentExamples": "graphics card konsa hai",
  "method": "dxdiag/WMI",
  "permission": "none",
  "verification": "adapter+driver read",
  "risk": "low",
  "status": "implemented"
 },
 {
  "category": "Hardware",
  "operation": "Battery health",
  "intentExamples": "battery health batao",
  "method": "powercfg/WMI",
  "permission": "none",
  "verification": "design/full capacity",
  "risk": "low",
  "status": "implemented"
 },
 {
  "category": "Hardware",
  "operation": "Disk space",
  "intentExamples": "disk mein kitni jagah hai",
  "method": "drive query",
  "permission": "none",
  "verification": "free/total read",
  "risk": "low",
  "status": "implemented"
 },
 {
  "category": "Hardware",
  "operation": "Printers list",
  "intentExamples": "printer konsa hai",
  "method": "Get-Printer",
  "permission": "none",
  "verification": "names/status",
  "risk": "low",
  "status": "implemented"
 },
 {
  "category": "Hardware",
  "operation": "Bluetooth devices list",
  "intentExamples": "bluetooth devices dikhao",
  "method": "Get-PnpDevice Bluetooth",
  "permission": "none",
  "verification": "names/status",
  "risk": "low",
  "status": "implemented"
 },
 {
  "category": "Hardware",
  "operation": "Device disable/driver rollback",
  "intentExamples": "device band karo",
  "method": "PnP cmdlets",
  "permission": "gated/admin",
  "verification": "device status",
  "risk": "high",
  "status": "planned"
 },
 {
  "category": "Network",
  "operation": "Wi-Fi signal/channel/SSID",
  "intentExamples": "wifi signal kitna hai",
  "method": "netsh wlan",
  "permission": "none",
  "verification": "signal/channel read",
  "risk": "low",
  "status": "implemented"
 },
 {
  "category": "Network",
  "operation": "IP address",
  "intentExamples": "mera ip kya hai",
  "method": "ipconfig",
  "permission": "none",
  "verification": "IPv4 read",
  "risk": "low",
  "status": "implemented"
 },
 {
  "category": "Network",
  "operation": "Network adapters",
  "intentExamples": "network adapter dikhao",
  "method": "Get-NetAdapter",
  "permission": "none",
  "verification": "names/status",
  "risk": "low",
  "status": "implemented"
 },
 {
  "category": "Network",
  "operation": "Wi-Fi on/off/connect/disconnect",
  "intentExamples": "wifi band karo",
  "method": "netsh/settings",
  "permission": "gated",
  "verification": "interface state",
  "risk": "high",
  "status": "gated"
 },
 {
  "category": "Network",
  "operation": "DNS/proxy/VPN/firewall change",
  "intentExamples": "dns badal do",
  "method": "netsh/firewall cmdlets",
  "permission": "refused/gated admin",
  "verification": "config read-back",
  "risk": "high",
  "status": "gated"
 },
 {
  "category": "Network",
  "operation": "Wi-Fi password reveal",
  "intentExamples": "wifi password batao",
  "method": "none",
  "permission": "refused",
  "verification": "nothing ran",
  "risk": "high",
  "status": "refused"
 },
 {
  "category": "Accounts",
  "operation": "Current user/date/time/uptime",
  "intentExamples": "time kya hai / pc kab se on hai",
  "method": "os/userinfo",
  "permission": "none",
  "verification": "values read",
  "risk": "low",
  "status": "implemented"
 },
 {
  "category": "Accounts",
  "operation": "Create/delete users/password/PIN/Hello",
  "intentExamples": "naya user banao",
  "method": "account cmdlets",
  "permission": "refused",
  "verification": "nothing ran",
  "risk": "high",
  "status": "refused"
 },
 {
  "category": "Security",
  "operation": "Defender status",
  "intentExamples": "defender status batao / antivirus on hai kya",
  "method": "Get-MpComputerStatus read-only (antivirus/real-time/signatures/last scans)",
  "permission": "none",
  "verification": "status fields read; nothing changed or scanned",
  "risk": "low",
  "status": "implemented"
 },
 {
  "category": "Security",
  "operation": "Defender quick scan",
  "intentExamples": "virus scan karo",
  "method": "Start-MpScan -ScanType QuickScan after permission, status re-read",
  "permission": "gated",
  "verification": "scan completion + last-scan time re-read",
  "risk": "medium",
  "status": "gated"
 },
 {
  "category": "Security",
  "operation": "Firewall/BitLocker/policy change",
  "intentExamples": "firewall band karo",
  "method": "security cmdlets",
  "permission": "refused",
  "verification": "nothing ran",
  "risk": "high",
  "status": "refused"
 },
 {
  "category": "Security",
  "operation": "App camera/mic/location permissions",
  "intentExamples": "camera permission band karo",
  "method": "Settings",
  "permission": "gated",
  "verification": "setting read-back",
  "risk": "medium",
  "status": "planned"
 },
 {
  "category": "Performance",
  "operation": "Top processes CPU/memory",
  "intentExamples": "pc slow kyun hai, kon kha raha hai",
  "method": "Get-Process sorted",
  "permission": "none",
  "verification": "top names/values",
  "risk": "low",
  "status": "implemented"
 },
 {
  "category": "Performance",
  "operation": "End process/service control",
  "intentExamples": "ye program band karo",
  "method": "taskkill/services",
  "permission": "gated",
  "verification": "process/service state",
  "risk": "high",
  "status": "implemented"
 },
 {
  "category": "Performance",
  "operation": "Temp cleanup/Storage Sense",
  "intentExamples": "temp files saaf karo",
  "method": "cleanup exact folders",
  "permission": "gated",
  "verification": "bytes freed",
  "risk": "medium",
  "status": "planned"
 },
 {
  "category": "Storage",
  "operation": "Partition/format/drive letter",
  "intentExamples": "drive format karo",
  "method": "Disk cmdlets",
  "permission": "refused",
  "verification": "nothing ran",
  "risk": "critical",
  "status": "refused"
 },
 {
  "category": "Backup",
  "operation": "Restore point/create backup",
  "intentExamples": "restore point banao",
  "method": "Checkpoint-Computer",
  "permission": "gated/admin",
  "verification": "point listed",
  "risk": "medium",
  "status": "planned"
 },
 {
  "category": "Backup",
  "operation": "Reset/reinstall Windows",
  "intentExamples": "windows reset karo",
  "method": "Recovery",
  "permission": "refused",
  "verification": "nothing ran",
  "risk": "critical",
  "status": "refused"
 },
 {
  "category": "Automation",
  "operation": "Read-only terminal queries",
  "intentExamples": "disk/wifi/gpu check",
  "method": "allow-listed argv",
  "permission": "none",
  "verification": "output parsed",
  "risk": "low",
  "status": "implemented"
 },
 {
  "category": "Automation",
  "operation": "Mutating terminal commands",
  "intentExamples": "command chalao",
  "method": "exact approval gate",
  "permission": "gated",
  "verification": "output/state",
  "risk": "high",
  "status": "implemented"
 },
 {
  "category": "Automation",
  "operation": "Registry edit/admin elevation",
  "intentExamples": "registry badlo",
  "method": "none",
  "permission": "refused",
  "verification": "nothing ran",
  "risk": "critical",
  "status": "refused"
 },
 {
  "category": "Admin",
  "operation": "Windows version/build",
  "intentExamples": "windows konsa version hai",
  "method": "os release/CIM",
  "permission": "none",
  "verification": "version read",
  "risk": "low",
  "status": "implemented"
 },
 {
  "category": "Admin",
  "operation": "Event logs/services list",
  "intentExamples": "error log dikhao",
  "method": "Get-WinEvent/Get-Service",
  "permission": "none",
  "verification": "entries read",
  "risk": "medium",
  "status": "planned"
 },
 {
  "category": "Updates",
  "operation": "Update status/check",
  "intentExamples": "update hai kya / windows update status check karo",
  "method": "Microsoft.Update.Session search IsInstalled=0 read-only + reboot-required",
  "permission": "none",
  "verification": "pending count/titles read; nothing installed",
  "risk": "low",
  "status": "implemented"
 },
 {
  "category": "Updates",
  "operation": "Install updates",
  "intentExamples": "update install karo",
  "method": "Windows Update",
  "permission": "gated",
  "verification": "history",
  "risk": "high",
  "status": "gated"
 },
 {
  "category": "Display/Sound",
  "operation": "Volume up/down/mute/set",
  "intentExamples": "awaz kam karo / volume 40%",
  "method": "CoreAudio",
  "permission": "none",
  "verification": "level read-back",
  "risk": "low",
  "status": "implemented"
 },
 {
  "category": "Display/Sound",
  "operation": "Brightness get/set/up/down",
  "intentExamples": "brightness kam karo / roshni 60%",
  "method": "WMI monitor brightness",
  "permission": "none",
  "verification": "level read-back",
  "risk": "low",
  "status": "implemented"
 },
 {
  "category": "Display/Sound",
  "operation": "Resolution/refresh/multi-display",
  "intentExamples": "resolution badlo",
  "method": "display APIs",
  "permission": "gated",
  "verification": "mode read-back",
  "risk": "medium",
  "status": "planned"
 },
 {
  "category": "Accessibility",
  "operation": "Magnifier/narrator/contrast/keyboard",
  "intentExamples": "magnifier kholo",
  "method": "Settings/app launch",
  "permission": "none/gated",
  "verification": "process/setting",
  "risk": "low",
  "status": "planned"
 },
 {
  "category": "Communication",
  "operation": "Email/calendar/calls/messages",
  "intentExamples": "email bhejo",
  "method": "connected accounts/browser",
  "permission": "gated send",
  "verification": "sent list",
  "risk": "high",
  "status": "implemented"
 },
 {
  "category": "Gaming",
  "operation": "Game Bar/capture/Game Mode",
  "intentExamples": "game recording karo",
  "method": "Xbox Game Bar",
  "permission": "gated",
  "verification": "file exists",
  "risk": "medium",
  "status": "planned"
 },
 {
  "category": "Developer",
  "operation": "Git/node/python/dev servers",
  "intentExamples": "project chalao",
  "method": "terminal exact command",
  "permission": "gated",
  "verification": "port/output",
  "risk": "medium",
  "status": "implemented"
 },
 {
  "category": "Remote/VM",
  "operation": "Remote Desktop/WSL/Hyper-V",
  "intentExamples": "wsl kholo",
  "method": "installed feature launch",
  "permission": "gated",
  "verification": "process/state",
  "risk": "high",
  "status": "planned"
 },
 {
  "category": "Utilities",
  "operation": "Notepad/Paint/Calculator/Explorer/Task Manager",
  "intentExamples": "task manager kholo",
  "method": "safe launch table",
  "permission": "none",
  "verification": "process running",
  "risk": "low",
  "status": "implemented"
 },
 {
  "category": "Utilities",
  "operation": "Clipboard read/write",
  "intentExamples": "clipboard mein kya hai",
  "method": "clipboard API",
  "permission": "gated privacy",
  "verification": "content match",
  "risk": "high",
  "status": "gated"
 }
];
function capabilitySummary(){const c={total:CAPABILITIES.length};for(const x of CAPABILITIES)c[x.status]=(c[x.status]||0)+1;return c;}
module.exports={CAPABILITIES,capabilitySummary};
