import { describe, it, expect } from "vitest";
// @ts-expect-error plain CJS desktop module
import pcTerminal from "../desktop/pc-terminal.cjs";
// @ts-expect-error plain CJS desktop module
import execute from "../desktop/execute.cjs";

// Zain PC 3.20.72 screenshot: "Check my Wi-Fi channel on my
// PC, search online, and tell me if this channel is crowded
// or clear." Kelik ran netsh, answered SSID/signal/channel 1,
// saved a skill — but never searched online or answered
// crowded/clear. Combined PC + online tasks must do BOTH
// halves: local check first, backend search with non-private
// facts only (channel number, never SSID/BSSID), one answer
// with both halves + source. Same pattern: graphics driver
// latest online.
const PROMPT =
  "Check my Wi-Fi channel on my PC, search online, and tell me if this channel is crowded or clear.";
const NETSH = [
  "There is 1 interface on the system:",
  "",
  "    Name                   : Wi-Fi",
  "    State                  : connected",
  "    SSID                   : You can't see me",
  "    BSSID                  : c0:3e:50:86:ce:c8",
  "    Radio type             : 802.11n",
  "    Channel                : 1",
  "    Signal                 : 91%",
  "",
].join("\n");
const NETWORKS = [
  "SSID 1 : You can't see me",
  "    BSSID 1                 : c0:3e:50:86:ce:c8",
  "         Signal             : 91%",
  "         Channel            : 1",
  "SSID 2 : NeighbourOne",
  "    BSSID 1                 : aa:aa:aa:aa:aa:aa",
  "         Signal             : 60%",
  "         Channel            : 1",
  "SSID 3 : NeighbourTwo",
  "    BSSID 1                 : bb:bb:bb:bb:bb:bb",
  "         Signal             : 55%",
  "         Channel            : 3",
  "SSID 4 : FarAway",
  "    BSSID 1                 : cc:cc:cc:cc:cc:cc",
  "         Signal             : 40%",
  "         Channel            : 11",
  "",
].join("\n");

function mockExec() {
  const ran: string[] = [];
  const execFile = (file: string, args: string[], _o: unknown,
    cb: (e: Error | null, stdout: string, stderr: string) => void) => {
    ran.push(`${file} ${args.join(" ")}`);
    if (file === "netsh.exe" && args.includes("interfaces")) cb(null, NETSH, "");
    else if (file === "netsh.exe" && args.includes("networks")) cb(null, NETWORKS, "");
    else if (file === "powershell.exe")
      cb(null, "NVIDIA GeForce GTX 1650|31.0.15.3623|2023-08-08\n", "");
    else cb(new Error("mock fail"), "", "");
    return {};
  };
  return { ran, execFile };
}

describe("combined PC + online tasks (Zain PC 3.20.72)", () => {
  it("exact prompt: local netsh AND online search, crowded verdict + source, query has no SSID/BSSID", async () => {
    const { ran, execFile } = mockExec();
    const queries: string[] = [];
    const webSearch = async (q: string) => {
      queries.push(q);
      return {
        ok: true,
        answer:
          "Channels 1, 6 and 11 are the three non-overlapping 2.4 GHz channels, so channel 1 is a standard choice when neighbours are not crowding it.",
        sourceName: "example.com",
        sourceUrl: "https://example.com/wifi-channels",
      };
    };
    const r = await pcTerminal.runPcTask(PROMPT, { platform: "win32", execFile, webSearch });
    expect(r.ok).toBe(true);
    expect(r.message).toContain("91%");
    expect(r.message).toContain("channel 1");
    // Crowded/clear actually answered from the local scan:
    // 1 other on channel 1 + 1 overlapping (channel 3).
    expect(r.message).toMatch(/crowded/i);
    expect(r.message).toContain("Online check:");
    expect(r.message).toContain("non-overlapping");
    expect(r.message).toContain("Source: example.com");
    expect(r.verification.verified).toBe(true);
    // Privacy: only the channel number leaves the PC.
    expect(queries).toHaveLength(1);
    expect(queries[0]).toContain("channel 1");
    expect(queries[0]).not.toContain("You can't see me");
    expect(queries[0]).not.toContain("c0:3e");
    expect(queries[0]).not.toContain("Neighbour");
    // Neighbour SSIDs never shown either.
    expect(r.message).not.toContain("NeighbourOne");
    expect(ran.some((c: string) => c.includes("wlan show interfaces"))).toBe(true);
    expect(ran.some((c: string) => c.includes("wlan show networks"))).toBe(true);
  });

  it("graphics driver latest: local card + online latest with source, query is card model only", async () => {
    const { execFile } = mockExec();
    const queries: string[] = [];
    const webSearch = async (q: string) => {
      queries.push(q);
      return {
        ok: true,
        answer: "The latest NVIDIA driver for the GeForce GTX 1650 is version 566.36, released in December 2024.",
        sourceName: "nvidia.com",
        sourceUrl: "https://www.nvidia.com/drivers",
      };
    };
    const r = await pcTerminal.runPcTask(
      "Check my graphics card driver on my PC, search online for the latest driver and tell me if mine is old",
      { platform: "win32", execFile, webSearch });
    expect(r.ok).toBe(true);
    expect(r.message).toContain("GTX 1650");
    expect(r.message).toContain("31.0.15.3623");
    expect(r.message).toContain("566.36");
    expect(r.message).toContain("Source: nvidia.com");
    expect(queries[0]).toContain("GTX 1650");
    expect(queries[0]).toContain("latest driver");
  });

  it("online half fails: partial said plainly, never claimed done", async () => {
    const { execFile } = mockExec();
    const webSearch = async () => ({ ok: false, answer: "I searched but could not find a clear answer." });
    const r = await pcTerminal.runPcTask(PROMPT, { platform: "win32", execFile, webSearch });
    expect(r.ok).toBe(false);
    expect(r.partial).toBe(true);
    expect(r.message).toContain("91%");
    expect(r.message).toMatch(/online part could not be done/i);
    expect(r.message).toMatch(/not complete/i);
    expect(r.verification.verified).toBe(false);
  });

  it("no backend search wired: still honest partial, not done", async () => {
    const { execFile } = mockExec();
    const r = await pcTerminal.runPcTask(PROMPT, { platform: "win32", execFile });
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/online part could not be done/i);
  });

  it("plain local ask does not search online", async () => {
    const { execFile } = mockExec();
    let searched = 0;
    const webSearch = async () => { searched += 1; return null; };
    const r = await pcTerminal.runPcTask(
      "Mere Wi-Fi ka signal kitna strong hai aur konsay channel par hai, batao",
      { platform: "win32", execFile, webSearch });
    expect(r.ok).toBe(true);
    expect(searched).toBe(0);
    expect(pcTerminal.wantsOnlinePart(PROMPT)).toBe(true);
    expect(pcTerminal.wantsOnlinePart("mera wifi channel konsa hai")).toBe(false);
  });

  it("executor passes host webSearch into the terminal task", async () => {
    const { execFile } = mockExec();
    const webSearch = async () => ({
      ok: true,
      answer: "Channels 1, 6 and 11 are the non-overlapping 2.4 GHz channels used to avoid interference.",
      sourceName: "example.com",
      sourceUrl: "https://example.com/wifi-channels",
    });
    const r = await execute.executePlan(
      { kind: "pc-terminal", request: PROMPT, target: PROMPT },
      { platform: "win32", execFile, home: "/tmp", webSearch });
    expect(r.ok).toBe(true);
    expect(r.message).toContain("Online check:");
    expect(r.message).toContain("Source:");
  });
});
