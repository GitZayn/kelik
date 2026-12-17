# Kelik in VS Code

Kelik 3.20.72 (spec 3.20). Source-available, not open source:
use is allowed, copying/cloning Kelik into another product is
not. Credits: Zee Developers.

## Install

1. Install the Kelik CLI (language server + compiler):

   ```sh
   npm install -g kelik
   ```

2. Install the VS Code extension from the VSIX in this repo
   (`editors/vscode/kelik-3.20.72.vsix`): in VS Code open
   Extensions, choose "Install from VSIX…", and pick the file.
   Or from a terminal:

   ```sh
   code --install-extension editors/vscode/kelik-3.20.72.vsix
   ```

   Marketplace status: not verified live — install from the
   VSIX above until a Marketplace listing is confirmed.

3. Open any `.kelik` file. You get syntax highlighting
   (grammar generated from `grammar.json`, 115 commands),
   snippets, live diagnostics with `KL####` codes and quick
   fixes, hover, completion, and Format Document — all from
   the Kelik language server (`kelik lsp`).

## Kelik agent in VS Code

This repo ships a ready agent file at
`.github/agents/kelik.agent.md`. In VS Code Chat / Copilot
agent mode, pick the **kelik** agent for Kelik website,
browser, Studio, MCP and language work. It follows the same
rules as Kelik itself: details in chat for websites (no forced
Studio), step-by-step verified browser work, approval before
send/post/pay/delete, and no false "done".

## MCP config example (VS Code)

Create `.vscode/mcp.json` in your workspace:

```json
{
  "servers": {
    "kelik": {
      "type": "stdio",
      "command": "kelik",
      "args": ["mcp"]
    },
    "exa": {
      "type": "http",
      "url": "https://mcp.exa.ai/mcp"
    },
    "canva": {
      "type": "http",
      "url": "https://mcp.canva.com/mcp"
    }
  }
}
```

Approval rules:

- Approve MCP tools per server and per tool. Nothing runs
  unapproved.
- Ask before send, post, pay, buy or delete actions.
- Canva signs in through Canva's own sign-in page in your
  browser; Kelik/VS Code never sees your password.
- Exa search answers in chat when approved; Google is used
  only when you explicitly ask for Google.
- Secrets and OAuth tokens stay on your machine, never in
  chat, logs or the repo.
