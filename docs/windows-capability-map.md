# Kelik Windows Capability Map

Source of truth in code: `desktop/windows-capabilities.cjs` — every operation has category, Roman Urdu/English intent examples, executable method, permission, verification, risk, and honest status (`implemented` / `gated` / `refused` / `planned`). Planned means mapped only, not claimed working.

Safe/common implemented intent actions include volume, brightness, screenshot, specific Settings pages, Wi-Fi/IP/network adapters, files, apps (open/running/installed/startup), printers, Bluetooth devices, top processes, Recycle Bin count, date/time/uptime, Windows version, disk/RAM/CPU/GPU/battery.

Dangerous work (shutdown/restart/lock, Wi-Fi toggle/connect, install/uninstall, close app, delete, updates, mutating commands) is permission-gated. Passwords/OTP, registry/admin, format, firewall/BitLocker disable, account creation, Windows reset are refused.
