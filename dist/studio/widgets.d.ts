/**
 * Kelik Studio — Widget areas (shared, browser-safe).
 *
 * Named areas around the page (header top, sidebar, below
 * content, two footer columns) that hold small reusable blocks:
 * text, link lists, contact details, an image, or a whole menu.
 * Applying writes one stamped SECTION per area
 * (`ID "kelik-widgets-<area>"`) into each page, so re-saving
 * replaces exactly that section. An empty area removes its
 * section. Widgets render as plain Kelik — no runtime code.
 */
import { type SiteMenusState } from "./site-menus.js";
export type WidgetAreaId = "header-top" | "sidebar" | "below-content" | "footer-1" | "footer-2";
export declare const WIDGET_AREAS: {
    id: WidgetAreaId;
    label: string;
    hint: string;
}[];
export type WidgetType = "text" | "links" | "contact" | "image" | "menu";
export declare const WIDGET_TYPES: {
    id: WidgetType;
    label: string;
}[];
export interface Widget {
    id: string;
    type: WidgetType;
    title: string;
    /** text widget body. */
    body: string;
    /** links widget rows. */
    links: {
        label: string;
        url: string;
    }[];
    /** contact widget fields. */
    phone: string;
    email: string;
    address: string;
    /** image widget fields. */
    imageSrc: string;
    imageAlt: string;
    imageUrl: string;
    /** menu widget: which menu to show. */
    menuId: string;
}
export type WidgetAreasState = Record<WidgetAreaId, Widget[]>;
export declare const WIDGET_AREAS_EMPTY: WidgetAreasState;
export declare function newWidget(type: WidgetType): Widget;
export declare function validateWidgets(state: WidgetAreasState, menus?: SiteMenusState): string[];
export declare function addWidget(state: WidgetAreasState, area: WidgetAreaId, widget: Widget): WidgetAreasState;
export declare function updateWidget(state: WidgetAreasState, area: WidgetAreaId, widgetId: string, patch: Partial<Widget>): WidgetAreasState;
export declare function removeWidget(state: WidgetAreasState, area: WidgetAreaId, widgetId: string): WidgetAreasState;
export declare function moveWidget(state: WidgetAreasState, area: WidgetAreaId, widgetId: string, direction: "up" | "down"): WidgetAreasState;
/** The stamped SECTION one widget area writes into a page. */
export declare function renderWidgetArea(area: WidgetAreaId, widgets: Widget[], menus?: SiteMenusState, indent?: string, knownPagePaths?: readonly string[]): string;
/**
 * Apply one widget area to a page source. Empty area removes
 * its stamped section. Placement: header-top inside HEADER,
 * sidebar before MAIN, below-content before FOOTER (or END
 * BODY), footer columns inside FOOTER (created when missing).
 */
export declare function applyWidgetAreaToSource(source: string, area: WidgetAreaId, widgets: Widget[], menus?: SiteMenusState, knownPagePaths?: readonly string[]): {
    source: string;
    notes: string[];
};
/** Apply every widget area to one page source. */
export declare function applyWidgetsToSource(source: string, state: WidgetAreasState, menus?: SiteMenusState, knownPagePaths?: readonly string[]): {
    source: string;
    notes: string[];
};
/** Coerce untrusted JSON into widget-area state. */
export declare function parseWidgetAreas(value: unknown): WidgetAreasState;
