/**
 * Kelik CMS/Studio — Shop management (spec 3.17/3.18, extended
 * 3.19): the visual admin layer built ON the Kelik language.
 * Shop constructs and guarantees belong to the language
 * (src/shop.ts, grammar, compiler); this module is how Studio
 * manages them — products/variations, shipping/tax/checkout
 * fields, orders, refunds, customers, reports, reviews and
 * team invites — over the same model the compiler verifies.
 * Studio edits source (so the build gate re-verifies price,
 * stock, shipping and tax guarantees on every publish), reads
 * orders from the merchant backend for the inbox, and derives
 * customers/reports from those orders. Role checks use
 * TEAM_PERMISSIONS — enforced server-side where a backend
 * exists; local mode is labelled and never trusted for payments.
 * No shop/order/customer data is stored by Kelik.
 */
import { abandonedReminderDue, abandonedReminderMessage, addOrderNote, cartTotals, createRefund, customersFromOrders, inviteTeamMember, lowStockProducts, lowStockVariations, orderStatusEmail, parseMoneyMinor, reviewAggregate, salesReport, salesReportCsv, searchCustomers, setRefundStatus, teamCan, } from "../shop.js";
export { abandonedReminderDue, abandonedReminderMessage, customersFromOrders, inviteTeamMember, lowStockProducts, lowStockVariations, reviewAggregate, salesReport, salesReportCsv, searchCustomers, teamCan, };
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
    const lines = [`        PRODUCT ${quote(p.sku)}`, `            NAME ${quote(p.name)}`];
    const push = (name, value) => {
        if (value !== undefined && value !== "")
            lines.push(`            ${name} ${quote(value)}`);
    };
    const pushBool = (name, value) => {
        if (value)
            lines.push(`            ${name} TRUE`);
    };
    push("TYPE", p.type);
    if (p.price)
        lines.push(`            PRICE ${quote(p.price)}`);
    push("SALEPRICE", p.salePrice);
    push("SALEFROM", p.saleFrom);
    push("SALETO", p.saleTo);
    push("PHOTO", p.photo);
    push("ALT", p.alt);
    push("STOCK", p.stock);
    push("DESCRIPTION", p.description);
    push("CATEGORIES", p.categories);
    push("TAGS", p.tags);
    push("WEIGHT", p.weight);
    push("SHIPPINGCLASS", p.shippingClass);
    push("TAXCLASS", p.taxClass);
    push("TAXSTATUS", p.taxStatus);
    pushBool("VIRTUAL", p.virtual);
    pushBool("DOWNLOADABLE", p.downloadable);
    push("DOWNLOAD", p.download);
    push("RELATED", p.related);
    push("UPSELL", p.upsell);
    push("CROSSSELL", p.crossSell);
    pushBool("FEATURED", p.featured);
    pushBool("BACKORDERS", p.backorders);
    push("LOWSTOCK", p.lowStock);
    pushBool("SOLDINDIVIDUALLY", p.soldIndividually);
    push("GROUP", p.group);
    push("EXTERNALURL", p.externalUrl);
    push("EXTERNALBUTTON", p.externalButton);
    for (const attribute of p.attributes ?? []) {
        lines.push(`            ATTRIBUTE ${quote(attribute.name)}`);
        lines.push(`                VALUES ${quote(attribute.values)}`);
        if (attribute.hidden)
            lines.push("                HIDDEN TRUE");
        lines.push("            END ATTRIBUTE");
    }
    for (const variation of p.variations ?? []) {
        lines.push(`            VARIATION ${quote(variation.sku)}`);
        lines.push(`                OPTIONS ${quote(variation.options)}`);
        lines.push(`                PRICE ${quote(variation.price)}`);
        const vpush = (name, value) => {
            if (value !== undefined && value !== "")
                lines.push(`                ${name} ${quote(value)}`);
        };
        vpush("SALEPRICE", variation.salePrice);
        vpush("STOCK", variation.stock);
        vpush("PHOTO", variation.photo);
        vpush("ALT", variation.alt);
        vpush("WEIGHT", variation.weight);
        vpush("SHIPPINGCLASS", variation.shippingClass);
        vpush("TAXCLASS", variation.taxClass);
        if (variation.virtual)
            lines.push("                VIRTUAL TRUE");
        if (variation.downloadable)
            lines.push("                DOWNLOADABLE TRUE");
        vpush("DOWNLOAD", variation.download);
        if (variation.backorders)
            lines.push("                BACKORDERS TRUE");
        lines.push("            END VARIATION");
    }
    lines.push("        END PRODUCT");
    return lines.join("\n");
}
function discountBlock(d) {
    const lines = [`        DISCOUNT ${quote(d.code.trim().toUpperCase())}`];
    if (d.percent)
        lines.push(`            PERCENT ${quote(d.percent)}`);
    else if (d.amount)
        lines.push(`            AMOUNT ${quote(d.amount)}`);
    const push = (name, value) => {
        if (value !== undefined && value !== "")
            lines.push(`            ${name} ${quote(value)}`);
    };
    push("EXPIRES", d.expires);
    push("MINSPEND", d.minSpend);
    push("MAXSPEND", d.maxSpend);
    push("USAGELIMIT", d.usageLimit);
    push("PRODUCTS", d.products);
    push("CATEGORIES", d.categories);
    if (d.freeShipping)
        lines.push("            FREESHIPPING TRUE");
    lines.push("        END DISCOUNT");
    return lines.join("\n");
}
function validateProduct(p) {
    if (!p.name.trim())
        throw new Error("Product name is required");
    const hasVariations = (p.variations ?? []).length > 0;
    if (!hasVariations && p.type !== "grouped" && !/^\d+(?:\.\d{1,2})?$/.test(p.price.trim())) {
        throw new Error("Price must look like 12.50");
    }
    for (const variation of p.variations ?? []) {
        if (!variation.sku.trim() || !variation.options.trim()) {
            throw new Error("Each variation needs a SKU and options such as Size=M");
        }
        if (!/^\d+(?:\.\d{1,2})?$/.test(variation.price.trim())) {
            throw new Error(`Variation "${variation.sku}" price must look like 18.00`);
        }
    }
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
        const hit = new RegExp(`^\\s*${name}\\s+"([^"]*)"`, "m").exec(body);
        return hit ? hit[1] : "";
    };
    const getBool = (body, name) => new RegExp(`^\\s*${name}\\s+TRUE`, "m").test(body);
    while ((m = productRe.exec(source)) !== null) {
        const body = m[2];
        const attributes = [];
        const attributeRe = /ATTRIBUTE\s+"([^"]+)"([\s\S]*?)END ATTRIBUTE/g;
        let am;
        while ((am = attributeRe.exec(body)) !== null) {
            attributes.push({
                name: am[1],
                values: get(am[2], "VALUES"),
                hidden: getBool(am[2], "HIDDEN"),
            });
        }
        const variations = [];
        const variationRe = /VARIATION\s+"([^"]+)"([\s\S]*?)END VARIATION/g;
        let vm;
        while ((vm = variationRe.exec(body)) !== null) {
            const vbody = vm[2];
            variations.push({
                sku: vm[1],
                options: get(vbody, "OPTIONS"),
                price: get(vbody, "PRICE"),
                salePrice: get(vbody, "SALEPRICE"),
                stock: get(vbody, "STOCK"),
                photo: get(vbody, "PHOTO"),
                alt: get(vbody, "ALT"),
                weight: get(vbody, "WEIGHT"),
                shippingClass: get(vbody, "SHIPPINGCLASS"),
                taxClass: get(vbody, "TAXCLASS"),
                virtual: getBool(vbody, "VIRTUAL"),
                downloadable: getBool(vbody, "DOWNLOADABLE"),
                download: get(vbody, "DOWNLOAD"),
                backorders: getBool(vbody, "BACKORDERS"),
            });
        }
        // Product-level props live outside ATTRIBUTE/VARIATION blocks.
        const ownBody = body
            .replace(/ATTRIBUTE\s+"[^"]+"[\s\S]*?END ATTRIBUTE/g, "")
            .replace(/VARIATION\s+"[^"]+"[\s\S]*?END VARIATION/g, "");
        products.push({
            sku: m[1],
            name: get(ownBody, "NAME"),
            price: get(ownBody, "PRICE"),
            photo: get(ownBody, "PHOTO"),
            alt: get(ownBody, "ALT"),
            stock: get(ownBody, "STOCK"),
            description: get(ownBody, "DESCRIPTION"),
            type: get(ownBody, "TYPE"),
            salePrice: get(ownBody, "SALEPRICE"),
            saleFrom: get(ownBody, "SALEFROM"),
            saleTo: get(ownBody, "SALETO"),
            categories: get(ownBody, "CATEGORIES"),
            tags: get(ownBody, "TAGS"),
            weight: get(ownBody, "WEIGHT"),
            shippingClass: get(ownBody, "SHIPPINGCLASS"),
            taxClass: get(ownBody, "TAXCLASS"),
            taxStatus: get(ownBody, "TAXSTATUS"),
            virtual: getBool(ownBody, "VIRTUAL"),
            downloadable: getBool(ownBody, "DOWNLOADABLE"),
            download: get(ownBody, "DOWNLOAD"),
            related: get(ownBody, "RELATED"),
            upsell: get(ownBody, "UPSELL"),
            crossSell: get(ownBody, "CROSSSELL"),
            featured: getBool(ownBody, "FEATURED"),
            backorders: getBool(ownBody, "BACKORDERS"),
            lowStock: get(ownBody, "LOWSTOCK"),
            soldIndividually: getBool(ownBody, "SOLDINDIVIDUALLY"),
            group: get(ownBody, "GROUP"),
            externalUrl: get(ownBody, "EXTERNALURL"),
            externalButton: get(ownBody, "EXTERNALBUTTON"),
            attributes,
            variations,
        });
    }
    const discounts = [];
    const discountRe = /DISCOUNT\s+"([^"]+)"([\s\S]*?)END DISCOUNT/g;
    while ((m = discountRe.exec(source)) !== null) {
        const body = m[2];
        discounts.push({
            code: m[1],
            percent: get(body, "PERCENT"),
            amount: get(body, "AMOUNT"),
            expires: get(body, "EXPIRES"),
            minSpend: get(body, "MINSPEND"),
            maxSpend: get(body, "MAXSPEND"),
            usageLimit: get(body, "USAGELIMIT"),
            products: get(body, "PRODUCTS"),
            categories: get(body, "CATEGORIES"),
            freeShipping: getBool(body, "FREESHIPPING"),
        });
    }
    return { products, discounts, hasShop: /^\s*SHOP\s+"/m.test(source) };
}
function shopBlockText(kind, input) {
    const lines = [`        ${kind} ${quote(input.id)}`];
    for (const [name, value] of Object.entries(input.props)) {
        if (value === "")
            continue;
        if (value === "TRUE" || value === "FALSE")
            lines.push(`            ${name} ${value}`);
        else
            lines.push(`            ${name} ${quote(value)}`);
    }
    lines.push(`        END ${kind}`);
    return lines.join("\n");
}
export function upsertShopBlockInSource(source, actor, kind, input) {
    if (!teamCan(actor.role, "edit-products")) {
        throw new Error(`Role "${actor.role}" is read-only and cannot edit shop settings`);
    }
    if (!input.id.trim())
        throw new Error(`${kind} needs an id`);
    const existing = new RegExp(`^[ \\t]*${kind}\\s+${quote(input.id).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[\\s\\S]*?^[ \\t]*END ${kind}[ \\t]*$`, "m");
    if (existing.test(source))
        return source.replace(existing, shopBlockText(kind, input));
    const endShop = source.search(/^\s*END SHOP\s*$/m);
    if (endShop < 0)
        throw new Error("No SHOP block in this page — add a product first");
    return source.slice(0, endShop) + shopBlockText(kind, input) + "\n" + source.slice(endShop);
}
export function deleteShopBlockFromSource(source, actor, kind, id) {
    if (!teamCan(actor.role, "edit-products")) {
        throw new Error(`Role "${actor.role}" is read-only and cannot edit shop settings`);
    }
    const re = new RegExp(`^[ \\t]*${kind}\\s+${quote(id).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[\\s\\S]*?^[ \\t]*END ${kind}[ \\t]*\\n?`, "m");
    if (!re.test(source))
        throw new Error(`${kind} "${id}" was not found in this page`);
    return source.replace(re, "");
}
/** Duplicate a product under a new SKU (variations get suffixed SKUs). */
export function duplicateProductInSource(source, actor, sku, newSku) {
    assertCanEditProducts(actor);
    const { products } = shopItemsFromSource(source);
    const original = products.find((p) => p.sku === sku);
    if (!original)
        throw new Error(`Product "${sku}" was not found in this page`);
    if (products.some((p) => p.sku === newSku))
        throw new Error(`Product "${newSku}" already exists`);
    const copy = {
        ...original,
        sku: newSku,
        name: `${original.name} copy`,
        variations: (original.variations ?? []).map((v) => ({ ...v, sku: `${v.sku}-copy` })),
    };
    return upsertProductInSource(source, actor, copy);
}
/** Adjust stock in source (product or one variation); build gate re-checks. */
export function setStockInSource(source, actor, sku, stock, variationSku) {
    assertCanEditProducts(actor);
    if (!Number.isInteger(stock) || stock < 0)
        throw new Error("Stock must be a whole number of units");
    const { products } = shopItemsFromSource(source);
    const product = products.find((p) => p.sku === sku);
    if (!product)
        throw new Error(`Product "${sku}" was not found in this page`);
    if (variationSku) {
        const variation = (product.variations ?? []).find((v) => v.sku === variationSku);
        if (!variation)
            throw new Error(`Variation "${variationSku}" was not found on "${sku}"`);
        variation.stock = String(stock);
    }
    else {
        product.stock = String(stock);
    }
    return updateProductInSource(source, actor, product);
}
/* ---------------- Orders: search, notes, refunds, status mail ---------------- */
export function searchOrders(orders, filter = {}) {
    const query = (filter.query ?? "").trim().toLowerCase();
    return ordersInbox(orders).filter((order) => {
        if (filter.status && order.status !== filter.status)
            return false;
        const day = order.createdAt.slice(0, 10);
        if (filter.from && day < filter.from)
            return false;
        if (filter.to && day > filter.to)
            return false;
        if (!query)
            return true;
        const haystack = [
            order.id, order.customerEmail ?? "", order.customerName ?? "",
            order.customerPhone ?? "", order.status, order.method,
            ...order.lines.map((l) => `${l.sku} ${l.name}`),
        ].join(" ").toLowerCase();
        return haystack.includes(query);
    });
}
function assertCanManageOrders(actor) {
    if (!teamCan(actor.role, "manage-orders")) {
        throw new Error(`Role "${actor.role}" cannot manage orders`);
    }
}
export function addOrderNoteInStudio(orders, actor, orderId, note) {
    assertCanManageOrders(actor);
    return orders.map((o) => o.id === orderId ? addOrderNote(o, { ...note, author: actor.email }) : o);
}
/**
 * Change an order status and build the customer email model.
 * Sending uses the merchant mail endpoint / SMTP settings —
 * Kelik never sends from a central server.
 */
export function setOrderStatusWithEmail(orders, actor, config, orderId, status) {
    assertCanManageOrders(actor);
    const next = orders.map((o) => (o.id === orderId ? { ...o, status } : o));
    const order = next.find((o) => o.id === orderId);
    return { orders: next, email: order ? orderStatusEmail(config, order, status) : null };
}
/**
 * Record a refund from Studio. With a merchant REFUNDS endpoint
 * this returns the gateway request that backend executes with
 * its own secret keys; without one the refund is manual.
 */
export function refundOrderInStudio(orders, actor, config, orderId, input) {
    assertCanManageOrders(actor);
    const order = orders.find((o) => o.id === orderId);
    if (!order)
        throw new Error(`Order "${orderId}" was not found`);
    const amountMinor = parseMoneyMinor(input.amount);
    if (amountMinor === null)
        throw new Error("Refund amount must look like 12.50");
    const result = createRefund(order, {
        amountMinor,
        reason: input.reason,
        restock: input.restock,
        createdBy: actor.email,
        gatewayEndpoint: config.refundsEndpoint || undefined,
    });
    return {
        orders: orders.map((o) => (o.id === orderId ? result.order : o)),
        refund: result.refund,
        gatewayRequest: result.gatewayRequest,
    };
}
export function setRefundStatusInStudio(orders, actor, orderId, refundId, status) {
    assertCanManageOrders(actor);
    return orders.map((o) => (o.id === orderId ? setRefundStatus(o, refundId, status) : o));
}
/** Manual order (phone/invoice) priced by the same exact cart math. */
export function createManualOrder(config, actor, input) {
    assertCanManageOrders(actor);
    const totals = cartTotals(config, input.lines, input.discountCode, input.options);
    const createdAt = (input.now ?? new Date()).toISOString();
    return {
        id: `ord-manual-${createdAt}`,
        customerEmail: input.customerEmail?.trim().toLowerCase() || null,
        customerName: input.customerName ?? "",
        customerPhone: input.customerPhone ?? "",
        address: input.address ?? "",
        country: input.options?.country ?? config.country ?? "",
        postcode: input.options?.postcode ?? "",
        lines: totals.lines,
        subtotalMinor: totals.subtotalMinor,
        discountMinor: totals.discountMinor,
        discountCode: input.discountCode ?? "",
        shippingMinor: totals.shippingMinor,
        shippingName: totals.shippingName,
        taxMinor: totals.taxMinor,
        totalMinor: totals.totalMinor,
        currency: config.currencyCode ?? config.currency,
        notes: [],
        refunds: [],
        status: "new",
        method: "manual",
        createdAt,
    };
}
/* ---------------- Customers, reports, reviews, abandoned carts ---------------- */
/** Customer list for Studio, derived from merchant-backend orders. */
export function studioCustomers(orders, query = "") {
    return searchCustomers(customersFromOrders(orders), query);
}
export function updateCustomerNote(customers, actor, email, notes) {
    assertCanManageOrders(actor);
    const clean = email.trim().toLowerCase();
    return customers.map((c) => (c.email === clean ? { ...c, notes } : c));
}
/** Sales report for Studio (revenue/orders/top products/date range). */
export function studioSalesReport(orders, range = {}) {
    return salesReport(orders, range);
}
export function moderateReview(reviews, actor, reviewId, status) {
    assertCanManageOrders(actor);
    return reviews.map((r) => (r.id === reviewId ? { ...r, status } : r));
}
export function dueAbandonedCarts(carts, delayHours, now = new Date()) {
    return carts.filter((cart) => abandonedReminderDue(cart, delayHours, now));
}
/* ---------------- Product CSV import/export ---------------- */
const CSV_COLUMNS = [
    "sku", "name", "price", "salePrice", "stock", "categories", "tags",
    "weight", "shippingClass", "taxClass", "description", "photo", "alt",
];
function csvCell(value) {
    return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}
export function productsToCsv(products) {
    const rows = [CSV_COLUMNS.join(",")];
    for (const p of products) {
        rows.push(CSV_COLUMNS.map((column) => csvCell(String(p[column] ?? ""))).join(","));
    }
    return rows.join("\n");
}
export function productsFromCsv(csv) {
    const lines = csv.split(/\r?\n/).filter((line) => line.trim() !== "");
    if (lines.length < 2)
        return [];
    const parseRow = (line) => {
        const cells = [];
        let current = "";
        let quoted = false;
        for (let i = 0; i < line.length; i += 1) {
            const ch = line[i];
            if (quoted) {
                if (ch === '"' && line[i + 1] === '"') {
                    current += '"';
                    i += 1;
                }
                else if (ch === '"')
                    quoted = false;
                else
                    current += ch;
            }
            else if (ch === '"')
                quoted = true;
            else if (ch === ",") {
                cells.push(current);
                current = "";
            }
            else
                current += ch;
        }
        cells.push(current);
        return cells;
    };
    const header = parseRow(lines[0]).map((h) => h.trim());
    return lines.slice(1).map((line) => {
        const cells = parseRow(line);
        const get = (column) => cells[header.indexOf(column)]?.trim() ?? "";
        return {
            sku: get("sku") || skuFromName(get("name")),
            name: get("name"),
            price: get("price"),
            salePrice: get("salePrice"),
            stock: get("stock"),
            categories: get("categories"),
            tags: get("tags"),
            weight: get("weight"),
            shippingClass: get("shippingClass"),
            taxClass: get("taxClass"),
            description: get("description"),
            photo: get("photo"),
            alt: get("alt"),
        };
    }).filter((p) => p.name !== "");
}
export function importProductsCsvToSource(source, actor, csv) {
    assertCanEditProducts(actor);
    let next = source;
    for (const product of productsFromCsv(csv)) {
        next = upsertProductInSource(next, actor, product);
    }
    return next;
}
export const SHOP_SETTINGS_DEFAULTS = {
    storeName: "",
    currency: "£",
    currencyCode: "GBP",
    country: "GB",
    whatsapp: "",
    stripe: "",
    paypal: "",
    cod: true,
    accounts: true,
    orders: "",
    auth: "",
    taxIncluded: true,
    taxDisplay: "incl",
};
const SHOP_PROP_ORDER = [
    ["storeName", "STORENAME", "string"],
    ["currency", "CURRENCY", "string"],
    ["currencyCode", "CURRENCYCODE", "string"],
    ["country", "COUNTRY", "string"],
    ["whatsapp", "WHATSAPP", "string"],
    ["stripe", "STRIPE", "string"],
    ["paypal", "PAYPAL", "string"],
    ["cod", "COD", "boolean"],
    ["accounts", "ACCOUNTS", "boolean"],
    ["orders", "ORDERS", "string"],
    ["auth", "AUTH", "string"],
    ["taxIncluded", "TAXINCLUDED", "boolean"],
    ["taxDisplay", "TAXDISPLAY", "string"],
];
function validateShopSettings(settings) {
    const clean = {
        ...settings,
        storeName: settings.storeName.trim(),
        currency: settings.currency.trim() || "£",
        currencyCode: settings.currencyCode.trim().toUpperCase(),
        country: settings.country.trim().toUpperCase(),
        whatsapp: settings.whatsapp.replace(/[^\d]/g, ""),
        stripe: settings.stripe.trim(),
        paypal: settings.paypal.trim(),
        orders: settings.orders.trim(),
        auth: settings.auth.trim(),
        taxDisplay: settings.taxDisplay.trim().toLowerCase() || "incl",
    };
    if (clean.currencyCode && !/^[A-Z]{3}$/.test(clean.currencyCode)) {
        throw new Error("Currency code must be three letters, such as GBP");
    }
    if (clean.country && !/^[A-Z]{2}$/.test(clean.country)) {
        throw new Error("Country must be a two-letter code, such as GB");
    }
    if (clean.whatsapp && (clean.whatsapp.length < 7 || clean.whatsapp.length > 15)) {
        throw new Error("WhatsApp number must be international digits, such as 447700900123");
    }
    const https = (value, label) => {
        if (value && !/^https:\/\/[^\s"<>]+$/i.test(value)) {
            throw new Error(`${label} must be an https link`);
        }
        if (/sk_(live|test)_|rk_(live|test)_/.test(value)) {
            throw new Error(`${label} looks like a secret key — secret keys never go in Kelik source; use your public payment link`);
        }
    };
    https(clean.stripe, "Stripe payment link");
    https(clean.paypal, "PayPal payment link");
    https(clean.orders, "Orders endpoint");
    https(clean.auth, "Customer accounts endpoint");
    if (!["incl", "excl"].includes(clean.taxDisplay)) {
        throw new Error('Tax display must be "incl" or "excl"');
    }
    if (!clean.cod && !clean.whatsapp && !clean.stripe && !clean.paypal) {
        throw new Error("Pick at least one checkout route: Cash on Delivery, WhatsApp, a Stripe payment link, or a PayPal link");
    }
    return clean;
}
function shopSettingsLines(settings) {
    const lines = [];
    for (const [key, prop, kind] of SHOP_PROP_ORDER) {
        const value = settings[key];
        if (kind === "boolean") {
            if (value === true)
                lines.push(`        ${prop} TRUE`);
        }
        else if (typeof value === "string" && value !== "") {
            lines.push(`        ${prop} ${quote(value)}`);
        }
    }
    return lines;
}
/** Current SHOP settings declared in page source (defaults when none). */
export function shopSettingsFromSource(source) {
    const settings = { ...SHOP_SETTINGS_DEFAULTS };
    const shopHead = /^[ \t]*SHOP\s+"[^"]*"[ \t]*$/m.exec(source);
    if (!shopHead)
        return settings;
    const rest = source.slice(shopHead.index + shopHead[0].length);
    const childAt = rest.search(/^[ \t]*(PRODUCT|DISCOUNT|SHIPPING|TAX|CHECKOUTFIELD|FXRATE)\s+"/m);
    const head = childAt >= 0 ? rest.slice(0, childAt) : rest;
    for (const [key, prop, kind] of SHOP_PROP_ORDER) {
        if (kind === "boolean") {
            const hit = new RegExp(`^[ \\t]*${prop}[ \\t]+(TRUE|FALSE)`, "m").exec(head);
            if (hit)
                settings[key] = hit[1] === "TRUE";
            else if (prop === "COD" || prop === "ACCOUNTS" || prop === "TAXINCLUDED") {
                settings[key] = false;
            }
        }
        else {
            const hit = new RegExp(`^[ \\t]*${prop}[ \\t]+"([^"]*)"`, "m").exec(head);
            if (hit)
                settings[key] = hit[1];
        }
    }
    return settings;
}
/** SHIPPING / TAX blocks currently declared in page source. */
export function shopBlocksFromSource(source) {
    const read = (kind) => {
        const blocks = [];
        const re = new RegExp(`${kind}\\s+"([^"]+)"([\\s\\S]*?)END ${kind}`, "g");
        let m;
        while ((m = re.exec(source)) !== null) {
            const props = {};
            for (const line of m[2].split("\n")) {
                const hit = /^[ \t]*([A-Z]+)[ \t]+(?:"([^"]*)"|(TRUE|FALSE))[ \t]*$/.exec(line);
                if (hit)
                    props[hit[1]] = hit[2] ?? hit[3];
            }
            blocks.push({ id: m[1], props });
        }
        return blocks;
    };
    return { shipping: read("SHIPPING"), tax: read("TAX") };
}
/**
 * Turn the shop on for a page: insert a SHOP block before END BODY
 * (owner-only, like every payment change). A page that already has
 * a shop gets its settings updated instead — never a second block.
 */
export function enableShopInSource(source, actor, settings) {
    assertCanChangePayments(actor);
    const clean = validateShopSettings(settings);
    if (/^[ \t]*SHOP\s+"/m.test(source)) {
        return updateShopSettingsInSource(source, actor, clean);
    }
    const endBody = source.search(/^[ \t]*END BODY[ \t]*$/m);
    if (endBody < 0)
        throw new Error("No BODY block in this page — fix the page source first");
    const shop = [
        `    SHOP "main"`,
        ...shopSettingsLines(clean),
        "    END SHOP",
    ].join("\n");
    return source.slice(0, endBody) + shop + "\n" + source.slice(endBody);
}
/** Rewrite the SHOP leading props; products/discounts untouched. */
export function updateShopSettingsInSource(source, actor, settings) {
    assertCanChangePayments(actor);
    const clean = validateShopSettings(settings);
    const shopHead = /^([ \t]*)SHOP\s+"([^"]*)"[ \t]*$/m.exec(source);
    if (!shopHead)
        throw new Error("No SHOP block in this page — turn the shop on first");
    const headEnd = shopHead.index + shopHead[0].length;
    const rest = source.slice(headEnd);
    const childAt = rest.search(/^[ \t]*(PRODUCT|DISCOUNT|SHIPPING|TAX|CHECKOUTFIELD|FXRATE)\s+"/m);
    const endShopAt = rest.search(/^[ \t]*END SHOP[ \t]*$/m);
    const propsEnd = childAt >= 0 ? childAt : endShopAt;
    if (propsEnd < 0)
        throw new Error("SHOP block is not closed — fix the page source first");
    // Preserve any non-prop lines the owner wrote by hand (comments).
    const oldHead = rest.slice(0, propsEnd);
    const knownProps = new Set(SHOP_PROP_ORDER.map(([, prop]) => prop));
    const kept = oldHead.split("\n").filter((line) => {
        const hit = /^[ \t]*([A-Z]+)[ \t]+/.exec(line);
        return line.trim() !== "" && !(hit && knownProps.has(hit[1]));
    });
    const nextHead = "\n" + [...shopSettingsLines(clean), ...kept].join("\n") + "\n";
    return source.slice(0, headEnd) + nextHead + rest.slice(propsEnd);
}
//# sourceMappingURL=shop.js.map