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
}
export interface BookingSlot {
    date: string;
    start: string;
    end: string;
    /** Places still free in this slot. */
    placesLeft: number;
}
export declare const BOOKING_DEFAULTS: BookingSettings;
export declare function timeToMinutes(time: string): number;
export declare function minutesToTime(minutes: number): string;
/** Weekday (0=Sunday) of an ISO date, timezone-proof via UTC noon. */
export declare function weekdayOf(date: string): number;
export declare function validateService(service: BookingService): string[];
export declare function validateBookingSettings(settings: BookingSettings): string[];
/**
 * Free slots for one service on one date. A slot is offered only
 * when the whole appointment (+ buffer) fits inside an
 * availability window, the date is not blacked out, notice and
 * advance limits pass, and fewer than `capacity` live bookings
 * overlap it. `now` is injected for testability; times are the
 * business's local wall-clock times.
 */
export declare function availableSlots(settings: BookingSettings, bookings: Booking[], serviceId: string, date: string, now?: Date): BookingSlot[];
/** Slots for a run of days (calendar view), keyed by ISO date. */
export declare function availableSlotsRange(settings: BookingSettings, bookings: Booking[], serviceId: string, fromDate: string, days: number, now?: Date): Record<string, BookingSlot[]>;
/** Month calendar cells (Mon-first weeks) with slot counts. */
export declare function bookingCalendar(settings: BookingSettings, bookings: Booking[], serviceId: string, year: number, month: number, // 1-12
now?: Date): {
    date: string;
    inMonth: boolean;
    slots: number;
    blackout: boolean;
}[];
/**
 * Refuse card data anywhere in a booking payload. Kelik bookings
 * confirm appointments; they never collect payment details.
 */
export declare function assertNoCardData(payload: Record<string, unknown>): void;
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
export declare function createBooking(settings: BookingSettings, bookings: Booking[], request: BookingRequest, options?: {
    autoConfirm?: boolean;
    now?: Date;
    id?: string;
}): Booking;
export declare function setBookingStatus(bookings: Booking[], id: string, status: BookingStatus): Booking[];
/** Upcoming live bookings, soonest first (the Studio diary). */
export declare function upcomingBookings(bookings: Booking[], fromDate: string): Booking[];
export declare function bookingConfirmation(settings: BookingSettings, booking: Booking): {
    subject: string;
    text: string;
};
/** A calendar (.ics) file the customer can add to their phone. */
export declare function bookingIcs(settings: BookingSettings, booking: Booking): string;
/**
 * Kelik source for a booking-request section to drop on a page:
 * service choices come from real settings, and the form posts to
 * the owner's endpoint (or stays honestly unconnected). Live
 * slot-picking needs the owner's backend running this model;
 * the static form collects the request.
 */
export declare function bookingFormSource(settings: BookingSettings, endpoint?: string): string;
/** Alias kept for readability at call sites. */
export declare const validateSettings: typeof validateBookingSettings;
