import { describe, expect, it } from "vitest";
import {
  alreadyKnown, canSend, draftMessage, emptyLeadsMemory, formatLeadsReport,
  leadsPlan, parseLeadsCommand, qualifyLead, recordLead, runLeadsResearch,
  setLeadStatus, type LeadCandidate, type LeadsRequest,
} from "../src/agent/leads-research.js";

const NOW = new Date("2026-12-16T10:00:00").getTime();
const req: LeadsRequest = { trade: "driving schools", area: "Leeds", count: 4, lane: "either", language: "en" };

const noSite = (over: Partial<LeadCandidate> = {}): LeadCandidate => ({
  name: "Bright Wheels Driving", town: "Leeds", phone: "07123 456789",
  websiteClass: "none", whatsappEvidence: "own-social", ...over,
});
const flawed = (over: Partial<LeadCandidate> = {}): LeadCandidate => ({
  name: "Old Town Cafe", town: "Leeds", phone: "0113 496 0000", email: "hello@oldtowncafe.example",
  websiteUrl: "https://oldtowncafe.example", websiteClass: "real",
  whatsappEvidence: "none", flaws: ["missing-phone-or-prices"], liveCheckedAt: NOW, ...over,
});

describe("leads command parsing", () => {
  it("parses English and Roman Urdu asks, refuses non-leads text", () => {
    expect(parseLeadsCommand("find me 4 driving school leads in Leeds with no website"))
      .toMatchObject({ count: 4, area: "leeds", lane: "whatsapp" });
    expect(parseLeadsCommand("Leeds mein driving schools ke leads dhundo, website na ho"))
      .toMatchObject({ area: "leeds", lane: "whatsapp", language: "roman-urdu" });
    expect(parseLeadsCommand("research cafes in York whose websites are broken"))
      .toMatchObject({ area: "york", lane: "flaws" });
    expect(parseLeadsCommand("play pasoori song")).toBeNull();
    expect(leadsPlan(req).join(" ")).toContain("Nothing sends without your approval");
  });
});

describe("eligibility gates", () => {
  it("WhatsApp needs positive evidence — mobile alone and directory badge fail", () => {
    expect(qualifyLead(noSite(), req, emptyLeadsMemory(), NOW)).toHaveProperty("lead");
    expect(qualifyLead(noSite({ whatsappEvidence: "none" }), req, emptyLeadsMemory(), NOW))
      .toEqual({ excluded: "whatsapp-unverified" });
    expect(qualifyLead(noSite({ whatsappEvidence: "directory-badge" }), req, emptyLeadsMemory(), NOW))
      .toEqual({ excluded: "whatsapp-unverified" });
    expect(qualifyLead(noSite({ phone: "0113 496 0000" }), req, emptyLeadsMemory(), NOW))
      .toEqual({ excluded: "landline-or-non-mobile" });
  });

  it("booking/builder presence is never pitched as no website", () => {
    const r = qualifyLead(noSite({ websiteClass: "booking-or-builder" }),
      { ...req, lane: "whatsapp" }, emptyLeadsMemory(), NOW);
    expect(r).toEqual({ excluded: "has-website" });
  });

  it("major flaw must be live-checked today; minor-only skips", () => {
    expect(qualifyLead(flawed(), req, emptyLeadsMemory(), NOW)).toHaveProperty("lead");
    expect(qualifyLead(flawed({ liveCheckedAt: NOW - 24 * 3600_000 }), req, emptyLeadsMemory(), NOW))
      .toEqual({ excluded: "flaw-not-live-checked-today" });
    expect(qualifyLead(flawed({ flaws: [], minorOnly: true }), req, emptyLeadsMemory(), NOW))
      .toEqual({ excluded: "no-major-flaw" });
    expect(qualifyLead(flawed({ identityMatches: false }), req, emptyLeadsMemory(), NOW))
      .toEqual({ excluded: "identity-mismatch" });
    expect(qualifyLead(flawed({ isCompetitor: true }), req, emptyLeadsMemory(), NOW))
      .toEqual({ excluded: "competitor" });
  });

  it("drafts stay short; email-lane drafts carry no price", () => {
    const wa = draftMessage({ candidate: noSite(), lane: "whatsapp" }, { fromPrice: "£250" });
    expect(wa).toContain("Websites from £250");
    expect(wa.split("\n").length).toBeLessThanOrEqual(2);
    const em = draftMessage({ candidate: flawed(), lane: "flaws" }, { fromPrice: "£250" });
    expect(em).not.toContain("£");
  });
});

describe("dedupe memory and approval gate", () => {
  it("given/rejected/replied leads never come back, even relisted", () => {
    const first = qualifyLead(noSite(), req, emptyLeadsMemory(), NOW);
    if (!("lead" in first)) throw new Error("expected lead");
    let memory = recordLead(emptyLeadsMemory(), first.lead, "given", NOW);
    // Same number, different formatting and name spelling:
    const relisted = noSite({ name: "Bright Wheels", phone: "+44 7123 456789" });
    expect(alreadyKnown(memory, relisted)).not.toBeNull();
    expect(qualifyLead(relisted, req, memory, NOW)).toEqual({ excluded: "already-known" });
    memory = setLeadStatus(memory, "Bright Wheels Driving", "rejected", NOW);
    expect(qualifyLead(noSite(), req, memory, NOW)).toEqual({ excluded: "already-known" });
  });

  it("nothing is sendable until that exact lead is approved", () => {
    const first = qualifyLead(noSite(), req, emptyLeadsMemory(), NOW);
    if (!("lead" in first)) throw new Error("expected lead");
    let memory = recordLead(emptyLeadsMemory(), first.lead, "given", NOW);
    expect(canSend(memory, first.lead)).toBe(false);
    memory = setLeadStatus(memory, first.lead.candidate.name, "approved", NOW);
    expect(canSend(memory, first.lead)).toBe(true);
  });
});

describe("pipeline", () => {
  it("searches, live-checks, gates, records given, reports counts", async () => {
    const pool = [
      noSite(),
      noSite({ name: "Badge Only Motors", phone: "07222 111222", whatsappEvidence: "directory-badge" }),
      flawed(),
      noSite(), // duplicate in same run
    ];
    const { report, memory } = await runLeadsResearch(req, emptyLeadsMemory(), {
      search: async () => pool,
      liveCheck: async (c) => c,
    }, NOW);
    expect(report.researched).toBe(4);
    expect(report.leads).toHaveLength(2);
    expect(report.excluded["whatsapp-unverified"]).toBe(1);
    expect(report.excluded["already-known"]).toBe(1);
    expect(report.shortfall).toBe(2);
    expect(memory.records).toHaveLength(2);
    const text = formatLeadsReport(report);
    expect(text).toContain("Nothing has been sent");
    expect(text).toContain("07123 456789");
  });
});
