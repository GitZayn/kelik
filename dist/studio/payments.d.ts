/**
 * Kelik Studio — form payments + booking payments via
 * provider-hosted links (parity depth). Pure and browser-safe.
 *
 * Kelik never collects, sees or stores card data. Payment
 * happens entirely on the provider's hosted page (Stripe
 * Payment Link, PayPal, or another https checkout the owner
 * controls); Kelik only:
 *  - validates the link (https, expected provider host);
 *  - builds the redirect with a booking/form reference so the
 *    owner can match money to the right record;
 *  - tracks a payment record through pending → awaiting →
 *    paid/failed/expired, where "paid" requires a provider
 *    webhook event or the owner's manual confirmation — a
 *    visitor returning to the thank-you page proves nothing
 *    and can never mark a payment paid.
 *
 * assertNoCardData (booking.ts) screens every payload that
 * touches this module.
 */
import { type Booking, type BookingService } from "./booking.js";
import type { FormDef } from "./form-builder.js";
export type PaymentProvider = "stripe" | "paypal" | "custom";
export interface PaymentLinkConfig {
    provider: PaymentProvider;
    /** Provider-hosted payment link, https only. */
    url: string;
    /** Button label, e.g. "Pay deposit". */
    label: string;
    /** Display amount, e.g. "£45" — the provider link sets the real charge. */
    amountLabel: string;
}
/** Plain-English problems with a payment-link config. */
export declare function validatePaymentLink(config: PaymentLinkConfig): string[];
/**
 * Build the provider redirect for one payment. The reference
 * travels as the provider's reconciliation parameter
 * (client_reference_id for Stripe). Email is only appended
 * when the owner explicitly opts in — it is personal data in a
 * URL otherwise.
 */
export declare function buildPaymentRedirect(config: PaymentLinkConfig, input: {
    reference: string;
    email?: string;
    includeEmail?: boolean;
}): string;
export type PaymentStatus = "pending" | "awaiting_payment" | "paid" | "failed" | "expired" | "refunded";
export interface PaymentRecord {
    id: string;
    /** Booking reference or form submission reference. */
    reference: string;
    kind: "booking" | "form";
    provider: PaymentProvider;
    amountLabel: string;
    status: PaymentStatus;
    createdAt: string;
    updatedAt: string;
    /** Provider's own payment/session id, once known. */
    providerRef: string;
    /** How "paid" was established — never the return URL. */
    confirmedBy: "provider-webhook" | "owner-manual" | null;
    /** Webhook event ids already applied (idempotency). */
    appliedEventIds: string[];
}
export declare function createPaymentRecord(input: {
    id: string;
    reference: string;
    kind: "booking" | "form";
    config: PaymentLinkConfig;
    now?: Date;
}): PaymentRecord;
/** Visitor clicked pay and was sent to the provider. */
export declare function markSentToProvider(record: PaymentRecord, now?: Date): PaymentRecord;
/**
 * Visitor landed back on the thank-you page. This NEVER marks
 * paid — anyone can open that page. It only records that we
 * are still awaiting provider confirmation.
 */
export declare function noteReturnFromProvider(record: PaymentRecord, now?: Date): {
    record: PaymentRecord;
    message: string;
};
export interface PaymentWebhookEvent {
    /** Provider event id — replays are ignored. */
    id: string;
    reference: string;
    outcome: "paid" | "failed" | "expired" | "refunded";
    providerRef: string;
}
/**
 * Apply a provider webhook event (the caller verifies the
 * webhook signature with the provider secret before calling —
 * this module cannot). Idempotent by event id; unknown
 * references are reported, not invented.
 */
export declare function applyPaymentWebhook(records: PaymentRecord[], event: PaymentWebhookEvent, now?: Date): {
    records: PaymentRecord[];
    applied: boolean;
    message: string;
};
/** Owner confirms payment manually (e.g. seen in Stripe dashboard). */
export declare function markPaidManually(records: PaymentRecord[], reference: string, now?: Date): PaymentRecord[];
export interface FormPaymentPlan {
    reference: string;
    redirectUrl: string;
    label: string;
    amountLabel: string;
    /** What the visitor sees before/after paying. */
    instructions: string[];
    record: PaymentRecord;
}
/**
 * Attach a provider-hosted payment to a form submission. The
 * form itself must not contain card fields — checked by name.
 */
export declare function formPaymentPlan(form: FormDef, config: PaymentLinkConfig, input: {
    reference: string;
    submission?: Record<string, unknown>;
    now?: Date;
}): FormPaymentPlan;
export interface BookingPaymentPlan {
    reference: string;
    redirectUrl: string;
    label: string;
    /** Amount due now (deposit or full), display label. */
    amountLabel: string;
    /** Remainder due later, "" when paying in full / unknown. */
    balanceLabel: string;
    instructions: string[];
    record: PaymentRecord;
}
/**
 * Attach a provider-hosted payment (full price or deposit) to
 * a booking. The booking stays pending until payment is
 * confirmed by webhook/owner — see the state machine above.
 */
export declare function bookingPaymentPlan(booking: Booking, service: BookingService, config: PaymentLinkConfig, options?: {
    depositPercent?: number;
    now?: Date;
}): BookingPaymentPlan;
