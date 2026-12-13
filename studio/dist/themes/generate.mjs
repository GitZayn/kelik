#!/usr/bin/env node
/**
 * Generate the bundled Kelik theme artwork (studio/themes/*.svg).
 *
 * Six themes, two pieces each: a hero illustration and a detail
 * tile. Hand-drawn vector scenes in each theme's own palette —
 * no external images, no hotlinks, no invented photography.
 * Run: node studio/themes/generate.mjs
 */
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const svg = (w, h, title, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${title}">\n<title>${title}</title>\n${body}\n</svg>\n`;
const lines = (x, y, widths, gap, colour, h = 10, opacity = 0.55) =>
  widths.map((w, i) => `<rect x="${x}" y="${y + i * gap}" width="${w}" height="${h}" rx="${h / 2}" fill="${colour}" opacity="${opacity}"/>`).join("\n");

const ART = {
  /* ---------------- Editorial: magazine spread ---------------- */
  "editorial-hero": svg(1200, 900, "Editorial magazine spread with a burgundy cover portrait", `
<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FCFAF5"/><stop offset="1" stop-color="#F1EADF"/></linearGradient>
<linearGradient id="cov" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8E2735"/><stop offset="1" stop-color="#5E1420"/></linearGradient></defs>
<rect width="1200" height="900" fill="url(#bg)"/>
<circle cx="1050" cy="120" r="190" fill="#B7791F" opacity="0.14"/><circle cx="90" cy="820" r="150" fill="#7A1F2B" opacity="0.10"/>
<rect x="120" y="110" width="560" height="680" fill="#FFFFFF" stroke="#1F1B16" stroke-width="3"/>
<rect x="120" y="110" width="560" height="14" fill="#1F1B16"/>
<text x="400" y="215" text-anchor="middle" font-family="Georgia,serif" font-size="72" font-weight="700" letter-spacing="6" fill="#1F1B16">THE REVIEW</text>
<rect x="170" y="245" width="460" height="3" fill="#B7791F"/>
<text x="400" y="290" text-anchor="middle" font-family="Georgia,serif" font-size="24" letter-spacing="8" fill="#6B5D4F">EST. MMXXVI · WEEKLY</text>
<path d="M250 700 V470 a150 150 0 0 1 300 0 V700 Z" fill="url(#cov)"/>
<circle cx="400" cy="505" r="72" fill="#F1EADF"/><path d="M400 560 c-85 0-130 55-140 140 h280 c-10-85-55-140-140-140Z" fill="#B7791F"/>
<rect x="170" y="725" width="460" height="3" fill="#1F1B16"/>
${lines(170, 745, [300, 210], 26, "#6B5D4F", 9)}
<rect x="740" y="150" width="340" height="470" fill="#FCFAF5" stroke="#D8CBB2" stroke-width="2"/>
<rect x="775" y="190" width="120" height="16" fill="#7A1F2B"/>
${lines(775, 235, [270, 270, 200], 34, "#1F1B16", 13, 0.85)}
<rect x="775" y="360" width="270" height="3" fill="#B7791F"/>
${lines(775, 390, [270, 245, 270, 180, 255, 140], 30, "#6B5D4F", 9)}
<circle cx="1015" cy="700" r="86" fill="#B7791F"/><circle cx="1015" cy="700" r="86" fill="none" stroke="#7A1F2B" stroke-width="4" stroke-dasharray="3 9"/>
<text x="1015" y="688" text-anchor="middle" font-family="Georgia,serif" font-size="30" font-weight="700" fill="#FCFAF5">No.</text>
<text x="1015" y="735" text-anchor="middle" font-family="Georgia,serif" font-size="44" font-weight="700" fill="#FCFAF5">42</text>`),
  "editorial-detail": svg(800, 600, "Editorial detail: ruled columns and a gold initial", `
<rect width="800" height="600" fill="#FCFAF5"/>
<rect x="60" y="60" width="680" height="480" fill="none" stroke="#1F1B16" stroke-width="3"/>
<rect x="60" y="60" width="680" height="10" fill="#7A1F2B"/>
<text x="110" y="300" font-family="Georgia,serif" font-size="230" font-weight="700" fill="#7A1F2B">A</text>
${lines(300, 150, [360, 360, 300, 360, 240], 42, "#6B5D4F", 11)}
<rect x="110" y="430" width="580" height="3" fill="#B7791F"/>
${lines(110, 460, [420, 300], 30, "#1F1B16", 10, 0.7)}`),

  /* ---------------- Bold Commerce: shop pop ---------------- */
  "bold-commerce-hero": svg(1200, 900, "Bold Commerce shopping scene with bags and a price badge", `
<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#D64541"/><stop offset="1" stop-color="#6C3483"/></linearGradient></defs>
<rect width="1200" height="900" fill="url(#bg)"/>
<path d="M0 700 L1200 380 V900 H0 Z" fill="#2B1A24" opacity="0.28"/>
<circle cx="180" cy="170" r="110" fill="#FFF9F5" opacity="0.16"/><circle cx="1060" cy="760" r="170" fill="#FFF9F5" opacity="0.12"/>
<ellipse cx="600" cy="800" rx="430" ry="46" fill="#2B1A24" opacity="0.35"/>
<g><path d="M330 380 h300 l-28 400 h-244 Z" fill="#FFF9F5"/><path d="M405 380 a75 90 0 0 1 150 0" fill="none" stroke="#FFF9F5" stroke-width="26"/>
<circle cx="480" cy="560" r="86" fill="#D64541"/><text x="480" y="585" text-anchor="middle" font-family="Arial,sans-serif" font-size="72" font-weight="800" fill="#FFF9F5">%</text></g>
<g><path d="M650 460 h260 l-24 320 h-212 Z" fill="#FDEEE6"/><path d="M715 460 a65 78 0 0 1 130 0" fill="none" stroke="#FDEEE6" stroke-width="22"/>
<rect x="715" y="560" width="130" height="18" rx="9" fill="#6C3483"/><rect x="740" y="600" width="80" height="18" rx="9" fill="#D64541"/></g>
<g transform="rotate(-12 925 250)"><circle cx="925" cy="250" r="128" fill="#FFC53D"/><circle cx="925" cy="250" r="104" fill="none" stroke="#2B1A24" stroke-width="5" stroke-dasharray="4 12"/>
<text x="925" y="238" text-anchor="middle" font-family="Arial,sans-serif" font-size="44" font-weight="800" fill="#2B1A24">SALE</text>
<text x="925" y="305" text-anchor="middle" font-family="Arial,sans-serif" font-size="66" font-weight="800" fill="#D64541">-40%</text></g>
<rect x="120" y="120" width="210" height="58" rx="29" fill="#FFF9F5"/><text x="225" y="159" text-anchor="middle" font-family="Arial,sans-serif" font-size="28" font-weight="800" fill="#6C3483">NEW IN</text>
${[150, 1050, 240].map((x, i) => `<path d="M${x} ${560 + i * 90} l14 34 34 14 -34 14 -14 34 -14 -34 -34 -14 34 -14Z" fill="#FFC53D"/>`).join("\n")}`),
  "bold-commerce-detail": svg(800, 600, "Bold Commerce detail: product tiles and price pills", `
<rect width="800" height="600" fill="#FFF9F5"/>
${[0, 1, 2].map((i) => `<g><rect x="${60 + i * 240}" y="80" width="200" height="360" rx="28" fill="${["#D64541", "#6C3483", "#FFC53D"][i]}"/>
<circle cx="${160 + i * 240}" cy="220" r="58" fill="#FFF9F5" opacity="0.9"/>
<rect x="${100 + i * 240}" y="320" width="120" height="16" rx="8" fill="#FFF9F5"/><rect x="${120 + i * 240}" y="352" width="80" height="16" rx="8" fill="#FFF9F5" opacity="0.7"/></g>`).join("\n")}
<rect x="250" y="485" width="300" height="64" rx="32" fill="#2B1A24"/><text x="400" y="528" text-anchor="middle" font-family="Arial,sans-serif" font-size="30" font-weight="800" fill="#FFF9F5">SHOP NOW</text>`),

  /* ---------------- Minimal Portfolio: gallery ---------------- */
  "minimal-portfolio-hero": svg(1200, 900, "Minimal Portfolio gallery wall with framed work", `
<rect width="1200" height="900" fill="#FFFFFF"/>
<rect y="740" width="1200" height="160" fill="#F4F4F4"/><rect y="738" width="1200" height="3" fill="#111111"/>
<rect x="120" y="110" width="420" height="540" fill="#111111"/>
<circle cx="330" cy="330" r="118" fill="#E4572E"/><path d="M160 650 L330 430 L500 650 Z" fill="#FFFFFF"/>
<rect x="610" y="110" width="300" height="380" fill="none" stroke="#111111" stroke-width="6"/>
<path d="M610 400 C700 260 820 340 910 210 V490 H610 Z" fill="#F4F4F4"/><circle cx="815" cy="200" r="42" fill="#111111"/>
<rect x="610" y="545" width="300" height="105" fill="#E4572E"/>
${lines(645, 580, [190, 130], 30, "#FFFFFF", 12, 0.9)}
<rect x="970" y="110" width="130" height="540" fill="#F4F4F4"/><rect x="1015" y="180" width="40" height="400" fill="#111111"/>
<text x="120" y="820" font-family="Arial,sans-serif" font-size="30" letter-spacing="10" fill="#111111">SELECTED WORK</text>
<rect x="970" y="792" width="130" height="8" fill="#E4572E"/>`),
  "minimal-portfolio-detail": svg(800, 600, "Minimal Portfolio detail: offset frames", `
<rect width="800" height="600" fill="#FFFFFF"/>
<rect x="90" y="80" width="340" height="440" fill="none" stroke="#111111" stroke-width="5"/>
<circle cx="260" cy="260" r="92" fill="#E4572E"/><rect x="150" y="410" width="220" height="12" fill="#111111"/>
<rect x="470" y="150" width="240" height="300" fill="#111111"/><path d="M470 450 L590 290 L710 450Z" fill="#FFFFFF"/>
<rect x="470" y="490" width="150" height="10" fill="#E4572E"/>`),

  /* ---------------- Warm Local: storefront ---------------- */
  "warm-local-hero": svg(1200, 900, "Warm Local Business storefront with awning and plants", `
<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FDF8F1"/><stop offset="1" stop-color="#F6EBDD"/></linearGradient></defs>
<rect width="1200" height="900" fill="url(#sky)"/>
<circle cx="1020" cy="150" r="84" fill="#E9B44C"/><circle cx="1020" cy="150" r="118" fill="#E9B44C" opacity="0.25"/>
<rect x="210" y="260" width="780" height="560" rx="36" fill="#FFFFFF"/>
<rect x="210" y="260" width="780" height="560" rx="36" fill="none" stroke="#E4D2BC" stroke-width="4"/>
<path d="M170 300 h860 l-60 130 H230 Z" fill="#A45A43"/>
${[0, 1, 2, 3, 4, 5].map((i) => `<path d="M${300 + i * 130} 300 h65 l-18 130 h-58Z" fill="#FDF8F1" opacity="0.9"/>`).join("\n")}
<rect x="430" y="180" width="340" height="86" rx="43" fill="#7A7C46"/>
<text x="600" y="237" text-anchor="middle" font-family="Georgia,serif" font-size="40" font-weight="700" fill="#FDF8F1">OPEN · WELCOME</text>
<rect x="290" y="500" width="300" height="250" rx="24" fill="#F6EBDD"/><rect x="290" y="500" width="300" height="250" rx="24" fill="none" stroke="#A45A43" stroke-width="6"/>
<path d="M290 625 h300 M440 500 v250" stroke="#A45A43" stroke-width="6"/>
<circle cx="365" cy="560" r="34" fill="#E9B44C"/><path d="M320 700 c40-60 90-60 130 0Z" fill="#7A7C46"/>
<rect x="670" y="500" width="220" height="320" rx="110" fill="#A45A43"/><circle cx="845" cy="665" r="13" fill="#FDF8F1"/>
<rect x="715" y="545" width="130" height="110" rx="55" fill="#F6EBDD"/>
<g><rect x="120" y="720" width="110" height="100" rx="18" fill="#A45A43"/><path d="M175 720 c-50-70-90-60-95-120 55 5 85 35 95 80 10-55 45-85 95-85-8 62-45 95-95 125Z" fill="#7A7C46"/></g>
<g><rect x="970" y="720" width="110" height="100" rx="18" fill="#7A7C46"/><path d="M1025 720 c-50-70-90-60-95-120 55 5 85 35 95 80 10-55 45-85 95-85-8 62-45 95-95 125Z" fill="#A45A43"/></g>
<rect y="820" width="1200" height="80" fill="#EFE0CB"/>`),
  "warm-local-detail": svg(800, 600, "Warm Local detail: shelves with jars and plants", `
<rect width="800" height="600" fill="#FDF8F1"/>
${[150, 330, 510].map((y) => `<rect x="80" y="${y}" width="640" height="18" rx="9" fill="#A45A43"/>`).join("\n")}
${[[150, "#7A7C46"], [300, "#E9B44C"], [450, "#A45A43"], [600, "#7A7C46"]].map(([x, c]) => `<rect x="${x}" y="60" width="80" height="90" rx="16" fill="${c}"/><rect x="${x + 18}" y="42" width="44" height="20" rx="8" fill="#33231C"/>`).join("\n")}
${[[180, "#E9B44C"], [380, "#7A7C46"], [560, "#A45A43"]].map(([x, c]) => `<circle cx="${x}" cy="275" r="52" fill="${c}"/><rect x="${x - 34}" y="318" width="68" height="14" rx="7" fill="#33231C" opacity="0.35"/>`).join("\n")}
<path d="M150 510 c0-70 60-95 110-95 s110 25 110 95Z" fill="#7A7C46"/><rect x="470" y="430" width="190" height="80" rx="40" fill="#A45A43"/>
<text x="565" y="482" text-anchor="middle" font-family="Georgia,serif" font-size="30" font-weight="700" fill="#FDF8F1">LOCAL</text>`),

  /* ---------------- Dark Studio: neon stage ---------------- */
  "dark-studio-hero": svg(1200, 900, "Dark Studio neon stage with glowing panels", `
<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0B1220"/><stop offset="1" stop-color="#141E33"/></linearGradient>
<radialGradient id="glow" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#2E7CF6" stop-opacity="0.55"/><stop offset="1" stop-color="#2E7CF6" stop-opacity="0"/></radialGradient></defs>
<rect width="1200" height="900" fill="url(#bg)"/>
<circle cx="820" cy="330" r="380" fill="url(#glow)"/>
${Array.from({ length: 11 }, (_, i) => `<path d="M${i * 120} 900 L${600 + (i - 5) * 60} 620" stroke="#2E7CF6" stroke-width="2" opacity="0.35"/>`).join("\n")}
${[660, 720, 800, 900].map((y) => `<path d="M0 ${y} H1200" stroke="#2E7CF6" stroke-width="2" opacity="0.3"/>`).join("\n")}
<rect x="120" y="150" width="560" height="380" rx="24" fill="#101A2E" stroke="#2E7CF6" stroke-width="3"/>
<circle cx="180" cy="205" r="12" fill="#B6F09C"/><circle cx="220" cy="205" r="12" fill="#2E7CF6"/><circle cx="260" cy="205" r="12" fill="#9DB2D8"/>
${lines(170, 265, [330, 440, 260], 46, "#EAF1FF", 18, 0.9)}
<rect x="170" y="425" width="180" height="52" rx="26" fill="#B6F09C"/><rect x="375" y="425" width="150" height="52" rx="26" fill="none" stroke="#2E7CF6" stroke-width="3"/>
<rect x="740" y="210" width="340" height="250" rx="24" fill="#141E33" stroke="#B6F09C" stroke-width="3"/>
<path d="M780 400 L860 320 L930 355 L1040 255" fill="none" stroke="#B6F09C" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>
<circle cx="1040" cy="255" r="16" fill="#B6F09C"/>
<rect x="740" y="500" width="340" height="120" rx="24" fill="#101A2E" stroke="#2E7CF6" stroke-width="3"/>
${lines(780, 540, [220, 160], 36, "#9DB2D8", 14, 0.9)}
<path d="M150 120 l18 44 44 18 -44 18 -18 44 -18 -44 -44 -18 44 -18Z" fill="#B6F09C"/>`),
  "dark-studio-detail": svg(800, 600, "Dark Studio detail: glowing work tiles", `
<rect width="800" height="600" fill="#0B1220"/>
${[0, 1, 2].map((i) => `<g><rect x="${60 + i * 240}" y="90" width="200" height="330" rx="20" fill="#141E33" stroke="${i === 1 ? "#B6F09C" : "#2E7CF6"}" stroke-width="3"/>
<circle cx="${160 + i * 240}" cy="210" r="52" fill="none" stroke="${i === 1 ? "#B6F09C" : "#2E7CF6"}" stroke-width="8"/>
<rect x="${105 + i * 240}" y="310" width="110" height="14" rx="7" fill="#EAF1FF"/><rect x="${125 + i * 240}" y="342" width="70" height="14" rx="7" fill="#9DB2D8"/></g>`).join("\n")}
<rect x="270" y="480" width="260" height="56" rx="28" fill="#2E7CF6"/><text x="400" y="517" text-anchor="middle" font-family="Arial,sans-serif" font-size="26" font-weight="700" fill="#FFFFFF">VIEW WORK</text>`),

  /* ---------------- Classic Corporate: towers + proof ---------------- */
  "classic-corporate-hero": svg(1200, 900, "Classic Corporate office towers with a results panel", `
<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#EAF0F6"/><stop offset="1" stop-color="#F8FAFC"/></linearGradient></defs>
<rect width="1200" height="900" fill="url(#sky)"/>
<circle cx="150" cy="140" r="70" fill="#0E7C7B" opacity="0.18"/>
<g>${[[180, 300, 200, 520, "#1D3A8F"], [410, 190, 240, 630, "#24479F"], [680, 340, 180, 480, "#0E7C7B"]].map(([x, y, w, h, c]) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>` +
  Array.from({ length: Math.floor(h / 72) }, (_, r) => Array.from({ length: Math.floor(w / 56) }, (_, col) =>
    `<rect x="${x + 24 + col * 56}" y="${y + 30 + r * 72}" width="30" height="38" fill="#FFFFFF" opacity="${(r + col) % 3 === 0 ? 0.95 : 0.45}"/>`).join("")).join("")
).join("\n")}</g>
<rect y="820" width="1200" height="80" fill="#1E2A38"/>
<rect x="760" y="150" width="360" height="300" rx="16" fill="#FFFFFF" stroke="#D7E1EC" stroke-width="3"/>
<rect x="760" y="150" width="360" height="64" rx="16" fill="#1D3A8F"/>
<text x="940" y="193" text-anchor="middle" font-family="Arial,sans-serif" font-size="28" font-weight="700" fill="#FFFFFF">RESULTS</text>
${[70, 115, 90, 150].map((h, i) => `<rect x="${815 + i * 72}" y="${400 - h}" width="44" height="${h}" fill="${i === 3 ? "#0E7C7B" : "#1D3A8F"}"/>`).join("\n")}
<path d="M800 400 H1080" stroke="#5B6B7C" stroke-width="4"/>
<g><circle cx="1010" cy="590" r="92" fill="#0E7C7B"/><path d="M962 592 l34 34 64 -70" fill="none" stroke="#FFFFFF" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/></g>`),
  "classic-corporate-detail": svg(800, 600, "Classic Corporate detail: service cards and stats", `
<rect width="800" height="600" fill="#F8FAFC"/>
${[0, 1, 2].map((i) => `<g><rect x="${55 + i * 245}" y="80" width="215" height="280" rx="12" fill="#FFFFFF" stroke="#D7E1EC" stroke-width="3"/>
<rect x="${55 + i * 245}" y="80" width="215" height="14" fill="${i === 1 ? "#0E7C7B" : "#1D3A8F"}"/>
<circle cx="${162 + i * 245}" cy="190" r="44" fill="#EAF0F6"/><path d="M${140 + i * 245} 192 l16 16 30 -34" fill="none" stroke="#0E7C7B" stroke-width="9" stroke-linecap="round"/>
<rect x="${95 + i * 245}" y="270" width="135" height="14" rx="7" fill="#1E2A38"/><rect x="${115 + i * 245}" y="300" width="95" height="14" rx="7" fill="#5B6B7C"/></g>`).join("\n")}
<rect x="55" y="420" width="690" height="110" rx="12" fill="#1D3A8F"/>
${["120+", "14 yrs", "98%"].map((t, i) => `<text x="${170 + i * 230}" y="492" text-anchor="middle" font-family="Arial,sans-serif" font-size="44" font-weight="800" fill="#FFFFFF">${t}</text>`).join("\n")}`),
};

for (const [name, content] of Object.entries(ART)) {
  writeFileSync(join(here, `${name}.svg`), content);
  console.log(`${name}.svg ${content.length} bytes`);
}
