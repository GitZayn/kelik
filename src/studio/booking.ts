/**
 * Kelik Studio — Booking system model: services, weekly
 * availability, blackout dates, slot generation, bookings with
 * confirm/cancel, confirmation messages and calendar (.ics)
 * files. Pure and browser-safe.
 *
 * Money rule: bookings never take card data. A service may carry
 * a display price ("£45") shown to the customer; payment, if any,
 * happens through the owner's own payment link or in person —
 * this module refuses card-shaped fields outright.
 *
 * Honest scope: slot maths and booking records are complete
 * here. In Studio they persist in this browser (local mode,
 * labelled as such); locking a slot for every visitor at once
 * and sending reminders need the owner's backend, which can run
 * this same model server-side.
 */

export interface BookingService {
  id: string;
  name: string;
  /** Length of one appointment in minutes. */
  durationMinutes: number;
  /** Gap kept free after each appointment. */
  bufferMinutes: number;
  /** Display price only, e.g. "£45" — never charged here. */
  priceLabel: string;
  /** How many bookings may share one slot (classes, tables). */
  capacity: number;
  description: string;
  active: boolean;
}

export interface AvailabilityWindow {
  /** 0 = Sunday … 6 = Saturday. */
  weekday: number;
  /** "09:00" 24-hour local time. */
  start: string;
  end: string;
}

export interface BookingSettings {
  services: BookingService[];
  windows: AvailabilityWindow[];
  /** ISO dates ("2026-12-25") with no bookings at all. */
  blackoutDates: string[];
  /** Earliest a customer may book, in hours from now. */
  minNoticeHours: number;
  /** Furthest ahead bookings open, in days. */
  maxAdvanceDays: number;
  /** IANA timezone label shown to customers, e.g. "Europe/London". */
  timezone: string;
  businessName: string;
  /** Reminder schedule (see the reminders section below). */
  reminders?: ReminderConfig;
}

export type BookingStatus = "pending" | "confirmed" | "cancelled";

export interface Booking {
  id: string;
  serviceId: string;
  serviceName: string;
  /** ISO date "2026-12-20". */
  date: string;
  /** "09:30" local start time. */
  start: string;
  end: string;
  customerName: string;
  email: string;
  phone: string;
  notes: string;
  status: BookingStatus;
  createdAt: string;
  /** Short human reference, e.g. "BK-7F3K2". */
  reference: string;
  /** Reminder keys already sent (see reminderKey / markReminderSent). */
  remindersSent?: string[];
}

export interface BookingSlot {
  date: string;
  start: string;
  end: string;
  /** Places still free in this slot. */
  placesLeft: number;
}

export const BOOKING_DEFAULTS: BookingSettings = {
  services: [],
  windows: [1, 2, 3, 4, 5].map((weekday) => ({ weekday, start: "09:00", end: "17:00" })),
  blackoutDates: [],
  minNoticeHours: 2,
  maxAdvanceDays: 60,
  timezone: "Europe/London",
  businessName: "",
  reminders: {
    enabled: true,
    rules: [
      { id: "24h-email", hoursBefore: 24, channel: "email", enabled: true },
      { id: "2h-whatsapp", hoursBefore: 2, channel: "whatsapp", enabled: true },
    ],
  },
};

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function timeToMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}
export function minutesToTime(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Weekday (0=Sunday) of an ISO date, timezone-proof via UTC noon. */
export function weekdayOf(date: string): number {
  return new Date(`${date}T12:00:00Z`).getUTCDay();
}

export function validateService(service: BookingService): string[] {
  const errors: string[] = [];
  if (!service.id.trim()) errors.push("Service needs an id.");
  if (!service.name.trim()) errors.push("Service name is required.");
  if (!Number.isInteger(service.durationMinutes) || service.durationMinutes < 5 || service.durationMinutes > 24 * 60)
    errors.push("Duration must be between 5 minutes and 24 hours.");
  if (!Number.isInteger(service.bufferMinutes) || service.bufferMinutes < 0 || service.bufferMinutes > 240)
    errors.push("Buffer must be between 0 and 240 minutes.");
  if (!Number.isInteger(service.capacity) || service.capacity < 1 || service.capacity > 500)
    errors.push("Capacity must be between 1 and 500 places per slot.");
  return errors;
}

export function validateBookingSettings(settings: BookingSettings): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  for (const service of settings.services) {
    errors.push(...validateService(service).map((e) => `${service.name || service.id}: ${e}`));
    if (ids.has(service.id)) errors.push(`Two services share the id "${service.id}".`);
    ids.add(service.id);
  }
  for (const window of settings.windows) {
    if (window.weekday < 0 || window.weekday > 6) errors.push("Availability weekday must be 0 (Sunday) to 6 (Saturday).");
    if (!TIME_RE.test(window.start) || !TIME_RE.test(window.end))
      errors.push(`Availability times must look like 09:00 (got ${window.start}–${window.end}).`);
    else if (timeToMinutes(window.end) <= timeToMinutes(window.start))
      errors.push(`Availability window ${window.start}–${window.end} ends before it starts.`);
  }
  for (const date of settings.blackoutDates)
    if (!DATE_RE.test(date)) errors.push(`Blackout date "${date}" must look like 2026-12-25.`);
  if (settings.minNoticeHours < 0) errors.push("Minimum notice cannot be negative.");
  if (settings.maxAdvanceDays < 1) errors.push("Bookings must open at least 1 day ahead.");
  if (settings.reminders) errors.push(...validateReminderConfig(settings.reminders));
  return errors;
}

function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

/**
 * Free slots for one service on one date. A slot is offered only
 * when the whole appointment (+ buffer) fits inside an
 * availability window, the date is not blacked out, notice and
 * advance limits pass, and fewer than `capacity` live bookings
 * overlap it. `now` is injected for testability; times are the
 * business's local wall-clock times.
 */
export function availableSlots(
  settings: BookingSettings,
  bookings: Booking[],
  serviceId: string,
  date: string,
  now: Date = new Date(),
): BookingSlot[] {
  const service = settings.services.find((s) => s.id === serviceId && s.active);
  if (!service || !DATE_RE.test(date)) return [];
  if (settings.blackoutDates.includes(date)) return [];

  const dayStart = new Date(`${date}T00:00:00`);
  const horizon = new Date(now.getTime() + settings.maxAdvanceDays * 24 * 3600 * 1000);
  if (dayStart.getTime() > horizon.getTime()) return [];

  const weekday = weekdayOf(date);
  const windows = settings.windows.filter((w) => w.weekday === weekday);
  const live = bookings.filter(
    (b) => b.date === date && b.serviceId === serviceId && b.status !== "cancelled",
  );
  const step = service.durationMinutes + service.bufferMinutes;
  const slots: BookingSlot[] = [];

  for (const window of windows) {
    const open = timeToMinutes(window.start);
    const close = timeToMinutes(window.end);
    for (let start = open; start + service.durationMinutes <= close; start += step) {
      const end = start + service.durationMinutes;
      const slotStart = new Date(`${date}T${minutesToTime(start)}:00`);
      if (slotStart.getTime() < now.getTime() + settings.minNoticeHours * 3600 * 1000) continue;
      const taken = live.filter((b) =>
        overlaps(start, end + service.bufferMinutes, timeToMinutes(b.start), timeToMinutes(b.end) + service.bufferMinutes),
      ).length;
      const placesLeft = service.capacity - taken;
      if (placesLeft > 0)
        slots.push({ date, start: minutesToTime(start), end: minutesToTime(end), placesLeft });
    }
  }
  return slots.sort((a, b) => a.start.localeCompare(b.start));
}

/** Slots for a run of days (calendar view), keyed by ISO date. */
export function availableSlotsRange(
  settings: BookingSettings,
  bookings: Booking[],
  serviceId: string,
  fromDate: string,
  days: number,
  now: Date = new Date(),
): Record<string, BookingSlot[]> {
  const out: Record<string, BookingSlot[]> = {};
  const base = new Date(`${fromDate}T12:00:00Z`);
  for (let i = 0; i < Math.max(0, Math.min(days, 92)); i += 1) {
    const day = new Date(base.getTime() + i * 24 * 3600 * 1000);
    const iso = day.toISOString().slice(0, 10);
    out[iso] = availableSlots(settings, bookings, serviceId, iso, now);
  }
  return out;
}

/** Month calendar cells (Mon-first weeks) with slot counts. */
export function bookingCalendar(
  settings: BookingSettings,
  bookings: Booking[],
  serviceId: string,
  year: number,
  month: number, // 1-12
  now: Date = new Date(),
): { date: string; inMonth: boolean; slots: number; blackout: boolean }[] {
  const first = new Date(Date.UTC(year, month - 1, 1, 12));
  const lead = (first.getUTCDay() + 6) % 7; // Monday-first offset
  const start = new Date(first.getTime() - lead * 24 * 3600 * 1000);
  const cells: { date: string; inMonth: boolean; slots: number; blackout: boolean }[] = [];
  for (let i = 0; i < 42; i += 1) {
    const day = new Date(start.getTime() + i * 24 * 3600 * 1000);
    const iso = day.toISOString().slice(0, 10);
    cells.push({
      date: iso,
      inMonth: day.getUTCMonth() === month - 1,
      slots: availableSlots(settings, bookings, serviceId, iso, now).length,
      blackout: settings.blackoutDates.includes(iso),
    });
  }
  return cells;
}

/* ---------------- Creating and managing bookings ---------------- */

const CARD_FIELD_RE = /card|cvv|cvc|expiry|iban|sort.?code|account.?number/i;
const CARD_NUMBER_RE = /\b(?:\d[ -]?){13,19}\b/;

/**
 * Refuse card data anywhere in a booking payload. Kelik bookings
 * confirm appointments; they never collect payment details.
 */
export function assertNoCardData(payload: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(payload)) {
    if (CARD_FIELD_RE.test(key))
      throw new Error(`Bookings never collect card details — remove the "${key}" field. Take payment through your own payment link or in person.`);
    if (typeof value === "string" && CARD_NUMBER_RE.test(value.replace(/[^\d -]/g, " ")))
      throw new Error("That looks like a card number. Bookings never collect card details — take payment through your own payment link or in person.");
  }
}

function referenceFor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return `BK-${hash.toString(36).toUpperCase().padStart(5, "0").slice(-5)}`;
}

export interface BookingRequest {
  serviceId: string;
  date: string;
  start: string;
  customerName: string;
  email: string;
  phone?: string;
  notes?: string;
  /** Any extra submitted fields — screened for card data. */
  extra?: Record<string, unknown>;
}

/**
 * Create a booking if the slot is genuinely free right now.
 * Throws plain-English errors; never double-books past capacity.
 * New bookings start "pending" unless autoConfirm is set.
 */
export function createBooking(
  settings: BookingSettings,
  bookings: Booking[],
  request: BookingRequest,
  options: { autoConfirm?: boolean; now?: Date; id?: string } = {},
): Booking {
  assertNoCardData({ ...request.extra, notes: request.notes ?? "" });
  const service = settings.services.find((s) => s.id === request.serviceId && s.active);
  if (!service) throw new Error("That service is not available for booking.");
  if (!request.customerName.trim()) throw new Error("Please give the name for the booking.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(request.email.trim()))
    throw new Error("Please give a valid email address so the confirmation can reach you.");
  const now = options.now ?? new Date();
  const slot = availableSlots(settings, bookings, request.serviceId, request.date, now)
    .find((s) => s.start === request.start);
  if (!slot)
    throw new Error(`Sorry — ${request.start} on ${request.date} is no longer available. Please pick another time.`);
  const createdAt = now.toISOString();
  const id = options.id ?? `bk-${createdAt}-${bookings.length + 1}`;
  return {
    id,
    serviceId: service.id,
    serviceName: service.name,
    date: request.date,
    start: slot.start,
    end: slot.end,
    customerName: request.customerName.trim(),
    email: request.email.trim().toLowerCase(),
    phone: (request.phone ?? "").trim(),
    notes: (request.notes ?? "").trim(),
    status: options.autoConfirm ? "confirmed" : "pending",
    createdAt,
    reference: referenceFor(`${id}|${request.email}|${request.date}|${request.start}`),
  };
}

export function setBookingStatus(bookings: Booking[], id: string, status: BookingStatus): Booking[] {
  if (!bookings.some((b) => b.id === id)) throw new Error(`Booking "${id}" was not found.`);
  return bookings.map((b) => (b.id === id ? { ...b, status } : b));
}

/** Upcoming live bookings, soonest first (the Studio diary). */
export function upcomingBookings(bookings: Booking[], fromDate: string): Booking[] {
  return bookings
    .filter((b) => b.status !== "cancelled" && b.date >= fromDate)
    .sort((a, b) => `${a.date} ${a.start}`.localeCompare(`${b.date} ${b.start}`));
}

/* ---------------- Confirmation + calendar file ---------------- */

export function bookingConfirmation(settings: BookingSettings, booking: Booking): { subject: string; text: string } {
  const business = settings.businessName.trim() || "Your booking";
  const when = `${booking.date} at ${booking.start}–${booking.end} (${settings.timezone})`;
  if (booking.status === "cancelled")
    return {
      subject: `Cancelled: ${booking.serviceName} on ${booking.date} (${booking.reference})`,
      text: `Hello ${booking.customerName},\n\nYour ${booking.serviceName} booking for ${when} has been cancelled. Reference ${booking.reference}.\n\n— ${business}`,
    };
  const state = booking.status === "confirmed" ? "is confirmed" : "has been received and is awaiting confirmation";
  return {
    subject: `Booking ${booking.reference}: ${booking.serviceName} on ${booking.date} at ${booking.start}`,
    text:
      `Hello ${booking.customerName},\n\nYour ${booking.serviceName} ${state} for ${when}.\n` +
      `Reference: ${booking.reference}\n` +
      (booking.notes ? `Your note: ${booking.notes}\n` : "") +
      `\nNeed to change it? Reply to this email quoting your reference.\n\n— ${business}`,
  };
}

function icsEscape(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}

/** A calendar (.ics) file the customer can add to their phone. */
export function bookingIcs(settings: BookingSettings, booking: Booking): string {
  const stamp = (date: string, time: string) => `${date.replace(/-/g, "")}T${time.replace(":", "")}00`;
  const business = settings.businessName.trim() || "Booking";
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Kelik Studio//Booking//EN",
    "BEGIN:VEVENT",
    `UID:${booking.id}@kelik-booking`,
    `DTSTAMP:${booking.createdAt.replace(/[-:]/g, "").replace(/\.\d+/, "")}`,
    `DTSTART;TZID=${settings.timezone}:${stamp(booking.date, booking.start)}`,
    `DTEND;TZID=${settings.timezone}:${stamp(booking.date, booking.end)}`,
    `SUMMARY:${icsEscape(`${booking.serviceName} — ${business}`)}`,
    `DESCRIPTION:${icsEscape(`Booking reference ${booking.reference}. Status: ${booking.status}.`)}`,
    `STATUS:${booking.status === "cancelled" ? "CANCELLED" : "CONFIRMED"}`,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

/**
 * Kelik source for a booking-request section to drop on a page:
 * service choices come from real settings, and the form posts to
 * the owner's endpoint (or stays honestly unconnected). Live
 * slot-picking needs the owner's backend running this model;
 * the static form collects the request.
 */
export function bookingFormSource(settings: BookingSettings, endpoint = ""): string {
  const active = settings.services.filter((s) => s.active);
  if (active.length === 0) throw new Error("Add at least one active service before inserting a booking form.");
  const options = active
    .map((s) => `${s.name} (${s.durationMinutes} min${s.priceLabel ? `, ${s.priceLabel}` : ""})`)
    .join("|");
  const q = (v: string) => `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  return [
    `SECTION`,
    `  PADDING "56px 24px"`,
    `  H2 "Book an appointment"`,
    `  P "Choose a service and a preferred time. We confirm every booking by email — no card details are ever asked for here."`,
    `  FORM "Booking request"`,
    ...(endpoint.trim() ? [`    ACTION ${q(endpoint.trim())}`] : []),
    `    SUCCESS "Thank you — your booking request has been received. We will confirm by email."`,
    `    INPUT`,
    `      TYPE "SELECT"`,
    `      NAME "Service"`,
    `      OPTIONS ${q(options)}`,
    `      REQUIRED TRUE`,
    `    END`,
    `    INPUT`,
    `      TYPE "DATE"`,
    `      NAME "Preferred date"`,
    `      REQUIRED TRUE`,
    `    END`,
    `    INPUT`,
    `      TYPE "TEXT"`,
    `      NAME "Preferred time"`,
    `      PLACEHOLDER "e.g. 10:30"`,
    `      REQUIRED TRUE`,
    `    END`,
    `    INPUT`,
    `      TYPE "TEXT"`,
    `      NAME "Name"`,
    `      REQUIRED TRUE`,
    `    END`,
    `    INPUT`,
    `      TYPE "EMAIL"`,
    `      NAME "Email"`,
    `      REQUIRED TRUE`,
    `    END`,
    `    INPUT`,
    `      TYPE "TEL"`,
    `      NAME "Phone"`,
    `    END`,
    `    INPUT`,
    `      TYPE "TEXTAREA"`,
    `      NAME "Notes"`,
    `      PLACEHOLDER "Anything we should know?"`,
    `    END`,
    `    BUTTON`,
    `      TEXT "Request booking"`,
    `      ACTION "SUBMIT_FORM"`,
    `    END`,
    `  END FORM`,
    `END SECTION`,
  ].join("\n");
}

/** Alias kept for readability at call sites. */
export const validateSettings = validateBookingSettings;

/* ---------------- Reminders (queue model) ---------------- */

/**
 * Reminder schedule. Honest scope: this model only *queues*
 * reminders — it works out which are due and writes the message.
 * Actually sending needs the owner's own email/WhatsApp endpoint
 * (or a tap on the wa.me link), exactly like confirmations.
 */
export const BOOKING_REMINDER_NOTE =
  "Reminders are queued here only. Sending needs your own email or WhatsApp endpoint (or tapping the WhatsApp link) — nothing is sent automatically from this screen.";

export type ReminderChannel = "email" | "whatsapp";

/** One reminder rule: send `channel` this many hours before start. */
export interface ReminderRule {
  id: string;
  hoursBefore: number;
  channel: ReminderChannel;
  enabled: boolean;
}

/** The owner's reminder schedule. */
export interface ReminderConfig {
  enabled: boolean;
  rules: ReminderRule[];
}

export const DEFAULT_REMINDER_CONFIG: ReminderConfig = {
  enabled: true,
  rules: [
    { id: "24h-email", hoursBefore: 24, channel: "email", enabled: true },
    { id: "2h-whatsapp", hoursBefore: 2, channel: "whatsapp", enabled: true },
  ],
};

/** Stable key stored on a booking once a reminder has been sent. */
export function reminderKey(rule: ReminderRule): string {
  return rule.id.trim() !== "" ? rule.id : `${rule.hoursBefore}h-${rule.channel}`;
}

export function validateReminderConfig(config: ReminderConfig): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  for (const rule of config.rules) {
    if (!Number.isFinite(rule.hoursBefore) || rule.hoursBefore <= 0 || rule.hoursBefore > 24 * 30)
      errors.push(`Reminder "${rule.id || rule.channel}" must be between 1 hour and 30 days before the appointment.`);
    if (rule.channel !== "email" && rule.channel !== "whatsapp")
      errors.push(`Reminder "${rule.id}" has an unknown channel "${String(rule.channel)}" — use email or whatsapp.`);
    const key = reminderKey(rule);
    if (ids.has(key)) errors.push(`Two reminder rules share the id "${key}".`);
    ids.add(key);
  }
  return errors;
}

/** Coerce untrusted JSON (saved settings) into a reminder config. */
export function parseReminderConfig(value: unknown): ReminderConfig {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return { enabled: DEFAULT_REMINDER_CONFIG.enabled, rules: DEFAULT_REMINDER_CONFIG.rules.map((r) => ({ ...r })) };
  }
  const record = value as Record<string, unknown>;
  const rules: ReminderRule[] = [];
  if (Array.isArray(record.rules)) {
    for (const row of record.rules.slice(0, 10)) {
      if (row === null || typeof row !== "object") continue;
      const r = row as Record<string, unknown>;
      const hoursBefore = typeof r.hoursBefore === "number" ? r.hoursBefore : Number(r.hoursBefore);
      const channel = r.channel === "whatsapp" ? "whatsapp" : "email";
      if (!Number.isFinite(hoursBefore) || hoursBefore <= 0) continue;
      rules.push({
        id: typeof r.id === "string" && r.id.trim() !== "" ? r.id.slice(0, 40) : `${hoursBefore}h-${channel}`,
        hoursBefore,
        channel,
        enabled: r.enabled !== false,
      });
    }
  }
  return { enabled: record.enabled !== false, rules };
}

/** One reminder that is due to be sent now. */
export interface DueReminder {
  booking: Booking;
  rule: ReminderRule;
  /** Key to store via markReminderSent once sent. */
  key: string;
  channel: ReminderChannel;
  /** Where it goes: email address or phone number as booked. */
  to: string;
  /** ISO time the reminder became due. */
  dueAt: string;
  /** ISO appointment start (business local wall-clock, as booked). */
  startsAt: string;
}

function bookingStart(booking: Booking): Date {
  return new Date(`${booking.date}T${booking.start}:00`);
}

/**
 * Reminders due at `now`: confirmed bookings whose reminder time
 * has arrived but whose appointment has not started yet, not
 * already sent, with a reachable address for the channel
 * (WhatsApp needs a phone number). Sorted by due time. This is
 * the send queue — sending itself is the owner's endpoint.
 */
export function dueReminders(
  bookings: Booking[],
  now: Date = new Date(),
  config: ReminderConfig = DEFAULT_REMINDER_CONFIG,
): DueReminder[] {
  if (!config.enabled) return [];
  const rules = config.rules.filter((r) => r.enabled && r.hoursBefore > 0);
  const due: DueReminder[] = [];
  for (const booking of bookings) {
    if (booking.status !== "confirmed") continue;
    const start = bookingStart(booking);
    if (Number.isNaN(start.getTime()) || now.getTime() >= start.getTime()) continue;
    const sent = new Set(booking.remindersSent ?? []);
    for (const rule of rules) {
      const key = reminderKey(rule);
      if (sent.has(key)) continue;
      const dueAt = new Date(start.getTime() - rule.hoursBefore * 3600 * 1000);
      if (now.getTime() < dueAt.getTime()) continue;
      const to = rule.channel === "email" ? booking.email.trim() : booking.phone.trim();
      if (to === "") continue;
      if (rule.channel === "whatsapp" && to.replace(/[^0-9]/g, "").length < 7) continue;
      due.push({
        booking,
        rule,
        key,
        channel: rule.channel,
        to,
        dueAt: dueAt.toISOString(),
        startsAt: start.toISOString(),
      });
    }
  }
  return due.sort((a, b) => a.dueAt.localeCompare(b.dueAt) || a.key.localeCompare(b.key));
}

/** Record that a reminder was sent, so it never queues twice. */
export function markReminderSent(bookings: Booking[], bookingId: string, key: string): Booking[] {
  if (!bookings.some((b) => b.id === bookingId)) throw new Error(`Booking "${bookingId}" was not found.`);
  return bookings.map((b) => {
    if (b.id !== bookingId) return b;
    const sent = b.remindersSent ?? [];
    return sent.includes(key) ? b : { ...b, remindersSent: [...sent, key] };
  });
}

/** Mark a whole due queue as sent (after the endpoint confirms). */
export function markRemindersSent(bookings: Booking[], due: DueReminder[]): Booking[] {
  return due.reduce((all, item) => markReminderSent(all, item.booking.id, item.key), bookings);
}

function whatsappDigits(phone: string): string {
  const digits = phone.replace(/[^0-9]/g, "");
  return digits.startsWith("00") ? digits.slice(2) : digits;
}

/**
 * The reminder message for one booking, ready for the owner's
 * endpoint: email subject/text and a WhatsApp text + wa.me link
 * (null when the booking has no usable address for that channel).
 */
export function reminderMessage(
  booking: Booking,
  settings: Pick<BookingSettings, "businessName" | "timezone"> = { businessName: "", timezone: "Europe/London" },
): {
  text: string;
  email: { to: string; subject: string; text: string } | null;
  whatsapp: { to: string; text: string; url: string } | null;
} {
  const business = settings.businessName.trim() || "your appointment";
  const when = `${booking.date} at ${booking.start}–${booking.end} (${settings.timezone})`;
  const text =
    `Hello ${booking.customerName}, a reminder that your ${booking.serviceName} ` +
    `with ${business} is on ${when}. Reference ${booking.reference}. ` +
    `Need to change it? Reply quoting your reference.`;
  const digits = whatsappDigits(booking.phone);
  return {
    text,
    email: booking.email.trim()
      ? {
          to: booking.email.trim().toLowerCase(),
          subject: `Reminder: ${booking.serviceName} on ${booking.date} at ${booking.start} (${booking.reference})`,
          text: `${text}\n\n— ${business}`,
        }
      : null,
    whatsapp:
      digits.length >= 7
        ? { to: booking.phone.trim(), text, url: `https://wa.me/${digits}?text=${encodeURIComponent(text)}` }
        : null,
  };
}
