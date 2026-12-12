import { cpSync, rmSync } from "node:fs";
import { LocalStore } from "./dist/editor/store.js";
import { addPage } from "./dist/studio/menus.js";
import { enableShopInSource, SHOP_SETTINGS_DEFAULTS } from "./dist/studio/shop.js";
import { THEME_PRESETS, planTheme } from "./dist/studio/themes.js";
import { buildSite } from "./dist/editor/publish.js";

const dir = "/tmp/savaira-e2e";
rmSync(dir, { recursive: true, force: true });
cpSync("/home/hatch/workspace/kelik-savaira-test/site", dir, { recursive: true });
rmSync(`${dir}/dist`, { recursive: true, force: true });
rmSync(`${dir}/qa`, { recursive: true, force: true });
const store = new LocalStore(dir);
const owner = { email: "owner@example.com", role: "owner", invitedBy: "owner@example.com", status: "active" };

const added = await addPage(store, { title: "About", inMenu: true });
console.log("addPage", added.ok, added.menus?.map((m) => m.path));

const index = store.files().read("src/index.kelik");
const withShop = enableShopInSource(index, owner, {
  ...SHOP_SETTINGS_DEFAULTS, storeName: "Savaira Shop", cod: true,
  whatsapp: "+44 7700 900123",
}).replace("    END SHOP", '        PRODUCT "mug"\n            NAME "Savaira Mug"\n            PRICE "12.50"\n        END PRODUCT\n    END SHOP');
await store.writeSource("src/index.kelik", withShop);
console.log("shop enabled");

const plan = planTheme(store.project(), store.files(), THEME_PRESETS.find((p) => p.id === "editorial"));
for (const [rel, content] of Object.entries(plan.pageSources)) await store.writeSource(rel, content);
if (plan.stylesSource) await store.writeSource(plan.stylesPath, plan.stylesSource);
const config = JSON.parse(store.files().read("kelik.json"));
config.tokens = { ...config.tokens, ...plan.tokens };
if (plan.setStylesPath) config.styles = plan.stylesPath;
config.theme = { id: plan.presetId, name: plan.presetName };
await store.writeSource("kelik.json", JSON.stringify(config, null, 2) + "\n");
console.log("theme applied", plan.presetName);

const built = buildSite(store.project(), store.files());
console.log("build", built.ok ? "PASS" : "FAIL", (built.problems || []).filter((p) => p.severity === "error").map((p) => p.code + " " + p.plain));
