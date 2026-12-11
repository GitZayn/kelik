# whatsapp-chat

A WhatsApp chat button for your contact page. Visitors tap once
and land in a chat with your business number.

## What it adds

One block, **WhatsappChat**: a short section with a heading, one
line of text you can edit, and a button that opens
`https://wa.me/<your number>`.

## Settings

- **WhatsApp number** (required) — digits only, country code
  first, no plus sign and no spaces. Example: `447700900123`.
- **Button text** — defaults to "Chat on WhatsApp".
- **Line under the heading** — one sentence that tells visitors
  what they can ask about.

## Permissions

This extension can:

- link to wa.me (the WhatsApp chat address)

It reads no data tables, adds no forms, and loads nothing from
the internet. The button is a plain link, so your page stays
exactly as fast as it was.

## Develop

```bash
kelik extension test .     # manifest, permissions, proof, budgets, hostile-input checks
kelik extension pack .     # produces whatsapp-chat-1.0.0.zip
```

Install the zip from Kelik Studio: **Extensions → Community
plugins → Install from a file**. Studio shows the permissions
above and asks you to approve them before anything changes.
