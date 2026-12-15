import { describe, expect, it } from "vitest";
// @ts-expect-error plain JS worker
import { mailConfigured, sendGmailSmtp } from "../cloud/accounts/src/index.js";

// Scripted SMTP server over a mock socket: queued responses,
// captured writes. No network, no real credentials.
function mockSocket(responses: string[]) {
  const writes: string[] = [];
  const enc = new TextEncoder();
  const socket = {
    readable: new ReadableStream({
      start(controller) {
        for (const r of responses) controller.enqueue(enc.encode(r));
      },
    }),
    writable: new WritableStream({
      write(chunk) { writes.push(new TextDecoder().decode(chunk)); },
    }),
    async close() { /* mock */ },
  };
  const connect = (addr: any, opts: any) => {
    writes.push(`CONNECT ${addr.hostname}:${addr.port} tls=${opts.secureTransport}`);
    return socket;
  };
  return { connect, writes };
}
const env = { GMAIL_SMTP_USER: "kelik.sender@gmail.com", GMAIL_SMTP_APP_PASSWORD: "abcd efgh ijkl mnop" };
const okScript = [
  "220 smtp.gmail.com ESMTP ready\r\n",
  "250-smtp.gmail.com at your service\r\n250 AUTH LOGIN PLAIN\r\n",
  "334 VXNlcm5hbWU6\r\n",
  "334 UGFzc3dvcmQ6\r\n",
  "235 2.7.0 Accepted\r\n",
  "250 2.1.0 OK\r\n",
  "250 2.1.5 OK\r\n",
  "354 Go ahead\r\n",
  "250 2.0.0 OK queued\r\n",
  "221 2.0.0 closing\r\n",
];

describe("Gmail SMTP sender (Zain 15 Dec: Brevo 300/day too low)", () => {
  it("speaks the full SMTP dialogue over TLS and sends the code mail", async () => {
    const { connect, writes } = mockSocket(okScript);
    await sendGmailSmtp(env, "user@example.com", "Your Kelik verification code",
      "Your Kelik verification code is 123456.\n.hidden line", connect);
    const all = writes.join("");
    expect(writes[0]).toContain("CONNECT smtp.gmail.com:465 tls=on");
    const order = ["EHLO ", "AUTH LOGIN", "MAIL FROM:<kelik.sender@gmail.com>",
      "RCPT TO:<user@example.com>", "DATA", "QUIT"];
    let at = -1;
    for (const step of order) {
      const next = all.indexOf(step);
      expect(next, step).toBeGreaterThan(at);
      at = next;
    }
    // AUTH LOGIN credentials go base64, never plain, spaces stripped.
    expect(all).toContain(Buffer.from("kelik.sender@gmail.com").toString("base64"));
    expect(all).toContain(Buffer.from("abcdefghijklmnop").toString("base64"));
    expect(all).not.toContain("abcd efgh");
    // Headers: From is the authenticated Gmail address, not faked.
    expect(all).toContain("From: Kelik <kelik.sender@gmail.com>");
    expect(all).toContain("To: <user@example.com>");
    expect(all).toContain("Subject: Your Kelik verification code");
    expect(all).toMatch(/Message-ID: <[^>]+@gmail\.com>/);
    expect(all).toContain("MIME-Version: 1.0");
    // Body dot-stuffed, terminated by a lone dot.
    expect(all).toContain("\r\n..hidden line\r\n.\r\n");
  });

  it("auth rejection fails clean: stage + code only, no credentials leaked", async () => {
    const { connect, writes } = mockSocket([
      "220 ready\r\n", "250 hello\r\n", "334 VXNlcm5hbWU6\r\n",
      "334 UGFzc3dvcmQ6\r\n", "535 5.7.8 Username and Password not accepted\r\n",
    ]);
    const err = await sendGmailSmtp(env, "user@example.com", "s", "code 123456", connect)
      .then(() => null, (e: any) => e);
    expect(err).toBeTruthy();
    expect(err.message).toBe("gmail smtp failed at auth-password (535)");
    expect(err.message).not.toContain("kelik.sender");
    expect(err.message).not.toContain("123456");
    expect(writes.join("")).not.toContain("MAIL FROM");
  });

  it("recipient rejection and missing config fail clean", async () => {
    const { connect } = mockSocket([
      "220 ready\r\n", "250 hello\r\n", "334 x\r\n", "334 x\r\n",
      "235 ok\r\n", "250 ok\r\n", "550 5.1.1 no such user\r\n",
    ]);
    await expect(sendGmailSmtp(env, "ghost@example.com", "s", "t", connect))
      .rejects.toThrow("gmail smtp failed at rcpt-to (550)");
    await expect(sendGmailSmtp({}, "user@example.com", "s", "t", connect))
      .rejects.toThrow("gmail smtp not configured");
    await expect(sendGmailSmtp(env, "not-an-email", "s", "t", connect))
      .rejects.toThrow("gmail smtp invalid recipient");
  });

  it("gmail secrets alone count as a configured mail sender", () => {
    expect(mailConfigured(env)).toBe(true);
    expect(mailConfigured({ GMAIL_SMTP_USER: "a@gmail.com" })).toBe(false);
    expect(mailConfigured({ BREVO_API_KEY: "x" })).toBe(true);
    expect(mailConfigured({})).toBe(false);
  });
});
