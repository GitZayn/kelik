# Kelik Studio parity depth — users, comments, posts, media, transfer

Shared pure models in `src/studio/` drive both Studios (editor Studio
screens + hosted Studio **Manage** tab). Storage stays per-website:
logins in the website's own selected database (or the clearly labelled
local-only store), content in typed JSON stores beside the site.

## Users & roles (`src/studio/users.ts`)

Roles: **owner, admin, editor, author, contributor, subscriber**, each
with an explicit capability list (`manage_users`, `publish_posts`,
`moderate_comments`, `import_export`, …). Unknown roles fail closed to
subscriber. Invites and password resets use one-time codes shown once
to the inviter; only SHA-256 hashes of the codes are stored, invites
expire in 7 days, reset codes in 1 hour, both single-use. Kelik does
not email codes. The last active owner cannot be demoted, disabled or
removed; invited/disabled accounts cannot sign in. New columns on the
logins table are added additively (`ADD COLUMN`, never destructive).

API: `GET/POST /api/site/:id/users…` (invite, resend-invite, role,
status, remove, reset-start; step-up + `manage_users` required) and
public token endpoints `POST /api/site/:id/public/users/accept-invite`
and `…/reset-finish` (rate-limited, generic errors). Database logins
are disabled rather than deleted so the record stays auditable.

## Comments (`src/studio/comments.ts`, `blog/comments.json`)

Statuses: pending / approved / spam / trash. New comments are held for
approval by default; spam checks (link limit, blocked words,
duplicates, markup, honeypot) hold with a plain-English reason.
Moderation is single + bulk, delete only from trash, settings for
hold-all, link limit, blocked words and auto-close age. Only approved
comments render on post pages at publish; emails are never public.
Visitors submit via `POST /api/site/:id/public/comments` (live posts
only, rate-limited); approved comments appear after the next publish.

## Posts depth (`src/studio/posts-depth.ts`, `blog/revisions.json`)

Categories/tags are a managed taxonomy (counts, rename-with-merge,
remove-term). Featured posts sort first on the blog index. Scheduling
helpers report live/draft/scheduled + next publish time; the existing
visibility gate still withholds drafts and future posts from every
output. Every save snapshots a revision (newest 25 per post, identical
saves skipped); restoring keeps the slug and is itself recorded.

## Media depth (`src/studio/media-depth.ts` + `media.ts`)

Folders are library metadata in `assets/media.json` — organising never
moves files, so references cannot break. Search covers name,
description, folder and kind, with missing-alt/unused filters and
sorting. Bulk alt text (empty refused) and bulk folder moves apply to
ticked photos.

## Whole-site export / import (`src/studio/site-transfer.ts`)

Export = content + settings as JSON or `.zip` (manifest + files).
Import is a wizard: inspect (dry-run plan: create/overwrite/untouched
+ English risk lines) → confirm risk → apply into the draft (step-up
required, settings written last). Logins, password hashes, database
credentials and editor state are never exported and are refused on
import; path traversal is rejected; the selected database never
changes. Nothing publishes until you publish.
