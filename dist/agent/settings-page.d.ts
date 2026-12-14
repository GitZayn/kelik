/**
 * Kelik Settings page (3.20.35): the graphical Settings screen
 * inside the desktop app / voice-app — Voice, Permissions,
 * Language, Theme, Model, Shortcut, Privacy, Backup, History,
 * Account. Before this, the desktop Settings menu opened the raw
 * JSON file in whatever editor owned .json (VS Code for many
 * people). Settings now open here, inside Kelik, and save through
 * the local server. Everything stays on the user's computer; a
 * model API key is only ever a reference name, never the key.
 */
export declare function settingsHtml(version?: string): string;
