/**
 * MCP-style tool manifest (spec 3.6): the machine-readable contract
 * an AI agent uses to drive the Kelik engine. The shape follows the
 * Model Context Protocol tools/list convention (name, description,
 * inputSchema) so MCP hosts can register these tools directly; the
 * same operations exist as CLI commands and as the JS API in
 * engine/index.ts.
 */
import { COMPILER_VERSION } from "../grammar.js";
import { PAGE_KINDS, TONES } from "./brief.js";
import { PACK_IDS } from "./packs.js";
const BRIEF_SCHEMA = {
    type: "object",
    required: ["name", "type"],
    properties: {
        name: { type: "string", description: "Business display name" },
        type: { type: "string", enum: PACK_IDS, description: "Industry pack" },
        tagline: { type: "string" },
        description: { type: "string" },
        location: {
            type: "object",
            properties: {
                city: { type: "string" },
                areas: { type: "array", items: { type: "string" } },
                address: { type: "string" },
            },
        },
        contact: {
            type: "object",
            properties: {
                phone: { type: "string" },
                whatsapp: { type: "string", description: "Include the country code, e.g. +44 7700 900123" },
                email: { type: "string" },
            },
        },
        services: {
            type: "array",
            items: {
                type: "object",
                required: ["name"],
                properties: {
                    name: { type: "string" },
                    description: { type: "string" },
                    price: { type: "string", description: "Exact display price from the business; never invent one" },
                    duration: { type: "string" },
                },
            },
        },
        hours: { type: "string", description: "schema.org shorthand, e.g. Mo-Sa 08:00-20:00" },
        hoursText: { type: "string" },
        photos: {
            type: "array",
            items: {
                type: "object",
                required: ["src", "alt"],
                properties: { src: { type: "string" }, alt: { type: "string" }, caption: { type: "string" } },
            },
        },
        reviews: {
            type: "array",
            items: {
                type: "object",
                required: ["author", "text"],
                properties: {
                    author: { type: "string" },
                    text: { type: "string" },
                    rating: { type: "number", minimum: 1, maximum: 5 },
                    source: { type: "string" },
                },
            },
        },
        brand: {
            type: "object",
            properties: {
                primary: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" },
                accent: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" },
                background: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" },
                ink: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" },
                logo: { type: "string" },
            },
        },
        pages: { type: "array", items: { type: "string", enum: [...PAGE_KINDS] } },
        tone: { type: "string", enum: [...TONES] },
        form: {
            type: "object",
            properties: {
                action: { type: "string", description: '"web3forms" or an https endpoint' },
                web3formsKey: { type: "string" },
                subject: { type: "string" },
            },
        },
        analytics: { type: "string", pattern: "^G-[A-Za-z0-9]+$" },
        domain: { type: "string", description: "Site origin, e.g. https://example.co.uk" },
        socials: {
            type: "object",
            properties: { facebook: { type: "string" }, instagram: { type: "string" } },
        },
        established: { type: "string" },
        priceRange: { type: "string" },
    },
};
/** Build the MCP-style manifest for the engine's agent tools. */
export function buildToolManifest() {
    return {
        name: "kelik-engine",
        version: COMPILER_VERSION,
        description: "Kelik AI Website Generation Engine: turn a structured business brief into a complete, verified, QA-checked website. The compiler is deterministic; agents write briefs and drive the loop.",
        loop: [
            "1. Write brief.json (business facts only — never invent prices or reviews)",
            "2. kelik_brief_validate — fix every error diagnostic",
            "3. kelik_generate — produce the Kelik project",
            "4. kelik_repair — apply compiler machine fixes until clean",
            "5. kelik_qa — static + visual QA; fix failures, read TODO.md with the owner",
            "6. kelik_deploy — publish (Vercel or GitHub Pages)",
            "7. kelik_verify — confirm the live pages match their proof records",
        ],
        tools: [
            {
                name: "kelik_brief_validate",
                description: "Validate a business brief JSON. Returns structured KB diagnostics addressed by JSON path.",
                cli: "kelik brief validate <brief.json> [--json]",
                inputSchema: {
                    type: "object",
                    required: ["brief"],
                    properties: { brief: BRIEF_SCHEMA },
                },
            },
            {
                name: "kelik_generate",
                description: "Generate a complete multi-page Kelik project from a brief: layout, tokens, classes, working form, LocalBusiness schema, sitemap/robots and a TODO report for missing facts. Deterministic: same brief → byte-identical project.",
                cli: "kelik generate --brief <brief.json> --out <dir> [--force] [--json]",
                inputSchema: {
                    type: "object",
                    required: ["brief", "outDir"],
                    properties: {
                        brief: BRIEF_SCHEMA,
                        outDir: { type: "string" },
                        force: { type: "boolean", description: "Overwrite a non-empty output directory" },
                    },
                },
            },
            {
                name: "kelik_repair",
                description: "Compile a Kelik project, apply the compiler's machine fixes automatically and recompile until clean or no fixable diagnostics remain. Returns a per-iteration log.",
                cli: "kelik repair [dir] [--max-iterations N] [--dry-run] [--json]",
                inputSchema: {
                    type: "object",
                    required: ["dir"],
                    properties: {
                        dir: { type: "string" },
                        maxIterations: { type: "number", minimum: 1, maximum: 32 },
                        dryRun: { type: "boolean" },
                    },
                },
            },
            {
                name: "kelik_qa",
                description: "Run deterministic QA: compile, proof verification, SEO basics, alt text, internal links, form deliverability, contrast, plus headless-browser overflow/tap-target/broken-image/console checks with screenshots at 1300px and 390px.",
                cli: "kelik qa [dir] [--out <qa-dir>] [--no-browser] [--json]",
                inputSchema: {
                    type: "object",
                    required: ["dir"],
                    properties: {
                        dir: { type: "string" },
                        outDir: { type: "string" },
                        browser: { type: "boolean" },
                    },
                },
            },
            {
                name: "kelik_verify",
                description: "Verify an emitted HTML file against its embedded Kelik proof record (tamper-evident claims).",
                cli: "kelik verify <file.html> [--json]",
                inputSchema: {
                    type: "object",
                    required: ["file"],
                    properties: { file: { type: "string" } },
                },
            },
            {
                name: "kelik_deploy",
                description: "Build and deploy a Kelik project. Vercel: uses the Vercel CLI when installed (never handles tokens). GitHub Pages: writes the Actions workflow. Returns the exact steps either way.",
                cli: "kelik deploy --target vercel|github-pages [dir] [--dry-run] [--json]",
                inputSchema: {
                    type: "object",
                    required: ["dir", "target"],
                    properties: {
                        dir: { type: "string" },
                        target: { type: "string", enum: ["vercel", "github-pages"] },
                        dryRun: { type: "boolean" },
                    },
                },
            },
        ],
    };
}
//# sourceMappingURL=manifest.js.map