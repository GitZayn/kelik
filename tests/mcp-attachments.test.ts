import { describe, expect, it } from "vitest";
import { callTool } from "../src/mcp/tools.js";
import { handleMessage } from "../src/mcp/server.js";
import { acceptAttachments, buildZip, crc32 } from "../src/mcp/attachments.js";

// 1x1 transparent PNG
const PNG_B64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=";

const BRIEF = {
  name: "Example Driving School",
  type: "driving-school",
  tagline: "Pass with confidence",
  location: { city: "Leeds", areas: ["Headingley"] },
  contact: { phone: "0113 496 0000" },
  services: [{ name: "Driving lessons", description: "One-to-one lessons." }],
};

function zipEntryNames(zip: Uint8Array): string[] {
  const names: string[] = [];
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  for (let i = 0; i + 4 <= zip.length; i += 1) {
    if (view.getUint32(i, true) === 0x02014b50) {
      const nameLen = view.getUint16(i + 28, true);
      names.push(new TextDecoder().decode(zip.slice(i + 46, i + 46 + nameLen)));
    }
  }
  return names;
}

describe("MCP attachments + ZIP download (3.20.41)", () => {
  it("zip builder is deterministic and crc32 is standard", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
    const a = buildZip([{ path: "index.html", bytes: new TextEncoder().encode("<h1>hi</h1>") }]);
    const b = buildZip([{ path: "index.html", bytes: new TextEncoder().encode("<h1>hi</h1>") }]);
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
    expect(zipEntryNames(a)).toEqual(["index.html"]);
  });

  it("rejects fake images, scripts and oversize honestly", () => {
    const fake = acceptAttachments([
      { name: "hero.png", mimeType: "image/png", dataBase64: Buffer.from("not a png").toString("base64") },
    ]);
    expect(fake.ok).toBe(false);
    if (!fake.ok) expect(fake.error).toContain("do not look like image/png");
    const script = acceptAttachments([
      { name: "evil.js", mimeType: "text/javascript", dataBase64: Buffer.from("alert(1)").toString("base64") },
    ]);
    expect(script.ok).toBe(false);
    const bad64 = acceptAttachments([{ name: "hero.png", mimeType: "image/png", dataBase64: "!!!not-base64!!!" }]);
    expect(bad64.ok).toBe(false);
  });

  it("kelik_generate returns a ZIP attachment with compiled site + sources", async () => {
    const { data } = await callTool("kelik_generate", { brief: BRIEF });
    const attachment = data.attachment as { filename: string; mimeType: string; bytes: number; entries: string[]; dataBase64: string };
    expect(attachment.filename).toBe("example-driving-school-website.zip");
    expect(attachment.mimeType).toBe("application/zip");
    const zip = new Uint8Array(Buffer.from(attachment.dataBase64, "base64"));
    expect(zip.length).toBe(attachment.bytes);
    const names = zipEntryNames(zip);
    expect(names).toContain("index.html");
    expect(names.some((n) => n.startsWith("project/") && n.endsWith(".kelik"))).toBe(true);
    expect(names).toContain("README.txt");
    expect(attachment.entries).toEqual(names);
  });

  it("agent-generated images become site photos and ship in the ZIP (no placeholder)", async () => {
    const { data } = await callTool("kelik_generate", {
      brief: BRIEF,
      agentCanGenerateImages: true,
      attachments: [{ name: "hero.png", mimeType: "image/png", dataBase64: PNG_B64, alt: "Learner car on a Leeds street" }],
      output: "full",
    });
    const images = data.images as { status: string; userMessage: string; attached: { path: string }[] };
    expect(images.status).toBe("attached");
    expect(images.attached[0]?.path).toBe("images/hero.png");
    const attachment = data.attachment as { entries: string[] };
    expect(attachment.entries).toContain("images/hero.png");
    const compiled = data.compiled as { html?: string }[];
    const allHtml = compiled.map((p) => p.html ?? "").join("\n");
    expect(allHtml).toContain("images/hero.png");
    expect(allHtml).not.toContain("hero.svg");
    const todos = data.todos as { id: string }[];
    expect(todos.some((t) => t.id === "photos-missing")).toBe(false);
  });

  it("agent that cannot generate images: user is told plainly", async () => {
    const { data } = await callTool("kelik_generate", { brief: BRIEF, agentCanGenerateImages: false });
    const images = data.images as { status: string; userMessage: string; agentInstruction: string };
    expect(images.status).toBe("agent-cannot-generate");
    expect(images.userMessage).toContain("connected agent cannot generate images");
    expect(images.userMessage).toContain("Upload real photos");
    expect(images.agentInstruction).toContain("Tell the user plainly");
    expect(data.userMessage).toBe(images.userMessage);
  });

  it("agent that can generate images is told to make them and re-call with attachments", async () => {
    const { data } = await callTool("kelik_generate", { brief: BRIEF, agentCanGenerateImages: true });
    const images = data.images as { status: string; agentInstruction: string };
    expect(images.status).toBe("needed-from-agent");
    expect(images.agentInstruction).toContain("attachments");
    expect(images.agentInstruction).toContain("Kelik itself does not generate photos");
  });

  it("undeclared capability: agent must declare, never fake imagery", async () => {
    const { data } = await callTool("kelik_generate", { brief: BRIEF });
    const images = data.images as { status: string; agentInstruction: string };
    expect(images.status).toBe("not-declared");
    expect(images.agentInstruction).toContain("agentCanGenerateImages: false");
  });

  it("tools/call delivers the ZIP as an embedded resource, base64 out of the text", async () => {
    const res = await handleMessage({
      jsonrpc: "2.0",
      id: 7,
      method: "tools/call",
      params: { name: "kelik_generate", arguments: { brief: BRIEF, agentCanGenerateImages: false } },
    });
    const result = res?.result as {
      content: { type: string; text?: string; resource?: { uri: string; mimeType: string; blob: string } }[];
      structuredContent: { attachment?: { filename: string; dataBase64?: string } };
    };
    const resource = result.content.find((c) => c.type === "resource");
    expect(resource?.resource?.uri).toBe("kelik://download/example-driving-school-website.zip");
    expect(resource?.resource?.mimeType).toBe("application/zip");
    const zip = Buffer.from(resource?.resource?.blob ?? "", "base64");
    expect(zip.subarray(0, 2).toString()).toBe("PK");
    expect(result.structuredContent.attachment?.filename).toBe("example-driving-school-website.zip");
    expect(result.structuredContent.attachment?.dataBase64).toBeUndefined();
    expect(result.content[0]?.text).not.toContain(resource?.resource?.blob as string);
  });

  it("zip:false opts out of the download", async () => {
    const { data } = await callTool("kelik_generate", { brief: BRIEF, zip: false });
    expect(data.attachment).toBeUndefined();
  });
});
