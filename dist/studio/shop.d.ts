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
import { abandonedReminderDue, abandonedReminderMessage, customersFromOrders, inviteTeamMember, lowStockProducts, lowStockVariations, orderStatusEmail, reviewAggregate, salesReport, salesReportCsv, searchCustomers, teamCan, type AbandonedCart, type CartLine, type CartOptions, type OrderStatus, type SalesReport, type ShopConfig, type ShopCustomer, type ShopOrder, type ShopRefund, type ShopReview, type TeamMember, type TeamRole } from "../shop.js";
export { abandonedReminderDue, abandonedReminderMessage, customersFromOrders, inviteTeamMember, lowStockProducts, lowStockVariations, reviewAggregate, salesReport, salesReportCsv, searchCustomers, teamCan, };
export type { AbandonedCart, OrderStatus, SalesReport, ShopCustomer, ShopOrder, ShopRefund, ShopReview, TeamMember, TeamRole, };
/** Orders inbox rows, newest first, with status transitions. */
export declare function ordersInbox(orders: ShopOrder[]): ShopOrder[];
export declare function setOrderStatus(orders: ShopOrder[], actor: TeamMember, orderId: string, status: ShopOrder["status"]): ShopOrder[];
/** Payment/settings changes are owner-only — editors are refused. */
export declare function assertCanChangePayments(actor: TeamMember): void;
export declare function assertCanEditProducts(actor: TeamMember): void;
/** Append a PRODUCT block inside the first SHOP block in source. */
export declare function addProductToSource(source: string, actor: TeamMember, product: {
    sku: string;
    name: string;
    price: string;
    stock?: string;
    photo?: string;
    alt?: string;
    description?: string;
}): string;
/** Low-stock summary line for the Studio Shop tab. */
export declare function lowStockSummary(config: ShopConfig, threshold?: number): string;
export interface StudioVariationInput {
    sku: string;
    /** "Size=M; Colour=Red" */
    options: string;
    price: string;
    salePrice?: string;
    stock?: string;
    photo?: string;
    alt?: string;
    weight?: string;
    shippingClass?: string;
    taxClass?: string;
    virtual?: boolean;
    downloadable?: boolean;
    download?: string;
    backorders?: boolean;
}
export interface StudioProductInput {
    sku: string;
    name: string;
    price: string;
    stock?: string;
    photo?: string;
    alt?: string;
    description?: string;
    type?: string;
    salePrice?: string;
    saleFrom?: string;
    saleTo?: string;
    categories?: string;
    tags?: string;
    weight?: string;
    shippingClass?: string;
    taxClass?: string;
    taxStatus?: string;
    virtual?: boolean;
    downloadable?: boolean;
    download?: string;
    related?: string;
    upsell?: string;
    crossSell?: string;
    featured?: boolean;
    backorders?: boolean;
    lowStock?: string;
    soldIndividually?: boolean;
    group?: string;
    externalUrl?: string;
    externalButton?: string;
    attributes?: {
        name: string;
        values: string;
        hidden?: boolean;
    }[];
    variations?: StudioVariationInput[];
}
export interface StudioDiscountInput {
    code: string;
    percent?: string;
    amount?: string;
    expires?: string;
    minSpend?: string;
    maxSpend?: string;
    usageLimit?: string;
    products?: string;
    categories?: string;
    freeShipping?: boolean;
}
export declare function skuFromName(name: string): string;
/** Replace one PRODUCT block (matched by SKU) with edited values. */
export declare function updateProductInSource(source: string, actor: TeamMember, product: StudioProductInput): string;
/** Add a product, creating a minimal SHOP block when none exists. */
export declare function upsertProductInSource(source: string, actor: TeamMember, product: StudioProductInput): string;
export declare function deleteProductFromSource(source: string, actor: TeamMember, sku: string): string;
/** Create or edit a DISCOUNT code inside the first SHOP block. */
export declare function upsertDiscountInSource(source: string, actor: TeamMember, discount: StudioDiscountInput): string;
export declare function deleteDiscountFromSource(source: string, actor: TeamMember, code: string): string;
/** Products + discounts currently declared in page source (Studio list). */
export declare function shopItemsFromSource(source: string): {
    products: StudioProductInput[];
    discounts: StudioDiscountInput[];
    hasShop: boolean;
};
export type StudioShopBlockKind = "SHIPPING" | "TAX" | "CHECKOUTFIELD" | "FXRATE";
export interface StudioShopBlockInput {
    id: string;
    /** Prop name -> value; TRUE/FALSE strings write boolean props. */
    props: Record<string, string>;
}
export declare function upsertShopBlockInSource(source: string, actor: TeamMember, kind: StudioShopBlockKind, input: StudioShopBlockInput): string;
export declare function deleteShopBlockFromSource(source: string, actor: TeamMember, kind: StudioShopBlockKind, id: string): string;
/** Duplicate a product under a new SKU (variations get suffixed SKUs). */
export declare function duplicateProductInSource(source: string, actor: TeamMember, sku: string, newSku: string): string;
/** Adjust stock in source (product or one variation); build gate re-checks. */
export declare function setStockInSource(source: string, actor: TeamMember, sku: string, stock: number, variationSku?: string): string;
export declare function searchOrders(orders: ShopOrder[], filter?: {
    query?: string;
    status?: OrderStatus;
    from?: string;
    to?: string;
}): ShopOrder[];
export declare function addOrderNoteInStudio(orders: ShopOrder[], actor: TeamMember, orderId: string, note: {
    text: string;
    visibility?: "internal" | "customer";
}): ShopOrder[];
/**
 * Change an order status and build the customer email model.
 * Sending uses the merchant mail endpoint / SMTP settings —
 * Kelik never sends from a central server.
 */
export declare function setOrderStatusWithEmail(orders: ShopOrder[], actor: TeamMember, config: ShopConfig, orderId: string, status: OrderStatus): {
    orders: ShopOrder[];
    email: ReturnType<typeof orderStatusEmail>;
};
/**
 * Record a refund from Studio. With a merchant REFUNDS endpoint
 * this returns the gateway request that backend executes with
 * its own secret keys; without one the refund is manual.
 */
export declare function refundOrderInStudio(orders: ShopOrder[], actor: TeamMember, config: ShopConfig, orderId: string, input: {
    amount: string;
    reason?: string;
    restock?: boolean;
}): {
    orders: ShopOrder[];
    refund: ShopRefund;
    gatewayRequest: {
        endpoint: string;
        body: Record<string, unknown>;
    } | null;
};
export declare function setRefundStatusInStudio(orders: ShopOrder[], actor: TeamMember, orderId: string, refundId: string, status: ShopRefund["status"]): ShopOrder[];
/** Manual order (phone/invoice) priced by the same exact cart math. */
export declare function createManualOrder(config: ShopConfig, actor: TeamMember, input: {
    lines: CartLine[];
    customerEmail?: string;
    customerName?: string;
    customerPhone?: string;
    address?: string;
    discountCode?: string;
    options?: CartOptions;
    now?: Date;
}): ShopOrder;
/** Customer list for Studio, derived from merchant-backend orders. */
export declare function studioCustomers(orders: ShopOrder[], query?: string): ShopCustomer[];
export declare function updateCustomerNote(customers: ShopCustomer[], actor: TeamMember, email: string, notes: string): ShopCustomer[];
/** Sales report for Studio (revenue/orders/top products/date range). */
export declare function studioSalesReport(orders: ShopOrder[], range?: {
    from?: string;
    to?: string;
}): SalesReport;
export declare function moderateReview(reviews: ShopReview[], actor: TeamMember, reviewId: string, status: ShopReview["status"]): ShopReview[];
export declare function dueAbandonedCarts(carts: AbandonedCart[], delayHours: number, now?: Date): AbandonedCart[];
export declare function productsToCsv(products: StudioProductInput[]): string;
export declare function productsFromCsv(csv: string): StudioProductInput[];
export declare function importProductsCsvToSource(source: string, actor: TeamMember, csv: string): string;
export interface StudioShopSettings {
    storeName: string;
    currency: string;
    currencyCode: string;
    country: string;
    whatsapp: string;
    stripe: string;
    paypal: string;
    cod: boolean;
    accounts: boolean;
    orders: string;
    auth: string;
    taxIncluded: boolean;
    taxDisplay: string;
}
export declare const SHOP_SETTINGS_DEFAULTS: StudioShopSettings;
/** Current SHOP settings declared in page source (defaults when none). */
export declare function shopSettingsFromSource(source: string): StudioShopSettings;
/** SHIPPING / TAX blocks currently declared in page source. */
export declare function shopBlocksFromSource(source: string): {
    shipping: StudioShopBlockInput[];
    tax: StudioShopBlockInput[];
};
/**
 * Turn the shop on for a page: insert a SHOP block before END BODY
 * (owner-only, like every payment change). A page that already has
 * a shop gets its settings updated instead — never a second block.
 */
export declare function enableShopInSource(source: string, actor: TeamMember, settings: StudioShopSettings): string;
/** Rewrite the SHOP leading props; products/discounts untouched. */
export declare function updateShopSettingsInSource(source: string, actor: TeamMember, settings: StudioShopSettings): string;
