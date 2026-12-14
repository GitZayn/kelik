/**
 * Kelik Settings page (3.20.35): the graphical Settings screen
 * inside the desktop app / voice-app — Voice, Permissions,
 * Language, Theme, Model, Shortcut, Privacy, Backup, History,
 * Account. Before this, the desktop Settings menu opened the raw
 * JSON file in whatever editor owned .json (VS Code for many
 * people). Settings now open here, inside Kelik, and save through
 * the local server. Everything stays on the user's computer; a
 * pasted model API key is saved only in the local settings
 * file, shown back only as "saved ••••last4", and never put
 * in a settings backup.
 */
export declare function settingsHtml(version?: string): string;
