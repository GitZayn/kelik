/**
 * Design-plan rendering (part B): the generator must actually LOOK
 * different per layout archetype — rich hero variants, card/band/
 * testimonial/pricing styles from shape+composition, imagery
 * treatment, subtle motion — while keeping the Apex checklist
 * features and a mobile-clean 390px layout.
 */
import { describe, expect, it } from "vitest";
import { generateSite } from "../src/engine/generate.js";
import { buildProject } from "../src/engine/project-io.js";

function brief(name: string, type: string, extra: Record<string, unknown> = {}) {
  return {
    name,
    type,
    location: { city: "Leeds", areas: ["Headingley", "Roundhay", "Chapel Allerton", "Horsforth"] },
    contact: {
      phone: "0113 496 0000",
      email: "hi@example.co.uk",
      whatsapp: "07700 900123",
      address: "1 High Street, Leeds",
    },
    services: [
      { name: "Core service", description: "The main thing we do, done properly.", price: "£50", duration: "1 hour" },
      { name: "Premium service", description: "Our best work.", price: "£120" },
      { name: "Starter service", description: "A gentle start.", price: "£30" },
    ],
    reviews: [
      { author: "Sam", text: "Brilliant from start to finish.", rating: 5, source: "Google" },
      { author: "Jo", text: "Would recommend to anyone.", rating: 5 },
    ],
    pricingPlans: [
      { name: "Starter", price: "£30", details: "One session; Email support" },
      { name: "Popular plan", price: "£90", details: "Three sessions; Priority booking; Progress report", popular: true },
      { name: "Premium", price: "£150", details: "Five sessions; Everything included" },
    ],
    trustItems: ["Fully insured", "Local and friendly", "Clear pricing"],
    hoursText: "Mon-Sat 8am-7pm",
    established: "2016",
    ...extra,
  };
}

const SPLIT = brief("City Driving School", "driving-school", {
  tagline: "Manual and automatic lessons",
  description: "Local instructor, manual and automatic, all ages welcome.",
});
const FULLBLEED = brief("FastPass Intensive Driving", "driving-school", {
  tagline: "Intensive crash course, pass fast",
  description: "Intensive driving courses and crash courses to pass fast, motorway and advanced driving.",
});
const EDITORIAL = brief("Calm Wheels Driving", "driving-school", {
  tagline: "Patient lessons for nervous learners",
  description: "Calm, patient driving lessons for nervous and anxious learners who want confidence.",
});
const MAGAZINE = brief("Young Drivers Academy", "driving-school", {
  tagline: "Automatic only, electric car",
  description: "Automatic only lessons in an electric car for young drivers and first car freedom, student discount.",
});
const MINIMAL = brief("Clean Beauty Studio", "salon", {
  tagline: "Natural organic minimal",
  description: "Minimal natural organic clean beauty, vegan, curly hair and scalp care.",
});
const STORY = brief("Nonna's Kitchen", "restaurant", {
  tagline: "Family run, homemade",
  description: "Family-run, homemade authentic recipes, local produce since 1998, grandmother's recipes.",
});

function built(input: ReturnType<typeof brief>) {
  const result = generateSite(input);
  expect(result.ok).toBe(true);
  const build = buildProject(result.files);
  const errors = build.pages.flatMap((p) =>
    (p.result.diagnostics ?? []).filter((d) => d.severity === "error")
      .map((d) => `${p.path}: ${d.code} ${d.message}`));
  expect(errors).toEqual([]);
  expect(build.ok).toBe(true);
  const home = build.pages.find((p) => p.path === "index.html")?.result.output ?? "";
  return { result, build, home, index: result.files["index.kelik"] ?? "", styles: result.files["styles.kelik"] ?? "" };
}

describe("hero variants render differently", () => {
  it("split hero: photo column, honest stats, icon cards, cover imagery", () => {
    const { result, home, index, styles } = built(SPLIT);
    expect(result.design?.layout.hero).toBe("split");
    expect(index).toContain('RATIOS "6fr,5fr"');
    expect(index).toContain('CLASS "stat-strip"');
    expect(index).toContain("5.0/5"); // from the two real reviews
    expect(index).toContain('ASPECT "4/5"');
    expect(home).toContain("object-fit:cover");
    expect(home).toContain("aspect-ratio:4/5");
    expect(home).toContain("<svg"); // inline SVG icon chips
    expect(styles).toContain('CLASS "card"');
    expect(styles).toContain("TRANSITION");
    expect(styles).toContain('CLASS "section-alt"');
  });

  it("full-bleed hero: dark image band, overlay, no dead gradient", () => {
    const { result, index } = built(FULLBLEED);
    expect(result.design?.layout.hero).toBe("full-bleed");
    expect(index).toContain("BACKGROUNDIMAGE");
    expect(index).toContain("OVERLAY");
    expect(index).toContain("BGALT");
    expect(index).toContain('CLASS "stat-strip-dark"');
    expect(index).not.toContain("EFFECT GRADIENT");
    expect(index).toContain("EFFECT PARALLAX");
  });

  it("editorial hero: centred serif, arch frame, quote testimonials", () => {
    const { result, index, styles } = built(EDITORIAL);
    expect(result.design?.layout.hero).toBe("editorial");
    expect(result.design?.layout.shape).toBe("arch");
    expect(index).toContain('CLASS "hero-editorial"');
    expect(index).toContain('ALIGN "center"');
    expect(styles).toContain("999px 999px"); // arch-crop frame
    expect(index).toContain('CLASS "review-quote"');
  });

  it("magazine hero: offset collage, uppercase masthead, steps first", () => {
    const { result, index } = built(MAGAZINE);
    expect(result.design?.layout.hero).toBe("magazine");
    expect(result.design?.layout.composition).toBe("steps-first");
    expect(index).toContain('RATIOS "7fr,5fr"');
    expect(index).toContain('CLASS "magazine-offset"');
    expect(result.files["layouts/main.kelik"]).toContain('TRANSFORM "uppercase"');
    expect(index.indexOf("How it works")).toBeLessThan(index.indexOf("Core service"));
  });

  it("minimal hero: quiet centred, small image, flat frame", () => {
    const { result, index, styles } = built(MINIMAL);
    expect(result.design?.layout.hero).toBe("minimal");
    expect(index).toContain('MAXWIDTH "560px"');
    expect(styles).toContain('SHADOW "none"');
  });

  it("four driving archetypes produce four different home pages", () => {
    const homes = [SPLIT, FULLBLEED, EDITORIAL, MAGAZINE].map((b) => built(b).index);
    expect(new Set(homes).size).toBe(4);
    const styles = [SPLIT, FULLBLEED, EDITORIAL, MAGAZINE].map((b) => built(b).styles);
    expect(new Set(styles).size).toBe(4);
  });
});

describe("shape, imagery and composition are consumed", () => {
  it("sharp shape: accent-topped cards; arch shape: soft cards", () => {
    expect(built(FULLBLEED).styles).toContain("BORDERTOP");
    expect(built(EDITORIAL).styles).toContain('CLASS "review-quote"');
  });

  it("imagery subjects drive generated artwork when no photos supplied", () => {
    const { result, index } = built(FULLBLEED);
    expect(result.files["assets/generated-1.svg"]).toContain("<svg");
    expect(index).toContain("tuition car on open road at sunset");
    expect(result.todos.some((t) => t.id === "imagery-generated")).toBe(true);
  });

  it("story-first composition tells the story before selling", () => {
    const story = built(STORY);
    expect(story.result.design?.layout.composition).toBe("story-first");
    expect(story.index.indexOf("About Nonna's Kitchen"))
      .toBeLessThan(story.index.indexOf("Core service"));
    const offer = built(SPLIT);
    expect(offer.index.indexOf("Core service"))
      .toBeLessThan(offer.index.indexOf("About City Driving School"));
  });

  it("alternating bands, pricing highlight, FAQ card, CTA and footer", () => {
    const { index, styles, result } = built(SPLIT);
    const sections = index.match(/CLASS "section(-alt)?"/g) ?? [];
    const alt = sections.filter((s) => s.includes("section-alt")).length;
    expect(alt).toBeGreaterThanOrEqual(2);
    expect(alt).toBeLessThan(sections.length);
    expect(index).toContain('CLASS "price-popular"');
    expect(index).toContain("Most popular");
    expect(index).toContain('CLASS "faq-card"');
    expect(styles).toContain('CLASS "cta-band"');
    expect(styles).toContain("linear-gradient");
    expect(result.files["partials/cta.kelik"]).toContain('CLASS "cta-band"');
    expect(result.files["layouts/main.kelik"]).toContain('CLASS "footer-bottom"');
  });
});

describe("mobile-clean guards (390px)", () => {
  it("fluid H1, small padding, offset/popular resets, no fixed wide boxes", () => {
    const { result, index, styles } = built(MAGAZINE);
    expect(result.files["layouts/main.kelik"]).toMatch(/SIZE "clamp\(\d+px,[\d.]+vw,\d+px\)"/);
    expect(index).toContain("PADDINGSMALL");
    expect(styles).toMatch(/CLASS "magazine-offset"[\s\S]*?MOBILE[\s\S]*?WIDTH "100%"/);
    expect(styles).toMatch(/CLASS "price-popular"[\s\S]*?MOBILE[\s\S]*?MARGINTOP "0"/);
    expect(styles).not.toMatch(/\n\s+WIDTH "[4-9]\d\dpx"/);
    expect(index).toContain('ASPECTSMALL "4/3"');
  });
});

describe("Apex checklist brief (12 pages)", () => {
  const apex = {
    name: "Apex Driving Academy",
    type: "driving-school",
    tagline: "Your Journey. Your Freedom. Your Success.",
    description: "Professional, friendly driving lessons across Manchester.",
    location: { city: "Manchester", areas: ["Salford", "Trafford", "Didsbury", "Stockport"] },
    contact: { phone: "0161 555 0189", email: "hello@apex.example.co.uk", address: "125 Oxford Road, Manchester, M1 7DU" },
    hero: {
      headline: "Learn to Drive. Gain Confidence.",
      subtext: "Lessons around your schedule.",
      primaryCta: "Book Your First Lesson",
      secondaryCta: "Explore Our Courses",
      secondaryHref: "lessons.html",
    },
    trustItems: ["Friendly & Patient Teaching*"],
    whyItems: ["Transparent Pricing"],
    steps: [{ title: "Choose Your Lesson", text: "Pick a lesson." }],
    pricingPlans: [{ name: "10-Hour Package", price: "£350", popular: true }],
    faqs: [{ question: "How do I book?", answer: "Call us." }],
    finalCta: { headline: "Your Driving Journey Starts Here.", cta: "Book Your First Lesson" },
    imagery: { subjects: ["Driving lesson in Manchester"] },
    services: [
      { name: "Automatic Driving Lessons", description: "Clutch-free.", price: "£72" },
      { name: "Manual Driving Lessons", description: "Dual-control car.", price: "£38" },
      { name: "Intensive Driving Courses", description: "Pass sooner.", price: "From £499" },
      { name: "Refresher Driving Lessons", description: "Rebuild confidence.", price: "£45" },
    ],
    pages: [
      { slug: "home", label: "Home" },
      { slug: "services", label: "Lessons" },
      { slug: "prices", label: "Prices" },
      { slug: "about", label: "About" },
      { slug: "contact", label: "Contact Us" },
      { slug: "automatic-driving-lessons", label: "Automatic Driving Lessons", service: "Automatic Driving Lessons" },
      { slug: "manual-driving-lessons", label: "Manual Driving Lessons", service: "Manual Driving Lessons" },
      { slug: "intensive-driving-courses", label: "Intensive Driving Courses", service: "Intensive Driving Courses" },
      { slug: "refresher-driving-lessons", label: "Refresher Driving Lessons", service: "Refresher Driving Lessons" },
      { slug: "areas-covered", label: "Areas Covered" },
      { slug: "privacy-policy", label: "Privacy Policy", nav: false },
      { slug: "terms", label: "Terms", nav: false },
    ],
    brand: { primary: "#101D35", secondary: "#2878FF", accent: "#FF9B45", background: "#FFFFFF", light: "#F4F7FC", text: "#202B3C" },
    typography: { heading: "Manrope", body: "Inter" },
    domain: "https://apex.example.co.uk",
  };

  it("keeps every checklist feature and builds clean", () => {
    const result = generateSite(apex);
    expect(result.ok).toBe(true);
    const paths = result.pages.map((p) => p.path);
    expect(paths).toHaveLength(13); // 12 pages + 404
    for (const path of ["index.html", "lessons.html", "prices.html", "about.html", "contact.html",
      "automatic-driving-lessons.html", "areas-covered.html", "privacy-policy.html", "404.html"]) {
      expect(paths).toContain(path);
    }
    const home = result.files["index.kelik"] ?? "";
    expect(home).toContain("Learn to Drive. Gain Confidence.");
    expect(home).toContain("Friendly & Patient Teaching*");
    expect(home).toContain("How it works");
    expect(home).toContain("Most popular");
    expect(home).toContain("How do I book?");
    expect(home).toContain("CANONICAL");
    expect(result.files["assets/generated-1.svg"]).toContain("<svg");
    expect(result.files["layouts/main.kelik"]).toContain("0161 555 0189");
    expect(result.files["layouts/main.kelik"]).toContain("125 Oxford Road");
    expect(result.files["sitemap.xml"]).not.toContain("404");
    const build = buildProject(result.files);
    expect(build.ok).toBe(true);
    const homeHtml = build.pages.find((p) => p.path === "index.html")?.result.output ?? "";
    expect(homeHtml).toContain('property="og:title"');
    expect(homeHtml).toContain("#FF9B45");
    const contact = build.pages.find((p) => p.path === "contact.html")?.result.output ?? "";
    expect(contact).toContain("Postcode");
    expect(contact).toContain('type="time"');
  });
});
