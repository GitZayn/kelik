/**
 * Studio Shop (spec 3.17): product/order/team management over the
 * same shop model the compiler verifies (src/shop.ts). Studio
 * edits products in source (so the build gate re-verifies price
 * and stock guarantees on every publish), reads orders for the
 * inbox, flags low stock, and manages team invites. Role checks
 * use TEAM_PERMISSIONS — enforced server-side where a backend
 * exists; local mode is labelled and never trusted for payments.
 */
import { inviteTeamMember, lowStockProducts, teamCan, } from "../shop.js";
export { inviteTeamMember, lowStockProducts, teamCan };
/** Orders inbox rows, newest first, with status transitions. */
export function ordersInbox(orders) {
    return [...orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
export function setOrderStatus(orders, actor, orderId, status) {
    if (!teamCan(actor.role, "manage-orders")) {
        throw new Error(`Role "${actor.role}" cannot manage orders`);
    }
    return orders.map((o) => (o.id === orderId ? { ...o, status } : o));
}
/** Payment/settings changes are owner-only — editors are refused. */
export function assertCanChangePayments(actor) {
    if (!teamCan(actor.role, "change-payments")) {
        throw new Error(`Role "${actor.role}" cannot change payment settings — owner only`);
    }
}
export function assertCanEditProducts(actor) {
    if (!teamCan(actor.role, "edit-products")) {
        throw new Error(`Role "${actor.role}" is read-only and cannot edit products`);
    }
}
function quote(value) {
    return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}
/** Append a PRODUCT block inside the first SHOP block in source. */
export function addProductToSource(source, actor, product) {
    assertCanEditProducts(actor);
    const endShop = source.search(/^\s*END SHOP\s*$/m);
    if (endShop < 0)
        throw new Error("No SHOP block in this page — add SHOP first");
    const lines = [
        `        PRODUCT ${quote(product.sku)}`,
        `            NAME ${quote(product.name)}`,
        `            PRICE ${quote(product.price)}`,
    ];
    if (product.photo)
        lines.push(`            PHOTO ${quote(product.photo)}`);
    if (product.alt)
        lines.push(`            ALT ${quote(product.alt)}`);
    if (product.stock !== undefined)
        lines.push(`            STOCK ${quote(product.stock)}`);
    if (product.description)
        lines.push(`            DESCRIPTION ${quote(product.description)}`);
    lines.push("        END PRODUCT");
    return source.slice(0, endShop) + lines.join("\n") + "\n" + source.slice(endShop);
}
/** Low-stock summary line for the Studio Shop tab. */
export function lowStockSummary(config, threshold = 3) {
    const low = lowStockProducts(config, threshold);
    if (low.length === 0)
        return "Stock healthy — nothing low.";
    return `Low stock: ${low.map((p) => `${p.name} (${p.stock} left)`).join(", ")}`;
}
export function skuFromName(name) {
    const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    return slug || "product";
}
function productBlock(p) {
    const lines = [
        `        PRODUCT ${quote(p.sku)}`,
        `            NAME ${quote(p.name)}`,
        `            PRICE ${quote(p.price)}`,
    ];
    if (p.photo)
        lines.push(`            PHOTO ${quote(p.photo)}`);
    if (p.alt)
        lines.push(`            ALT ${quote(p.alt)}`);
    if (p.stock !== undefined && p.stock !== "")
        lines.push(`            STOCK ${quote(p.stock)}`);
    if (p.description)
        lines.push(`            DESCRIPTION ${quote(p.description)}`);
    lines.push("        END PRODUCT");
    return lines.join("\n");
}
function discountBlock(d) {
    const lines = [`        DISCOUNT ${quote(d.code.trim().toUpperCase())}`];
    if (d.percent)
        lines.push(`            PERCENT ${quote(d.percent)}`);
    else if (d.amount)
        lines.push(`            AMOUNT ${quote(d.amount)}`);
    lines.push("        END DISCOUNT");
    return lines.join("\n");
}
function validateProduct(p) {
    if (!p.name.trim())
        throw new Error("Product name is required");
    if (!/^\d+(?:\.\d{1,2})?$/.test(p.price.trim()))
        throw new Error("Price must look like 12.50");
    if (p.stock !== undefined && p.stock !== "" && !/^\d+$/.test(p.stock.trim())) {
        throw new Error("Stock must be a whole number of units (0 means out of stock)");
    }
}
/** Replace one PRODUCT block (matched by SKU) with edited values. */
export function updateProductInSource(source, actor, product) {
    assertCanEditProducts(actor);
    validateProduct(product);
    const re = new RegExp(`^[ \\t]*PRODUCT\\s+${quote(product.sku).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[\\s\\S]*?^[ \\t]*END PRODUCT[ \\t]*$`, "m");
    if (!re.test(source))
        throw new Error(`Product "${product.sku}" was not found in this page`);
    return source.replace(re, productBlock(product));
}
/** Add a product, creating a minimal SHOP block when none exists. */
export function upsertProductInSource(source, actor, product) {
    assertCanEditProducts(actor);
    validateProduct(product);
    if (new RegExp(`PRODUCT\\s+${quote(product.sku).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(source)) {
        return updateProductInSource(source, actor, product);
    }
    if (/^\s*END SHOP\s*$/m.test(source)) {
        return addProductToSource(source, actor, product);
    }
    const endBody = source.search(/^\s*END BODY\s*$/m);
    const shop = [
        `    SHOP "main"`,
        `        CURRENCY "£"`,
        `        COD TRUE`,
        `        ACCOUNTS TRUE`,
        productBlock(product),
        "    END SHOP",
    ].join("\n");
    if (endBody < 0)
        throw new Error("No BODY block in this page — fix the page source first");
    return source.slice(0, endBody) + shop + "\n" + source.slice(endBody);
}
export function deleteProductFromSource(source, actor, sku) {
    assertCanEditProducts(actor);
    const re = new RegExp(`^[ \\t]*PRODUCT\\s+${quote(sku).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[\\s\\S]*?^[ \\t]*END PRODUCT[ \\t]*\\n?`, "m");
    if (!re.test(source))
        throw new Error(`Product "${sku}" was not found in this page`);
    return source.replace(re, "");
}
/** Create or edit a DISCOUNT code inside the first SHOP block. */
export function upsertDiscountInSource(source, actor, discount) {
    if (!teamCan(actor.role, "manage-discounts")) {
        throw new Error(`Role "${actor.role}" cannot manage discount codes`);
    }
    const code = discount.code.trim().toUpperCase();
    if (!/^[A-Z0-9_-]{2,32}$/.test(code))
        throw new Error("Discount code must be 2–32 letters, numbers, - or _");
    const hasPercent = Boolean(discount.percent?.trim());
    const hasAmount = Boolean(discount.amount?.trim());
    if (hasPercent === hasAmount)
        throw new Error("Give exactly one of percent off or amount off");
    if (hasPercent && !(Number(discount.percent) > 0 && Number(discount.percent) <= 100)) {
        throw new Error("Percent off must be between 1 and 100");
    }
    if (hasAmount && !/^\d+(?:\.\d{1,2})?$/.test((discount.amount ?? "").trim())) {
        throw new Error("Amount off must look like 5.00");
    }
    const existing = new RegExp(`^[ \\t]*DISCOUNT\\s+"${code}"[\\s\\S]*?^[ \\t]*END DISCOUNT[ \\t]*$`, "mi");
    if (existing.test(source))
        return source.replace(existing, discountBlock({ ...discount, code }));
    const endShop = source.search(/^\s*END SHOP\s*$/m);
    if (endShop < 0)
        throw new Error("No SHOP block in this page — add a product first");
    return source.slice(0, endShop) + discountBlock({ ...discount, code }) + "\n" + source.slice(endShop);
}
export function deleteDiscountFromSource(source, actor, code) {
    if (!teamCan(actor.role, "manage-discounts")) {
        throw new Error(`Role "${actor.role}" cannot manage discount codes`);
    }
    const re = new RegExp(`^[ \\t]*DISCOUNT\\s+"${code.trim().toUpperCase()}"[\\s\\S]*?^[ \\t]*END DISCOUNT[ \\t]*\\n?`, "mi");
    if (!re.test(source))
        throw new Error(`Discount code "${code}" was not found in this page`);
    return source.replace(re, "");
}
/** Products + discounts currently declared in page source (Studio list). */
export function shopItemsFromSource(source) {
    const products = [];
    const productRe = /PRODUCT\s+"([^"]+)"([\s\S]*?)END PRODUCT/g;
    let m;
    const get = (body, name) => {
        const hit = new RegExp(`${name}\\s+"([^"]*)"`).exec(body);
        return hit ? hit[1] : "";
    };
    while ((m = productRe.exec(source)) !== null) {
        const body = m[2];
        products.push({
            sku: m[1],
            name: get(body, "NAME"),
            price: get(body, "PRICE"),
            photo: get(body, "PHOTO"),
            alt: get(body, "ALT"),
            stock: get(body, "STOCK"),
            description: get(body, "DESCRIPTION"),
        });
    }
    const discounts = [];
    const discountRe = /DISCOUNT\s+"([^"]+)"([\s\S]*?)END DISCOUNT/g;
    while ((m = discountRe.exec(source)) !== null) {
        const body = m[2];
        discounts.push({ code: m[1], percent: get(body, "PERCENT"), amount: get(body, "AMOUNT") });
    }
    return { products, discounts, hasShop: /^\s*SHOP\s+"/m.test(source) };
}
//# sourceMappingURL=shop.js.map