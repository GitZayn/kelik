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
import { assertNoCardData } from "./booking.js";
const PROVIDER_HOSTS = {
    stripe: ["buy.stripe.com", "checkout.stripe.com", "invoice.stripe.com"],
    paypal: ["paypal.com", "www.paypal.com", "paypal.me", "www.paypal.me"],
};
/** Plain-English problems with a payment-link config. */
export function validatePaymentLink(config) {
    const problems = [];
    assertNoCardData({ ...config });
    let url = null;
    try {
        url = new URL(config.url.trim());
    }
    catch {
        problems.push("That payment link is not a valid web address.");
    }
    if (url) {
        if (url.protocol !== "https:")
            problems.push("Payment links must start with https:// so visitors pay on a secure page.");
        if (config.provider !== "custom" && !PROVIDER_HOSTS[config.provider].includes(url.hostname.toLowerCase()))
            problems.push(`That link is on ${url.hostname}, not ${config.provider === "stripe" ? "Stripe" : "PayPal"}. ` +
                "Check you pasted the provider's own payment link — visitors should only enter card details on the provider's page.");
        if (config.provider === "custom" && /stripe|paypal/i.test(url.hostname) === false)
            problems.push(`Custom payment links go to ${url.hostname}. Only use a checkout you control and trust — visitors will enter card details there.`);
    }
    if (config.label.trim() === "")
        problems.push("Give the payment button a label, like \"Pay now\".");
    if (config.label.length > 60)
        problems.push("The payment button label is over 60 characters.");
    return problems;
}
/**
 * Build the provider redirect for one payment. The reference
 * travels as the provider's reconciliation parameter
 * (client_reference_id for Stripe). Email is only appended
 * when the owner explicitly opts in — it is personal data in a
 * URL otherwise.
 */
export function buildPaymentRedirect(config, input) {
    const problems = validatePaymentLink(config).filter((p) => !p.startsWith("Custom payment links"));
    if (problems.length > 0)
        throw new Error(problems.join(" "));
    assertNoCardData({ reference: input.reference });
    const reference = input.reference.trim();
    if (reference === "")
        throw new Error("A payment needs a reference so it can be matched to its booking or form.");
    const url = new URL(config.url.trim());
    if (config.provider === "stripe")
        url.searchParams.set("client_reference_id", reference);
    else if (config.provider === "paypal")
        url.searchParams.set("custom", reference);
    else
        url.searchParams.set("reference", reference);
    if (input.includeEmail && input.email) {
        if (config.provider === "stripe")
            url.searchParams.set("prefilled_email", input.email.trim());
    }
    return url.toString();
}
const TRANSITIONS = {
    pending: ["awaiting_payment", "expired", "failed"],
    awaiting_payment: ["paid", "failed", "expired"],
    paid: ["refunded"],
    failed: ["awaiting_payment", "expired"],
    expired: [],
    refunded: [],
};
export function createPaymentRecord(input) {
    const problems = validatePaymentLink(input.config).filter((p) => !p.startsWith("Custom payment links"));
    if (problems.length > 0)
        throw new Error(problems.join(" "));
    const now = (input.now ?? new Date()).toISOString();
    return {
        id: input.id,
        reference: input.reference,
        kind: input.kind,
        provider: input.config.provider,
        amountLabel: input.config.amountLabel,
        status: "pending",
        createdAt: now,
        updatedAt: now,
        providerRef: "",
        confirmedBy: null,
        appliedEventIds: [],
    };
}
function transition(record, next, now, patch = {}) {
    if (record.status === next)
        return { ...record, ...patch };
    if (!TRANSITIONS[record.status].includes(next))
        throw new Error(`A ${record.status.replace(/_/g, " ")} payment cannot become ${next.replace(/_/g, " ")}.`);
    return { ...record, ...patch, status: next, updatedAt: now.toISOString() };
}
/** Visitor clicked pay and was sent to the provider. */
export function markSentToProvider(record, now = new Date()) {
    return transition(record, "awaiting_payment", now);
}
/**
 * Visitor landed back on the thank-you page. This NEVER marks
 * paid — anyone can open that page. It only records that we
 * are still awaiting provider confirmation.
 */
export function noteReturnFromProvider(record, now = new Date()) {
    const next = record.status === "pending" ? markSentToProvider(record, now) : record;
    return {
        record: next,
        message: next.status === "paid"
            ? "Payment confirmed."
            : "Thanks — payment is being confirmed with the provider. You will get confirmation once it clears.",
    };
}
/**
 * Apply a provider webhook event (the caller verifies the
 * webhook signature with the provider secret before calling —
 * this module cannot). Idempotent by event id; unknown
 * references are reported, not invented.
 */
export function applyPaymentWebhook(records, event, now = new Date()) {
    assertNoCardData({ ...event });
    const record = records.find((r) => r.reference === event.reference);
    if (!record)
        return { records, applied: false, message: `No payment with reference "${event.reference}" — event ignored.` };
    if (record.appliedEventIds.includes(event.id))
        return { records, applied: false, message: "That provider event was already applied." };
    let next;
    try {
        next = transition(record, event.outcome, now, {
            providerRef: event.providerRef || record.providerRef,
            confirmedBy: event.outcome === "paid" ? "provider-webhook" : record.confirmedBy,
            appliedEventIds: [...record.appliedEventIds, event.id],
        });
    }
    catch (err) {
        return {
            records, applied: false,
            message: err instanceof Error ? err.message : "That payment change is not allowed.",
        };
    }
    return {
        records: records.map((r) => (r.id === record.id ? next : r)),
        applied: true,
        message: `Payment ${record.reference} is now ${event.outcome}.`,
    };
}
/** Owner confirms payment manually (e.g. seen in Stripe dashboard). */
export function markPaidManually(records, reference, now = new Date()) {
    const record = records.find((r) => r.reference === reference);
    if (!record)
        throw new Error(`No payment with reference "${reference}".`);
    const from = record.status === "pending" ? markSentToProvider(record, now) : record;
    const next = transition(from, "paid", now, { confirmedBy: "owner-manual" });
    return records.map((r) => (r.id === record.id ? next : r));
}
/**
 * Attach a provider-hosted payment to a form submission. The
 * form itself must not contain card fields — checked by name.
 */
export function formPaymentPlan(form, config, input) {
    for (const field of form.fields) {
        assertNoCardData({ [field.name]: "" });
        if (field.placeholder)
            assertNoCardData({ [field.placeholder]: "" });
    }
    if (input.submission)
        assertNoCardData(input.submission);
    const record = createPaymentRecord({
        id: `pay-${input.reference}`,
        reference: input.reference,
        kind: "form",
        config,
        now: input.now,
    });
    return {
        reference: input.reference,
        redirectUrl: buildPaymentRedirect(config, { reference: input.reference }),
        label: config.label,
        amountLabel: config.amountLabel,
        instructions: [
            `You will be taken to ${config.provider === "custom" ? "our secure checkout" : config.provider === "stripe" ? "Stripe" : "PayPal"} to pay${config.amountLabel ? ` ${config.amountLabel}` : ""}. Card details are entered there, never on this site.`,
            `Quote reference ${input.reference} if you need help with this payment.`,
        ],
        record,
    };
}
function parseMoneyLabel(label) {
    const match = /([£$€])\s*([\d,]+(?:\.\d{1,2})?)/.exec(label);
    if (!match)
        return null;
    return { symbol: match[1], amount: Number(match[2].replace(/,/g, "")) };
}
function moneyLabel(symbol, amount) {
    return `${symbol}${amount.toFixed(2).replace(/\.00$/, "")}`;
}
/**
 * Attach a provider-hosted payment (full price or deposit) to
 * a booking. The booking stays pending until payment is
 * confirmed by webhook/owner — see the state machine above.
 */
export function bookingPaymentPlan(booking, service, config, options = {}) {
    const price = parseMoneyLabel(service.priceLabel);
    const depositPercent = options.depositPercent;
    let amountLabel = config.amountLabel || service.priceLabel;
    let balanceLabel = "";
    if (depositPercent !== undefined) {
        if (!(depositPercent > 0 && depositPercent <= 100))
            throw new Error("The deposit must be between 1% and 100% of the price.");
        if (price && depositPercent < 100) {
            const deposit = Math.round(price.amount * depositPercent) / 100;
            amountLabel = moneyLabel(price.symbol, deposit);
            balanceLabel = moneyLabel(price.symbol, Math.round((price.amount - deposit) * 100) / 100);
        }
    }
    const effectiveConfig = { ...config, amountLabel };
    const record = createPaymentRecord({
        id: `pay-${booking.reference}`,
        reference: booking.reference,
        kind: "booking",
        config: effectiveConfig,
        now: options.now,
    });
    return {
        reference: booking.reference,
        redirectUrl: buildPaymentRedirect(effectiveConfig, { reference: booking.reference }),
        label: config.label,
        amountLabel,
        balanceLabel,
        instructions: [
            `Pay ${amountLabel || "online"} securely with ${config.provider === "custom" ? "our checkout" : config.provider === "stripe" ? "Stripe" : "PayPal"} to confirm your booking. Card details are entered on their page, never here.`,
            ...(balanceLabel ? [`The remaining ${balanceLabel} is due at your appointment.`] : []),
            `Your booking reference is ${booking.reference}. The booking is confirmed once payment clears.`,
        ],
        record,
    };
}
//# sourceMappingURL=payments.js.map