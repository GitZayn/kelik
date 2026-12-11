/**
 * Kelik Plugin SDK — `kelik create-extension` scaffold (spec 3.15).
 *
 * Scaffolds a working testimonials extension a beginner can run
 * immediately: a manifest declaring a typed `reviews` table and
 * read permission, a component that BINDs the table, sample test
 * settings, and a README that walks through test → install →
 * publish. The scaffold passes `kelik extension test` out of the
 * box — the first thing a new author sees is green.
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { SPEC_VERSION } from "../grammar.js";
import { RegistryError } from "../registry.js";
const SLUG = /^[a-z][a-z0-9-]*$/;
function pascal(slug) {
    return slug.split("-").map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join("");
}
export function scaffoldExtension(name, parentDir = ".", options = {}) {
    if (!SLUG.test(name)) {
        throw new RegistryError("KL3151", `Extension name "${name}" must be a lowercase slug such as "my-plugin" (letters, digits, hyphens).`);
    }
    const dir = path.resolve(parentDir, name);
    if (existsSync(dir) && !options.force) {
        throw new RegistryError("KL3151", `${dir} already exists — pass --force to scaffold into it anyway, or pick another name.`);
    }
    const component = `${pascal(name)}Testimonials`;
    const files = {
        "kelik-extension.json": `${JSON.stringify({
            manifestVersion: 1,
            name,
            version: "1.0.0",
            author: "Your name",
            description: "Customer testimonials from a typed reviews table, with a heading owners can edit in Studio.",
            category: "Trust",
            minKelik: SPEC_VERSION,
            license: "MIT",
            components: [
                { name: component, file: "components/testimonials.kelik", description: "Testimonial cards bound to the reviews table." },
            ],
            settings: [
                {
                    name: "heading",
                    component,
                    prop: "heading",
                    label: "Section heading",
                    type: "TEXT",
                    default: "What customers say",
                    help: "Shown above the testimonial cards.",
                },
                {
                    name: "show-ratings",
                    component,
                    prop: "showRatings",
                    label: "Show star ratings",
                    type: "BOOL",
                    default: "TRUE",
                },
            ],
            data: [
                {
                    table: "reviews",
                    fields: [
                        { name: "author", type: "TEXT", required: true },
                        { name: "quote", type: "TEXT", required: true },
                        { name: "rating", type: "NUMBER" },
                    ],
                    seed: [
                        { author: "Priya", quote: "Booked on Monday, seen on Wednesday. Brilliant service.", rating: "5" },
                        { author: "Marcus", quote: "Clear prices, no surprises, and the work was spotless.", rating: "5" },
                    ],
                },
            ],
            permissions: {
                data: { read: ["reviews"], write: [] },
                forms: { destinations: [] },
                liveData: false,
                externalLinks: [],
                externalMedia: [],
                effects: { particles: 0 },
                budgets: { maxDeltaBytes: 25000, maxExternalRequests: 0 },
            },
        }, null, 2)}\n`,
        "components/testimonials.kelik": `// ${name} — testimonials bound to the typed "reviews" table.
// The table schema and read permission are declared in
// kelik-extension.json; Kelik checks this component stays
// inside that declaration before anyone can install it.
COMPONENT "${component}"
    PROP "heading" TEXT "What customers say"
    PROP "showRatings" TEXT "TRUE"
    SECTION
        H2 "{{heading}}"
        BIND "reviews"
            TEMPLATE
                DIV
                    P "{quote}"
                    P "{author} — {rating}/5"
                END
            END TEMPLATE
            EMPTY "Reviews coming soon."
        END BIND
    END
END COMPONENT
`,
        "test/settings.json": `${JSON.stringify({ heading: "What our customers say", "show-ratings": "TRUE" }, null, 2)}\n`,
        "README.md": `# ${name}

A Kelik extension: customer testimonials from a typed
\`reviews\` table. Built with the Kelik Plugin SDK — declarative
components only, verified before install, incapable of breaking
a site.

## Files

- \`kelik-extension.json\` — the manifest: identity, settings,
  the data schema, and the permissions declaration (what this
  extension touches, in plain words owners approve).
- \`components/testimonials.kelik\` — the component owners add
  to pages with \`USE "${component}"\`.
- \`test/settings.json\` — sample setting values the test
  harness uses.

## Develop

\`\`\`
kelik extension test .
\`\`\`

Runs the full gauntlet: manifest checks, the permission audit,
a compiled test page, proof verification, accessibility,
budgets, and hostile-input fuzzing of every setting. Fix what
it reports — each diagnostic names the file and the fix.

## Try it in a site

\`\`\`
kelik extension pack .          # writes ${name}-1.0.0.zip
\`\`\`

In Kelik Studio open **Extensions → Community plugins**, upload
the zip, read the permissions screen, and install. Add the
block to a page, edit the heading in settings, publish.

## Publish

Submit the package to the Kelik extensions registry by pull
request (see docs/PLUGINS.md in the kelik package). CI runs
\`kelik extension test\` on every submission; passing earns the
Verified badge. Bump \`version\` in the manifest for every
published change — installed sites pin your content hash, so a
changed package under the same version is refused.
`,
    };
    const written = [];
    for (const [rel, content] of Object.entries(files)) {
        const absolute = path.join(dir, rel);
        mkdirSync(path.dirname(absolute), { recursive: true });
        writeFileSync(absolute, content, "utf8");
        written.push(rel);
    }
    return { dir, name, files: written };
}
//# sourceMappingURL=scaffold.js.map