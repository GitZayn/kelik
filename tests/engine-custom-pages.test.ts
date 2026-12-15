import { describe, expect, it } from "vitest";
import { generateSite } from "../src/engine/generate.js";
import { buildProject } from "../src/engine/project-io.js";

const brief = {
  name: "Apex Driving Academy",
  type: "driving-school",
  description: "Driving lessons across Manchester.",
  location: { city: "Manchester", areas: ["Salford", "Didsbury"] },
  contact: { phone: "0161 555 0189", email: "hello@apex.example.co.uk", address: "125 Oxford Road, Manchester, M1 7DU" },
  hero: { headline: "Learn to Drive. Gain Confidence.", subtext: "Lessons around your schedule.", primaryCta: "Book Your First Lesson", secondaryCta: "Explore Our Courses", secondaryHref: "lessons.html" },
  trustItems: ["Friendly & Patient Teaching*"],
  whyItems: ["Transparent Pricing"],
  steps: [{ title: "Choose Your Lesson", text: "Pick a lesson." }],
  pricingPlans: [{ name: "10-Hour Package", price: "£350", popular: true }],
  faqs: [{ question: "How do I book?", answer: "Call us." }],
  finalCta: { headline: "Your Driving Journey Starts Here.", cta: "Book Your First Lesson" },
  imagery: { subjects: ["Driving lesson in Manchester"] },
  services: [{ name: "Automatic Driving Lessons", description: "Clutch-free.", price: "£72" }],
  pages: [
    { slug: "home", label: "Home" },
    { slug: "automatic-driving-lessons", label: "Automatic Driving Lessons", service: "Automatic Driving Lessons" },
    { slug: "privacy-policy", label: "Privacy Policy", nav: false },
    { slug: "contact", label: "Contact Us" },
  ],
  brand: { primary: "#101D35", secondary: "#2878FF", accent: "#FF9B45", background: "#FFFFFF", light: "#F4F7FC", text: "#202B3C" },
  typography: { heading: "Manrope", body: "Inter" },
  domain: "https://apex.example.co.uk",
};

describe("custom pages brief", () => {
  it("generates custom + legal + 404 pages with palette, sections, imagery", () => {
    const result = generateSite(brief);
    expect(result.ok).toBe(true);
    const paths = result.pages.map((p) => p.path);
    expect(paths).toContain("automatic-driving-lessons.html");
    expect(paths).toContain("privacy-policy.html");
    expect(paths).toContain("404.html");
    const home = result.files["index.kelik"] ?? "";
    expect(home).toContain("Learn to Drive. Gain Confidence.");
    expect(home).toContain("Friendly & Patient Teaching*");
    expect(home).toContain("How it works");
    expect(home).toContain("Most popular");
    expect(home).toContain("How do I book?");
    expect(home).toContain("CANONICAL");
    expect(result.files["assets/generated-1.svg"]).toContain("<svg");
    const layout = result.files["layouts/main.kelik"] ?? "";
    expect(layout).toContain("0161 555 0189");
    expect(layout).toContain("125 Oxford Road");
    expect(layout).toContain("Manrope");
    expect(result.files["styles.kelik"]).toContain("#F4F7FC");
    expect(result.files["kelik.json"]).toContain("#2878FF");
    expect(result.files["sitemap.xml"]).not.toContain("404");
  });

  it("builds HTML with OG tags and rich form fields", () => {
    const result = generateSite(brief);
    const build = buildProject(result.files);
    const home = build.pages.find((p) => p.path === "index.html")?.result.output ?? "";
    expect(home).toContain('property="og:title"');
    expect(home).toContain("#FF9B45");
    const contact = build.pages.find((p) => p.path === "contact.html")?.result.output ?? "";
    expect(contact).toContain("Postcode");
    expect(contact).toContain("Lesson Type");
    expect(contact).toContain("Preferred Time");
    expect(contact).toContain('type="time"');
  });
});
