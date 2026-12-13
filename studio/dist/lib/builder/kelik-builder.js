/**
 * Kelik Builder — the visual page builder inside Kelik Studio.
 *
 * Layering (kept explicit in every label the UI shows): Kelik the
 * *language* is the agent-safe programming language / compiler /
 * engine; Kelik Studio is the CMS built on top of it, and Kelik
 * Builder is Studio's visual editor. Builder never invents a second
 * document model — every block is ordinary Kelik language source
 * (a top-level BODY node), every edit goes through the studio-core
 * parse → mutate → print path, and Save writes the `.kelik` source
 * file underneath. Publish is gated on the language layer's own
 * checks: compile diagnostics plus the proof record `kelik verify`
 * recomputes.
 *
 * This module is the pure model: block palette, block operations,
 * undo/redo history, colour-contrast and 8-point spacing validation,
 * and the save / publish / rollback version model. It imports only
 * studio-core and the proof contrast maths — no DOM, no Node — so it
 * runs identically in tests and in the browser Studio.
 */
import { contrastRatio } from "../proof.js";
import { insertFragmentIntoContainer } from "../studio/builder-remaining.js";
import { copySection, deleteSection, getSectionStyleProps, insertSnippet, listSections, moveSection, setSectionProp, setSectionText, } from "./studio-core.js";
function block(id, name, description, category, lines) {
    return { id, name, description, category, source: `${lines.join("\n")}\n` };
}
/**
 * The Kelik Builder palette. Every block is a SECTION (so colour,
 * spacing and alignment props always apply) wrapping plain Kelik
 * commands, uses 8-point spacing throughout, carries alt text on
 * every image, and compiles with zero errors on any page — the test
 * suite inserts each block into a page and compiles the result.
 * Placeholder prices/photos are the owner's to replace; Builder
 * never presents them as real facts.
 */
export const BLOCK_PALETTE = [
    block("section", "Section", "An empty section container — drag blocks inside it, style the band.", "Layout", [
        "SECTION",
        '    PADDING "64px 24px"',
        '    P "Drop blocks here — drag a heading, text or button from the palette into this section."',
        "END SECTION",
    ]),
    block("container", "Container", "An empty container box — drag blocks inside it, give it your own class.", "Layout", [
        "SECTION",
        '    PADDING "32px 24px"',
        "    DIV",
        '        PADDING "32px"',
        '        P "Drop blocks here — drag a heading, text or button from the palette into this container."',
        "    END DIV",
        "END SECTION",
    ]),
    block("heading", "Heading", "Just a heading — add a Text block under it only if you want one.", "Content", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Your heading here"',
        "END SECTION",
    ]),
    block("text", "Text", "A paragraph of body text.", "Content", [
        "SECTION",
        '    PADDING "32px 24px"',
        '    P "Write your text here. Keep it short, clear and in your own words — visitors skim, so lead with the point."',
        "END SECTION",
    ]),
    block("image", "Image", "A photo with alt text and a caption.", "Media", [
        "SECTION",
        '    PADDING "32px 24px"',
        "    IMAGE",
        '        SOURCE "images/your-photo.jpg"',
        '        ALT "Describe this photo for screen readers"',
        '        CAPTION "A short caption for the photo"',
        '        RADIUS "16px"',
        "    END IMAGE",
        "END SECTION",
    ]),
    block("button", "Button", "One clear call to action.", "Content", [
        "SECTION",
        '    PADDING "32px 24px"',
        '    ALIGN "center"',
        "    LINK",
        '        TEXT "Get started"',
        '        URL "#get-in-touch"',
        '        BACKGROUND "#0B3D66"',
        '        COLOR "#FFFFFF"',
        '        PADDING "16px 24px"',
        '        RADIUS "8px"',
        "    END LINK",
        "END SECTION",
    ]),
    block("columns", "Columns", "Two side-by-side columns.", "Layout", [
        "SECTION",
        '    PADDING "48px 24px"',
        "    COLUMNS",
        "        DIV",
        '            BACKGROUND "#F5F8FC"',
        '            RADIUS "16px"',
        '            PADDING "24px"',
        '            H3 "First column"',
        '            P "What belongs in the first column."',
        "        END DIV",
        "        DIV",
        '            BACKGROUND "#F5F8FC"',
        '            RADIUS "16px"',
        '            PADDING "24px"',
        '            H3 "Second column"',
        '            P "What belongs in the second column."',
        "        END DIV",
        "    END COLUMNS",
        "END SECTION",
    ]),
    block("product-grid", "Product grid", "Product cards with prices (display only).", "Commerce", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Products"',
        "    COLUMNS",
        "        DIV",
        '            BACKGROUND "#FFFFFF"',
        '            BORDER "1px solid #D9E2EC"',
        '            RADIUS "16px"',
        '            PADDING "24px"',
        "            IMAGE",
        '                SOURCE "images/product-one.jpg"',
        '                ALT "First product photo"',
        '                RADIUS "8px"',
        "            END IMAGE",
        '            H3 "First product"',
        '            TEXT "£10.00"',
        '            P "A short line about this product."',
        "        END DIV",
        "        DIV",
        '            BACKGROUND "#FFFFFF"',
        '            BORDER "1px solid #D9E2EC"',
        '            RADIUS "16px"',
        '            PADDING "24px"',
        "            IMAGE",
        '                SOURCE "images/product-two.jpg"',
        '                ALT "Second product photo"',
        '                RADIUS "8px"',
        "            END IMAGE",
        '            H3 "Second product"',
        '            TEXT "£15.00"',
        '            P "A short line about this product."',
        "        END DIV",
        "        DIV",
        '            BACKGROUND "#FFFFFF"',
        '            BORDER "1px solid #D9E2EC"',
        '            RADIUS "16px"',
        '            PADDING "24px"',
        "            IMAGE",
        '                SOURCE "images/product-three.jpg"',
        '                ALT "Third product photo"',
        '                RADIUS "8px"',
        "            END IMAGE",
        '            H3 "Third product"',
        '            TEXT "£20.00"',
        '            P "A short line about this product."',
        "        END DIV",
        "    END COLUMNS",
        "END SECTION",
    ]),
    block("form", "Form", "Enquiry form (point ACTION at your own endpoint).", "Engagement", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Get in touch"',
        '    P "Tell us what you need and we will reply within one working day."',
        '    FORM "Send an enquiry"',
        "        // TODO: replace this endpoint with your own form endpoint,",
        '        // or use ACTION "web3forms" with your KEY.',
        '        ACTION "https://example.com/api/enquiries"',
        '        SUBJECT "Website enquiry"',
        "        INPUT",
        '            TYPE "TEXT"',
        '            NAME "Your name"',
        "            REQUIRED TRUE",
        "        END INPUT",
        "        INPUT",
        '            TYPE "EMAIL"',
        '            NAME "Email address"',
        "            REQUIRED TRUE",
        "        END INPUT",
        "        INPUT",
        '            TYPE "TEXTAREA"',
        '            NAME "Message"',
        '            PLACEHOLDER "How can we help?"',
        "        END INPUT",
        "        BUTTON",
        '            TEXT "Send enquiry"',
        '            ACTION "SUBMIT_FORM"',
        "        END BUTTON",
        "    END FORM",
        "END SECTION",
    ]),
    block("video", "Video", "A video with a poster frame and title.", "Media", [
        "SECTION",
        '    PADDING "32px 24px"',
        "    VIDEO",
        '        SOURCE "videos/your-video.mp4"',
        '        POSTER "images/video-poster.jpg"',
        '        TITLE "Describe this video"',
        "    END VIDEO",
        "END SECTION",
    ]),
    block("spacer", "Spacer", "Breathing room between blocks (8-point steps).", "Layout", [
        "SECTION",
        '    PADDING "32px 24px"',
        "END SECTION",
    ]),
    block("testimonial", "Testimonial", "One customer quote.", "Content", [
        "SECTION",
        '    BACKGROUND "#F5F8FC"',
        '    PADDING "48px 24px"',
        '    ALIGN "center"',
        '    P "\\"Brilliant from start to finish — clear, calm and professional.\\""',
        '    TEXT "— A happy customer"',
        "END SECTION",
    ]),
    block("google-reviews", "Google reviews", "Google-reviews carousel: EXCELLENT header with the Google G, stars, based-on count and avatar review cards (replace with your real reviews).", "Engagement", [
        'SECTION',
        '    PADDING "64px 24px"',
        '    ALIGN "center"',
        '    H2 "Customer Reviews"',
        '    P "See what our customers say about us!"',
        '    DIV',
        '        DISPLAY "flex"',
        '        JUSTIFY "center"',
        '        ALIGNITEMS "center"',
        '        GAP "12px"',
        '        LINK',
        '            TEXT "Google reviews"',
        '            ICON "google"',
        '            ICONSIZE "34px"',
        '            ICONONLY TRUE',
        '            URL "https://www.google.com/maps"',
        '        END',
        '        DIV',
        '            ALIGN "left"',
        '            P',
        '                TEXT "EXCELLENT"',
        '                WEIGHT "800"',
        '                SIZE "22px"',
        '                COLOR "#14213D"',
        '            END',
        '            P',
        '                TEXT "★★★★★"',
        '                COLOR "#B45309"',
        '                SIZE "20px"',
        '            END',
        '        END',
        '    END',
        '    P "Based on your real review count — edit this line"',
        '    CAROUSEL',
        '        VISIBLE "3"',
        '        ALIGN "left"',
        '        DIV',
        '            BACKGROUND "#FFFFFF"',
        '            BORDER "1px solid #E2E8F0"',
        '            RADIUS "16px"',
        '            SHADOW "soft"',
        '            PADDING "24px"',
        '            ALIGN "left"',
        '            DIV',
        '                DISPLAY "flex"',
        '                JUSTIFY "start"',
        '                ALIGNITEMS "center"',
        '                GAP "12px"',
        '                DIV',
        '                    BACKGROUND "#14213D"',
        '                    COLOR "#FFFFFF"',
        '                    WIDTH "46px"',
        '                    HEIGHT "46px"',
        '                    RADIUS "999px"',
        '                    ALIGN "center"',
        '                    MARGIN "0"',
        '                    PADDING "11px 0"',
        '                    FLEXSHRINK "0"',
        '                    TEXT',
        '                        TEXT "?"',
        '                        WEIGHT "800"',
        '                        SIZE "16px"',
        '                    END',
        '                END',
        '                DIV',
        '                    P',
        '                        TEXT "Reviewer 1 name"',
        '                        WEIGHT "700"',
        '                        SIZE "16px"',
        '                    END',
        '                    P',
        '                        TEXT "★★★★★"',
        '                        COLOR "#B45309"',
        '                        SIZE "15px"',
        '                    END',
        '                END',
        '                DIV',
        '                    MARGIN "0 0 0 auto"',
        '                    LINK',
        '                        TEXT "Google review"',
        '                        ICON "google"',
        '                        ICONSIZE "22px"',
        '                        ICONONLY TRUE',
        '                        URL "https://www.google.com/maps"',
        '                    END',
        '                END',
        '            END',
        '            P "Replace with a real review a customer actually gave you."',
        '            P',
        '                TEXT "Google review"',
        '                COLOR "#475569"',
        '                SIZE "13px"',
        '            END',
        '        END',
        '        DIV',
        '            BACKGROUND "#FFFFFF"',
        '            BORDER "1px solid #E2E8F0"',
        '            RADIUS "16px"',
        '            SHADOW "soft"',
        '            PADDING "24px"',
        '            ALIGN "left"',
        '            DIV',
        '                DISPLAY "flex"',
        '                JUSTIFY "start"',
        '                ALIGNITEMS "center"',
        '                GAP "12px"',
        '                DIV',
        '                    BACKGROUND "#14213D"',
        '                    COLOR "#FFFFFF"',
        '                    WIDTH "46px"',
        '                    HEIGHT "46px"',
        '                    RADIUS "999px"',
        '                    ALIGN "center"',
        '                    MARGIN "0"',
        '                    PADDING "11px 0"',
        '                    FLEXSHRINK "0"',
        '                    TEXT',
        '                        TEXT "?"',
        '                        WEIGHT "800"',
        '                        SIZE "16px"',
        '                    END',
        '                END',
        '                DIV',
        '                    P',
        '                        TEXT "Reviewer 2 name"',
        '                        WEIGHT "700"',
        '                        SIZE "16px"',
        '                    END',
        '                    P',
        '                        TEXT "★★★★★"',
        '                        COLOR "#B45309"',
        '                        SIZE "15px"',
        '                    END',
        '                END',
        '                DIV',
        '                    MARGIN "0 0 0 auto"',
        '                    LINK',
        '                        TEXT "Google review"',
        '                        ICON "google"',
        '                        ICONSIZE "22px"',
        '                        ICONONLY TRUE',
        '                        URL "https://www.google.com/maps"',
        '                    END',
        '                END',
        '            END',
        '            P "Replace with a real review a customer actually gave you."',
        '            P',
        '                TEXT "Google review"',
        '                COLOR "#475569"',
        '                SIZE "13px"',
        '            END',
        '        END',
        '        DIV',
        '            BACKGROUND "#FFFFFF"',
        '            BORDER "1px solid #E2E8F0"',
        '            RADIUS "16px"',
        '            SHADOW "soft"',
        '            PADDING "24px"',
        '            ALIGN "left"',
        '            DIV',
        '                DISPLAY "flex"',
        '                JUSTIFY "start"',
        '                ALIGNITEMS "center"',
        '                GAP "12px"',
        '                DIV',
        '                    BACKGROUND "#14213D"',
        '                    COLOR "#FFFFFF"',
        '                    WIDTH "46px"',
        '                    HEIGHT "46px"',
        '                    RADIUS "999px"',
        '                    ALIGN "center"',
        '                    MARGIN "0"',
        '                    PADDING "11px 0"',
        '                    FLEXSHRINK "0"',
        '                    TEXT',
        '                        TEXT "?"',
        '                        WEIGHT "800"',
        '                        SIZE "16px"',
        '                    END',
        '                END',
        '                DIV',
        '                    P',
        '                        TEXT "Reviewer 3 name"',
        '                        WEIGHT "700"',
        '                        SIZE "16px"',
        '                    END',
        '                    P',
        '                        TEXT "★★★★★"',
        '                        COLOR "#B45309"',
        '                        SIZE "15px"',
        '                    END',
        '                END',
        '                DIV',
        '                    MARGIN "0 0 0 auto"',
        '                    LINK',
        '                        TEXT "Google review"',
        '                        ICON "google"',
        '                        ICONSIZE "22px"',
        '                        ICONONLY TRUE',
        '                        URL "https://www.google.com/maps"',
        '                    END',
        '                END',
        '            END',
        '            P "Replace with a real review a customer actually gave you."',
        '            P',
        '                TEXT "Google review"',
        '                COLOR "#475569"',
        '                SIZE "13px"',
        '            END',
        '        END',
        '    END',
        'END SECTION',
    ]),
    block("pricing", "Pricing", "Three price cards with feature lists.", "Commerce", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Prices"',
        '    P "Clear pricing, agreed before we start."',
        "    COLUMNS",
        "        DIV",
        '            BACKGROUND "#FFFFFF"',
        '            BORDER "1px solid #D9E2EC"',
        '            RADIUS "16px"',
        '            PADDING "24px"',
        '            H3 "Starter"',
        '            TEXT "£50"',
        "            LIST",
        '                ITEM "First feature"',
        '                ITEM "Second feature"',
        '                ITEM "Email support"',
        "            END LIST",
        "            LINK",
        '                TEXT "Choose Starter"',
        '                URL "#get-in-touch"',
        '                PADDING "16px 24px"',
        "            END LINK",
        "        END DIV",
        "        DIV",
        '            BACKGROUND "#0B3D66"',
        '            COLOR "#FFFFFF"',
        '            RADIUS "16px"',
        '            PADDING "24px"',
        '            H3 "Standard"',
        '            TEXT "£100"',
        "            LIST",
        '                ITEM "Everything in Starter"',
        '                ITEM "Priority booking"',
        '                ITEM "Phone support"',
        "            END LIST",
        "            LINK",
        '                TEXT "Choose Standard"',
        '                URL "#get-in-touch"',
        '                BACKGROUND "#F59E0B"',
        '                COLOR "#1A1A1A"',
        '                PADDING "16px 24px"',
        '                RADIUS "8px"',
        "            END LINK",
        "        END DIV",
        "        DIV",
        '            BACKGROUND "#FFFFFF"',
        '            BORDER "1px solid #D9E2EC"',
        '            RADIUS "16px"',
        '            PADDING "24px"',
        '            H3 "Premium"',
        '            TEXT "£200"',
        "            LIST",
        '                ITEM "Everything in Standard"',
        '                ITEM "Same-week start"',
        '                ITEM "Dedicated contact"',
        "            END LIST",
        "            LINK",
        '                TEXT "Choose Premium"',
        '                URL "#get-in-touch"',
        '                PADDING "16px 24px"',
        "            END LINK",
        "        END DIV",
        "    END COLUMNS",
        "END SECTION",
    ]),
    block("faq", "FAQ", "Collapsible questions and answers.", "Content", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Common questions"',
        "    ACCORDION",
        '        ITEM "How do I book?"',
        '            P "Send the enquiry form or call us, and we will agree a time that suits you."',
        "        END ITEM",
        '        ITEM "How much does it cost?"',
        '            P "Prices are listed on this page and agreed before we start — no hidden extras."',
        "        END ITEM",
        '        ITEM "Which areas do you cover?"',
        '            P "We cover the local area and nearby towns. Ask us about your postcode."',
        "        END ITEM",
        "    END ACCORDION",
        "END SECTION",
    ]),
    block("gallery", "Gallery", "A photo gallery with alt text on every photo.", "Media", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Gallery"',
        "    MOSAIC",
        "        IMAGE",
        '            SOURCE "images/gallery-one.jpg"',
        '            ALT "First gallery photo"',
        '            CAPTION "First photo"',
        "        END IMAGE",
        "        IMAGE",
        '            SOURCE "images/gallery-two.jpg"',
        '            ALT "Second gallery photo"',
        '            CAPTION "Second photo"',
        "        END IMAGE",
        "        IMAGE",
        '            SOURCE "images/gallery-three.jpg"',
        '            ALT "Third gallery photo"',
        '            CAPTION "Third photo"',
        "        END IMAGE",
        "    END MOSAIC",
        "END SECTION",
    ]),
    block("countdown", "Countdown", "A countdown to a date you set.", "Engagement", [
        "SECTION",
        '    BACKGROUND "#14213D"',
        '    COLOR "#FFFFFF"',
        '    PADDING "48px 24px"',
        '    ALIGN "center"',
        '    COUNTDOWN "2027-12-24T09:00"',
        '        LABEL "Our offer ends in"',
        '        DONE "This offer has ended"',
        "    END COUNTDOWN",
        "END SECTION",
    ]),
    block("contact-map", "Contact & map", "Address, phone, email and a maps link.", "Engagement", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Visit us"',
        '    P "Your business, 1 Example Street, Your Town. Replace this with your real address."',
        "    LINK",
        '        TEXT "Call us"',
        '        URL "tel:+447000000000"',
        '        PADDING "16px 24px"',
        "    END LINK",
        "    LINK",
        '        TEXT "Email us"',
        '        URL "mailto:hello@example.com"',
        '        PADDING "16px 24px"',
        "    END LINK",
        "    LINK",
        '        TEXT "Open in Maps"',
        '        URL "https://maps.google.com/?q=Example+Street"',
        '        PADDING "16px 24px"',
        "    END LINK",
        "END SECTION",
    ]),
    block("slider", "Slider", "Image slider with arrows, dots and auto-advance.", "Media", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Gallery"',
        "    CAROUSEL",
        "        SLIDE",
        '            SOURCE "images/slide-one.jpg"',
        '            ALT "Describe the first slide"',
        '            CAPTION "First slide"',
        "        END SLIDE",
        "        SLIDE",
        '            SOURCE "images/slide-two.jpg"',
        '            ALT "Describe the second slide"',
        '            CAPTION "Second slide"',
        "        END SLIDE",
        "        SLIDE",
        '            SOURCE "images/slide-three.jpg"',
        '            ALT "Describe the third slide"',
        '            CAPTION "Third slide"',
        "        END SLIDE",
        "    END CAROUSEL",
        "END SECTION",
    ]),
    block("tabs", "Tabs", "Tabbed panels visitors can switch between.", "Content", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Choose an option"',
        "    TABS",
        '        TAB "First"',
        '            P "Content for the first tab."',
        "        END TAB",
        '        TAB "Second"',
        '            P "Content for the second tab."',
        "        END TAB",
        "    END TABS",
        "END SECTION",
    ]),
    block("accordion", "Accordion", "Collapsible questions and answers.", "Content", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Common questions"',
        "    ACCORDION",
        '        ITEM "First question?"',
        '            P "The answer, in plain words."',
        "        END ITEM",
        '        ITEM "Second question?"',
        '            P "Another clear answer."',
        "        END ITEM",
        "    END ACCORDION",
        "END SECTION",
    ]),
    block("query-posts", "Latest posts (query loop)", "A QUERY loop that lists your newest posts automatically — one card per post, sorted and limited at build time.", "Content", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Latest posts"',
        '    QUERY "posts" LIMIT "3" SORT "date" ORDER "desc"',
        "        TEMPLATE",
        '            H3 "{title}"',
        '            P "{excerpt}"',
        "        END TEMPLATE",
        "    END QUERY",
        "END SECTION",
    ]),
    block("custom-code", "Custom code", "Your own HTML/CSS/JS in a sandboxed Kelik component. Marked unverified in the proof report.", "Engagement", [
        "SECTION",
        '    PADDING "32px 24px"',
        '    CUSTOM "my-widget"',
        '        HEIGHT "320px"',
        '        CODE "<div style=\\"font-family:sans-serif;padding:24px\\">Your custom code here</div>"',
        "    END CUSTOM",
        "END SECTION",
    ]),
    block("shop", "Shop", "Products with cart and checkout (Cash on Delivery on).", "Commerce", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Shop"',
        '    SHOP "main"',
        '        CURRENCY "£"',
        "        COD TRUE",
        "        ACCOUNTS TRUE",
        '        PRODUCT "first-product"',
        '            NAME "First product"',
        '            PRICE "10.00"',
        '            STOCK "10"',
        '            DESCRIPTION "A short line about this product."',
        "        END PRODUCT",
        '        PRODUCT "second-product"',
        '            NAME "Second product"',
        '            PRICE "15.00"',
        '            STOCK "10"',
        '            DESCRIPTION "A short line about this product."',
        "        END PRODUCT",
        "    END SHOP",
        "END SECTION",
    ]),
    block("list", "List", "A bulleted list of points.", "Content", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "What is included"',
        "    LIST",
        '        ITEM "First point — replace with your own words"',
        '        ITEM "Second point"',
        '        ITEM "Third point"',
        "    END LIST",
        "END SECTION",
    ]),
    block("quote", "Quote", "A pull-quote with room for who said it.", "Content", [
        "SECTION",
        '    PADDING "48px 24px"',
        "    DIV",
        '        BACKGROUND "#F5F8FC"',
        '        BORDERLEFT "4px solid #0B3D66"',
        '        PADDING "24px"',
        '        P "\\"Your quote here — replace this with words someone actually said.\\""',
        '        TEXT "— Name of the person quoted"',
        "    END DIV",
        "END SECTION",
    ]),
    block("table", "Table", "A simple table with a header row.", "Content", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Details"',
        "    TABLE",
        "        ROW",
        '            CELL "First column"',
        '            CELL "Second column"',
        "        END ROW",
        "        ROW",
        '            CELL "First row, first cell"',
        '            CELL "First row, second cell"',
        "        END ROW",
        "        ROW",
        '            CELL "Second row, first cell"',
        '            CELL "Second row, second cell"',
        "        END ROW",
        "    END TABLE",
        "END SECTION",
    ]),
    block("code", "Code", "Code shown as text — never run.", "Content", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Code"',
        '    CODE "Your code here\\nSecond line of code"',
        "END SECTION",
    ]),
    block("details", "Details", "One collapsible detail visitors can open.", "Content", [
        "SECTION",
        '    PADDING "48px 24px"',
        "    ACCORDION",
        '        ITEM "More detail"',
        '            P "The detail, in plain words. Replace this with your own text."',
        "        END ITEM",
        "    END ACCORDION",
        "END SECTION",
    ]),
    block("separator", "Separator", "A divider: a ruled line between blocks.", "Layout", [
        "SECTION",
        '    PADDING "16px 24px"',
        "    DIV",
        '        BORDERTOP "1px solid #D9E2EC"',
        "    END DIV",
        "END SECTION",
    ]),
    block("buttons", "Buttons", "A row of buttons that wraps on small screens.", "Content", [
        "SECTION",
        '    PADDING "32px 24px"',
        "    DIV",
        '        DISPLAY "flex"',
        '        WRAP "true"',
        '        GAP "16px"',
        '        JUSTIFY "center"',
        "        LINK",
        '            TEXT "Get started"',
        '            URL "#get-in-touch"',
        '            BACKGROUND "#0B3D66"',
        '            COLOR "#FFFFFF"',
        '            PADDING "16px 24px"',
        '            RADIUS "8px"',
        "        END LINK",
        "        LINK",
        '            TEXT "Learn more"',
        '            URL "#learn-more"',
        '            BACKGROUND "#FFFFFF"',
        '            COLOR "#0B3D66"',
        '            BORDER "1px solid #0B3D66"',
        '            PADDING "16px 24px"',
        '            RADIUS "8px"',
        "        END LINK",
        "    END DIV",
        "END SECTION",
    ]),
    block("media-text", "Media & text", "A photo beside heading, text and a link.", "Media", [
        "SECTION",
        '    PADDING "48px 24px"',
        "    COLUMNS",
        "        DIV",
        "            IMAGE",
        '                SOURCE "images/your-photo.jpg"',
        '                ALT "Describe this photo for screen readers"',
        '                RADIUS "16px"',
        "            END IMAGE",
        "        END DIV",
        "        DIV",
        '            PADDING "24px"',
        '            H2 "Heading beside the photo"',
        '            P "One short paragraph about what the photo shows and why it matters."',
        "            LINK",
        '                TEXT "Learn more"',
        '                URL "#learn-more"',
        '                PADDING "16px 24px"',
        "            END LINK",
        "        END DIV",
        "    END COLUMNS",
        "END SECTION",
    ]),
    block("cover", "Cover", "Full-width photo with heading and action over it.", "Media", [
        "SECTION",
        '    BACKGROUND "#0B3D66"',
        '    BACKGROUNDIMAGE "images/your-cover.jpg"',
        '    OVERLAY "dark"',
        '    BGALT "Describe this cover photo for screen readers"',
        '    COLOR "#FFFFFF"',
        '    PADDING "96px 24px"',
        '    ALIGN "center"',
        '    H2 "Your cover heading"',
        '    P "One clear sentence over the photo."',
        "    LINK",
        '        TEXT "Get started"',
        '        URL "#get-in-touch"',
        '        BACKGROUND "#F59E0B"',
        '        COLOR "#1A1A1A"',
        '        PADDING "16px 24px"',
        '        RADIUS "8px"',
        "    END LINK",
        "END SECTION",
    ]),
    block("row", "Row", "Items side by side in a row (wraps when narrow).", "Layout", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Row heading"',
        "    DIV",
        '        DISPLAY "flex"',
        '        DIRECTION "row"',
        '        WRAP "true"',
        '        GAP "16px"',
        '        JUSTIFY "start"',
        '        ALIGNITEMS "stretch"',
        "        DIV",
        '            BACKGROUND "#F5F8FC"',
        '            RADIUS "16px"',
        '            PADDING "24px"',
        '            TEXT "First item"',
        "        END DIV",
        "        DIV",
        '            BACKGROUND "#F5F8FC"',
        '            RADIUS "16px"',
        '            PADDING "24px"',
        '            TEXT "Second item"',
        "        END DIV",
        "        DIV",
        '            BACKGROUND "#F5F8FC"',
        '            RADIUS "16px"',
        '            PADDING "24px"',
        '            TEXT "Third item"',
        "        END DIV",
        "    END DIV",
        "END SECTION",
    ]),
    block("stack", "Stack", "Heading, text and action stacked with even gaps.", "Layout", [
        "SECTION",
        '    PADDING "48px 24px"',
        "    DIV",
        '        DISPLAY "flex"',
        '        DIRECTION "column"',
        '        GAP "16px"',
        '        ALIGNITEMS "start"',
        '        H2 "Stack heading"',
        '        P "Text stacked under the heading with an even gap."',
        "        LINK",
        '            TEXT "Get started"',
        '            URL "#get-in-touch"',
        '            BACKGROUND "#0B3D66"',
        '            COLOR "#FFFFFF"',
        '            PADDING "16px 24px"',
        '            RADIUS "8px"',
        "        END LINK",
        "    END DIV",
        "END SECTION",
    ]),
    block("grid", "Grid", "Cards in a two-column grid with even gaps.", "Layout", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Grid heading"',
        "    DIV",
        '        DISPLAY "grid"',
        '        RATIOS "1fr,1fr"',
        '        GAP "24px"',
        "        DIV",
        '            BACKGROUND "#F5F8FC"',
        '            RADIUS "16px"',
        '            PADDING "24px"',
        '            H3 "First card"',
        '            P "What belongs in the first card."',
        "        END DIV",
        "        DIV",
        '            BACKGROUND "#F5F8FC"',
        '            RADIUS "16px"',
        '            PADDING "24px"',
        '            H3 "Second card"',
        '            P "What belongs in the second card."',
        "        END DIV",
        "        DIV",
        '            BACKGROUND "#F5F8FC"',
        '            RADIUS "16px"',
        '            PADDING "24px"',
        '            H3 "Third card"',
        '            P "What belongs in the third card."',
        "        END DIV",
        "        DIV",
        '            BACKGROUND "#F5F8FC"',
        '            RADIUS "16px"',
        '            PADDING "24px"',
        '            H3 "Fourth card"',
        '            P "What belongs in the fourth card."',
        "        END DIV",
        "    END DIV",
        "END SECTION",
    ]),
    block("file-download", "File / download", "A download button (point it at your own file).", "Media", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Download"',
        '    P "Describe the file here so visitors know what they are downloading."',
        "    // TODO: replace this path with your own uploaded file.",
        "    LINK",
        '        TEXT "Download the file (PDF)"',
        '        URL "files/your-file.pdf"',
        '        BACKGROUND "#0B3D66"',
        '        COLOR "#FFFFFF"',
        '        PADDING "16px 24px"',
        '        RADIUS "8px"',
        "    END LINK",
        "END SECTION",
    ]),
    block("social-links", "Social links", "Links to your social profiles (replace the handles).", "Engagement", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Social links"',
        "    // TODO: replace each your-handle with your own profile handle,",
        "    // and delete any profile you do not use.",
        "    DIV",
        '        DISPLAY "flex"',
        '        WRAP "true"',
        '        GAP "16px"',
        "        LINK",
        '            TEXT "Instagram"',
        '            URL "https://www.instagram.com/your-handle"',
        '            BACKGROUND "#F5F8FC"',
        '            COLOR "#0B3D66"',
        '            PADDING "16px 24px"',
        '            RADIUS "8px"',
        "        END LINK",
        "        LINK",
        '            TEXT "Facebook"',
        '            URL "https://www.facebook.com/your-handle"',
        '            BACKGROUND "#F5F8FC"',
        '            COLOR "#0B3D66"',
        '            PADDING "16px 24px"',
        '            RADIUS "8px"',
        "        END LINK",
        "        LINK",
        '            TEXT "YouTube"',
        '            URL "https://www.youtube.com/@your-handle"',
        '            BACKGROUND "#F5F8FC"',
        '            COLOR "#0B3D66"',
        '            PADDING "16px 24px"',
        '            RADIUS "8px"',
        "        END LINK",
        "    END DIV",
        "END SECTION",
    ]),
    block("search", "Search", "Search form (point ACTION at your own search endpoint).", "Engagement", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Search"',
        '    FORM "Search this site"',
        "        // TODO: replace this endpoint with your own search endpoint.",
        '        ACTION "https://example.com/api/search"',
        "        INPUT",
        '            TYPE "TEXT"',
        '            NAME "Search"',
        '            PLACEHOLDER "What are you looking for?"',
        "        END INPUT",
        "        BUTTON",
        '            TEXT "Search"',
        '            ACTION "SUBMIT_FORM"',
        "        END BUTTON",
        "    END FORM",
        "END SECTION",
    ]),
    block("latest-posts", "Latest posts", "Your newest posts, newest first (from your blog posts).", "Content", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Latest posts"',
        '    QUERY "posts" LIMIT "3" SORT "date" ORDER "desc"',
        "        TEMPLATE",
        "            DIV",
        '                BACKGROUND "#F5F8FC"',
        '                RADIUS "16px"',
        '                PADDING "24px"',
        '                H3 "{title}"',
        '                TEXT "{date_label}"',
        '                P "{excerpt}"',
        "                LINK",
        '                    TEXT "Read more"',
        '                    URL "{url}"',
        '                    PADDING "16px 24px"',
        "                END LINK",
        "            END DIV",
        "        END TEMPLATE",
        '        EMPTY "No posts yet — check back soon."',
        "    END QUERY",
        "END SECTION",
    ]),
    block("navigation", "Navigation", "Site navigation links (replace with your pages).", "Layout", [
        "SECTION",
        '    PADDING "32px 24px"',
        "    NAV",
        '        ARIA "Site"',
        "        // TODO: replace these with your own pages.",
        "        LINK",
        '            TEXT "Home"',
        '            URL "/"',
        "        END LINK",
        "        LINK",
        '            TEXT "About"',
        '            URL "/about"',
        "        END LINK",
        "        LINK",
        '            TEXT "Contact"',
        '            URL "/contact"',
        "        END LINK",
        "    END NAV",
        "END SECTION",
    ]),
    block("site-identity", "Site title, logo & tagline", "Your logo beside your site title and tagline.", "Layout", [
        "SECTION",
        '    PADDING "32px 24px"',
        "    DIV",
        '        DISPLAY "flex"',
        '        WRAP "true"',
        '        GAP "16px"',
        '        ALIGNITEMS "center"',
        "        IMAGE",
        '            SOURCE "images/your-logo.png"',
        '            ALT "Your site logo — replace with your site name"',
        '            WIDTH "64px"',
        '            HEIGHT "64px"',
        '            RADIUS "8px"',
        "        END IMAGE",
        "        DIV",
        '            H2 "Your site title"',
        '            P "Your tagline in a few words."',
        "        END DIV",
        "    END DIV",
        "END SECTION",
    ]),
    block("embed", "Embed", "Embedded content in a sandboxed frame (unverified; replace the URL, embed only sources you trust).", "Media", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Embed"',
        '    CUSTOM "embed"',
        '        HEIGHT "400px"',
        '        TITLE "Embedded content"',
        "        // TODO: replace this URL with the embed URL from the",
        "        // service you use. It runs sandboxed and unverified.",
        '        CODE "<iframe src=\\"https://example.com/embed\\" title=\\"Embedded content\\" loading=\\"lazy\\" style=\\"border:0;width:100%;height:100%\\"></iframe>"',
        "    END CUSTOM",
        "END SECTION",
    ]),
    block("audio", "Audio", "An audio player for a recording or episode (replace the file).", "Media", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Listen"',
        "    // TODO: replace this file with your own recording.",
        "    AUDIO",
        '        SOURCE "audio/your-recording.mp3"',
        '        TITLE "Describe this recording"',
        "    END AUDIO",
        "END SECTION",
    ]),
    block("footnotes", "Footnotes", "Numbered notes under your text.", "Content", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    P "Your sentence with a source behind it [1], and another claim worth a note [2]."',
        "    FOOTNOTES",
        '        NOTE "Name the first source here."',
        '        NOTE "Name the second source here."',
        "    END FOOTNOTES",
        "END SECTION",
    ]),
    block("pullquote", "Pullquote", "A standout line pulled from your text.", "Content", [
        "SECTION",
        '    PADDING "48px 24px"',
        "    PULLQUOTE",
        '        P "The one line from this page you want every visitor to remember."',
        '        TEXT "— Who said it"',
        "    END PULLQUOTE",
        "END SECTION",
    ]),
    block("page-break", "Page break", "Start a new printed page here.", "Layout", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    P "Text before the break."',
        "    PAGEBREAK",
        '    P "Text after the break starts a new printed page."',
        "END SECTION",
    ]),
    block("read-more", "Read more", "A link through to the full post or page.", "Content", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    P "A short preview of the post, so visitors can decide whether to keep reading."',
        "    READMORE",
        '        URL "/posts/your-post"',
        '        TEXT "Read the full post"',
        "    END READMORE",
        "END SECTION",
    ]),
    block("post-title", "Post title", "The current post's title (on a post page).", "Content", [
        "SECTION",
        '    PADDING "48px 24px"',
        "    POSTTITLE",
        '        LEVEL "1"',
        '        FALLBACK "Your post title"',
        "    END POSTTITLE",
        "END SECTION",
    ]),
    block("post-content", "Post content", "The current post's full text (on a post page).", "Content", [
        "SECTION",
        '    PADDING "48px 24px"',
        "    POSTCONTENT",
        '        FALLBACK "Your post text appears here on a post page."',
        "    END POSTCONTENT",
        "END SECTION",
    ]),
    block("post-excerpt", "Post excerpt", "The current post's summary (on a post page).", "Content", [
        "SECTION",
        '    PADDING "48px 24px"',
        "    POSTEXCERPT",
        '        FALLBACK "A one or two sentence summary of this post."',
        "    END POSTEXCERPT",
        "END SECTION",
    ]),
    block("post-featured-image", "Post featured image", "The current post's cover image (on a post page).", "Media", [
        "SECTION",
        '    PADDING "48px 24px"',
        "    POSTIMAGE",
        '        FALLBACK "images/your-photo.jpg"',
        '        ALT "Describe the post cover image"',
        "    END POSTIMAGE",
        "END SECTION",
    ]),
    block("post-date", "Post date", "The current post's publish date (on a post page).", "Content", [
        "SECTION",
        '    PADDING "48px 24px"',
        "    POSTDATE",
        '        PREFIX "Published "',
        '        FALLBACK "on your publish date"',
        "    END POSTDATE",
        "END SECTION",
    ]),
    block("post-author", "Post author", "The current post's author (on a post page).", "Content", [
        "SECTION",
        '    PADDING "48px 24px"',
        "    POSTAUTHOR",
        '        PREFIX "By "',
        '        FALLBACK "Your name"',
        "    END POSTAUTHOR",
        "END SECTION",
    ]),
    block("post-categories", "Post categories", "The categories the current post is filed under.", "Content", [
        "SECTION",
        '    PADDING "48px 24px"',
        "    POSTCATEGORIES",
        '        PREFIX "Filed under "',
        '        FALLBACK "Your categories"',
        "    END POSTCATEGORIES",
        "END SECTION",
    ]),
    block("post-tags", "Post tags", "The tags on the current post.", "Content", [
        "SECTION",
        '    PADDING "48px 24px"',
        "    POSTTAGS",
        '        PREFIX "Tagged "',
        '        FALLBACK "Your tags"',
        "    END POSTTAGS",
        "END SECTION",
    ]),
    block("post-navigation", "Previous / next post", "Links to the previous and next posts.", "Layout", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "More posts"',
        "    POSTNAV",
        '        EMPTY "Previous and next post links appear here on a post page."',
        "    END POSTNAV",
        "END SECTION",
    ]),
    block("comments", "Comments", "Approved comments on the current post.", "Engagement", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Comments"',
        "    COMMENTS",
        '        LIMIT "20"',
        '        EMPTY "No comments yet — be the first to reply."',
        "    END COMMENTS",
        "END SECTION",
    ]),
    block("comment-form", "Comment form", "A form for visitors to leave a comment (point ACTION at your endpoint).", "Engagement", [
        "SECTION",
        '    PADDING "48px 24px"',
        "    COMMENTFORM",
        "        // TODO: replace this endpoint with your own comment endpoint.",
        '        ACTION "https://example.com/api/comments"',
        '        TITLE "Leave a comment"',
        "    END COMMENTFORM",
        "END SECTION",
    ]),
    block("login-out", "Log in / out", "Account links for visitors.", "Layout", [
        "SECTION",
        '    PADDING "32px 24px"',
        "    LOGINOUT",
        '        LOGINURL "/login"',
        '        LOGOUTURL "/logout"',
        "    END LOGINOUT",
        "END SECTION",
    ]),
    block("page-list", "Page list", "Links to every page on this site.", "Layout", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Pages"',
        "    PAGELIST",
        '        EMPTY "Your page links appear here once the project pages are known."',
        "    END PAGELIST",
        "END SECTION",
    ]),
    block("archives", "Archives", "Posts grouped by month, newest first.", "Content", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Archives"',
        "    ARCHIVES",
        '        LIMIT "12"',
        '        EMPTY "Monthly archives appear here once you have posts."',
        "    END ARCHIVES",
        "END SECTION",
    ]),
    block("categories", "Categories", "Your post categories with post counts.", "Content", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Categories"',
        "    CATEGORIES",
        '        EMPTY "Your categories appear here once you have posts."',
        "    END CATEGORIES",
        "END SECTION",
    ]),
    block("tag-cloud", "Tag cloud", "Your post tags as pill links.", "Content", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Tags"',
        "    TAGCLOUD",
        '        LIMIT "30"',
        '        EMPTY "Your tags appear here once you have posts."',
        "    END TAGCLOUD",
        "END SECTION",
    ]),
    block("latest-comments", "Latest comments", "The newest approved comments across your posts.", "Engagement", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Latest comments"',
        "    LATESTCOMMENTS",
        '        LIMIT "5"',
        '        EMPTY "New comments will appear here."',
        "    END LATESTCOMMENTS",
        "END SECTION",
    ]),
    block("calendar", "Calendar", "A month calendar (set the month you want to show).", "Content", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Calendar"',
        "    // TODO: set the month to show, as YYYY-MM.",
        "    CALENDAR",
        '        MONTH "2026-12"',
        "    END CALENDAR",
        "END SECTION",
    ]),
    block("rss", "RSS feed", "A subscribe link plus the newest feed entries.", "Content", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Subscribe"',
        "    RSS",
        '        URL "blog.xml"',
        '        TITLE "Subscribe via RSS"',
        '        LIMIT "5"',
        "    END RSS",
        "END SECTION",
    ]),
    block("avatar", "Avatar", "A round author portrait with their name.", "Media", [
        "SECTION",
        '    PADDING "48px 24px"',
        "    // TODO: replace this image with the author's portrait.",
        "    AVATAR",
        '        SOURCE "images/your-avatar.jpg"',
        '        ALT "Portrait of the author"',
        '        NAME "Your name"',
        '        SIZE "64px"',
        "    END AVATAR",
        "END SECTION",
    ]),
    block("template-part", "Template part", "Reuse a shared partial such as your header or footer.", "Layout", [
        "SECTION",
        '    PADDING "48px 24px"',
        "    // TODO: name a partial in your project, e.g. header or footer.",
        '    TEMPLATEPART "header"',
        "END SECTION",
    ]),
    block("extension-component", "Extension component", "Place a component from an installed extension.", "Layout", [
        "SECTION",
        '    PADDING "48px 24px"',
        "    // TODO: name a component your extension provides.",
        '    EXTENSION "YourComponent"',
        "    END EXTENSION",
        "END SECTION",
    ]),
    block("popup", "Popup", "A popup dialog with a button, plus automatic triggers — load delay, scroll depth, scroll to an element, inactivity or exit intent — gated by frequency, device, referrer and schedule rules. Display conditions can target it too.", "Engagement", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    ALIGN "center"',
        '    H2 "Have a question?"',
        '    P "Open the popup for the details, without leaving this page."',
        "    BUTTON",
        '        TEXT "Open popup"',
        '        ONCLICK "OPEN popup"',
        "    END BUTTON",
        '    MODAL "popup"',
        '        TITLE "Popup heading"',
        '        TRIGGER "load:5s"',
        '        FREQUENCY "once"',
        '        CLOSE "Close"',
        '        P "Your popup text here — replace this with the details visitors asked for."',
        "        LINK",
        '            TEXT "Get in touch"',
        '            URL "#get-in-touch"',
        '            PADDING "16px 24px"',
        "        END LINK",
        "    END MODAL",
        "END SECTION",
    ]),
    block("icon-box", "Icon box", "Three boxes, each with an icon, heading and short text (replace the icons).", "Content", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Why choose us"',
        "    COLUMNS",
        "        DIV",
        '            BACKGROUND "#F5F8FC"',
        '            RADIUS "16px"',
        '            PADDING "24px"',
        "            IMAGE",
        '                SOURCE "images/icon-one.png"',
        '                ALT "Describe the first icon"',
        '                WIDTH "48px"',
        '                HEIGHT "48px"',
        "            END IMAGE",
        '            H3 "First benefit"',
        '            P "One short line about the first benefit."',
        "        END DIV",
        "        DIV",
        '            BACKGROUND "#F5F8FC"',
        '            RADIUS "16px"',
        '            PADDING "24px"',
        "            IMAGE",
        '                SOURCE "images/icon-two.png"',
        '                ALT "Describe the second icon"',
        '                WIDTH "48px"',
        '                HEIGHT "48px"',
        "            END IMAGE",
        '            H3 "Second benefit"',
        '            P "One short line about the second benefit."',
        "        END DIV",
        "        DIV",
        '            BACKGROUND "#F5F8FC"',
        '            RADIUS "16px"',
        '            PADDING "24px"',
        "            IMAGE",
        '                SOURCE "images/icon-three.png"',
        '                ALT "Describe the third icon"',
        '                WIDTH "48px"',
        '                HEIGHT "48px"',
        "            END IMAGE",
        '            H3 "Third benefit"',
        '            P "One short line about the third benefit."',
        "        END DIV",
        "    END COLUMNS",
        "END SECTION",
    ]),
    block("counter", "Counter", "Numbers that count up on scroll (replace with your real numbers).", "Engagement", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    ALIGN "center"',
        '    H2 "In numbers"',
        "    COLUMNS",
        "        DIV",
        '            PADDING "24px"',
        '            COUNTER "100"',
        '                SUFFIX "+"',
        '                LABEL "Replace with your real total"',
        "            END COUNTER",
        "        END DIV",
        "        DIV",
        '            PADDING "24px"',
        '            COUNTER "250"',
        '                SUFFIX "+"',
        '                LABEL "Replace with your real total"',
        "            END COUNTER",
        "        END DIV",
        "        DIV",
        '            PADDING "24px"',
        '            COUNTER "10"',
        '                LABEL "Replace with your real total"',
        "            END COUNTER",
        "        END DIV",
        "    END COLUMNS",
        "END SECTION",
    ]),
    block("progress-bar", "Progress bar", "Labelled bars showing how far along something is (set your own percentages).", "Content", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Progress"',
        '    P "First goal — 75% complete. Replace with your own label and percentage."',
        "    DIV",
        '        BACKGROUND "#D9E2EC"',
        '        RADIUS "8px"',
        "        DIV",
        '            BACKGROUND "#0B3D66"',
        '            COLOR "#FFFFFF"',
        '            RADIUS "8px"',
        '            WIDTH "75%"',
        '            PADDING "8px 16px"',
        '            TEXT "75%"',
        "        END DIV",
        "    END DIV",
        '    P "Second goal — 40% complete. Replace with your own label and percentage."',
        "    DIV",
        '        BACKGROUND "#D9E2EC"',
        '        RADIUS "8px"',
        "        DIV",
        '            BACKGROUND "#0B3D66"',
        '            COLOR "#FFFFFF"',
        '            RADIUS "8px"',
        '            WIDTH "40%"',
        '            PADDING "8px 16px"',
        '            TEXT "40%"',
        "        END DIV",
        "    END DIV",
        "END SECTION",
    ]),
    block("price-list", "Price list", "A list of services with a price beside each (add your real prices).", "Commerce", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Price list"',
        '    P "Replace each line with a service you offer and its real price."',
        "    DIV",
        '        DISPLAY "flex"',
        '        WRAP "true"',
        '        GAP "16px"',
        '        JUSTIFY "space-between"',
        '        BORDERBOTTOM "1px solid #D9E2EC"',
        '        PADDING "16px 0px"',
        '        TEXT "First service"',
        '        TEXT "Your price"',
        "    END DIV",
        "    DIV",
        '        DISPLAY "flex"',
        '        WRAP "true"',
        '        GAP "16px"',
        '        JUSTIFY "space-between"',
        '        BORDERBOTTOM "1px solid #D9E2EC"',
        '        PADDING "16px 0px"',
        '        TEXT "Second service"',
        '        TEXT "Your price"',
        "    END DIV",
        "    DIV",
        '        DISPLAY "flex"',
        '        WRAP "true"',
        '        GAP "16px"',
        '        JUSTIFY "space-between"',
        '        BORDERBOTTOM "1px solid #D9E2EC"',
        '        PADDING "16px 0px"',
        '        TEXT "Third service"',
        '        TEXT "Your price"',
        "    END DIV",
        "END SECTION",
    ]),
    block("call-to-action", "Call to action", "A bold banner with heading, text and two actions.", "Engagement", [
        "SECTION",
        '    BACKGROUND "#0B3D66"',
        '    COLOR "#FFFFFF"',
        '    PADDING "64px 24px"',
        '    ALIGN "center"',
        '    EFFECT GRADIENT FROM "#0B3D66" TO "#14548C" ANGLE "135"',
        '    H2 "Ready to get started?"',
        '    P "One clear sentence about the next step and what happens after it."',
        "    DIV",
        '        DISPLAY "flex"',
        '        WRAP "true"',
        '        GAP "16px"',
        '        JUSTIFY "center"',
        "        LINK",
        '            TEXT "Get started"',
        '            URL "#get-in-touch"',
        '            BACKGROUND "#F59E0B"',
        '            COLOR "#1A1A1A"',
        '            PADDING "16px 24px"',
        '            RADIUS "8px"',
        "        END LINK",
        "        LINK",
        '            TEXT "Learn more"',
        '            URL "#learn-more"',
        '            BACKGROUND "#FFFFFF"',
        '            COLOR "#0B3D66"',
        '            PADDING "16px 24px"',
        '            RADIUS "8px"',
        "        END LINK",
        "    END DIV",
        "END SECTION",
    ]),
    block("animated-headline", "Animated headline", "A headline whose words reveal one by one on scroll (words do not rotate or change).", "Content", [
        "SECTION",
        '    PADDING "64px 24px"',
        '    ALIGN "center"',
        '    EFFECT REVEAL WORDS STAGGER "80"',
        '    H2 "Your headline, revealed word by word"',
        '    P "One short supporting line under the headline."',
        "END SECTION",
    ]),
    block("share-buttons", "Share buttons", "Share this page with the device share sheet, email or WhatsApp.", "Engagement", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Share this page"',
        '    P "Send this page to someone who would find it useful."',
        "    DIV",
        '        DISPLAY "flex"',
        '        WRAP "true"',
        '        GAP "16px"',
        "        BUTTON",
        '            TEXT "Share"',
        '            ONCLICK "SHARE"',
        "        END BUTTON",
        "        LINK",
        '            TEXT "Share by email"',
        '            URL "mailto:?subject=Have%20a%20look%20at%20this%20page"',
        '            BACKGROUND "#F5F8FC"',
        '            COLOR "#0B3D66"',
        '            PADDING "16px 24px"',
        '            RADIUS "8px"',
        "        END LINK",
        "        LINK",
        '            TEXT "Share on WhatsApp"',
        '            URL "https://wa.me/?text=Have%20a%20look%20at%20this%20page"',
        '            BACKGROUND "#F5F8FC"',
        '            COLOR "#0B3D66"',
        '            PADDING "16px 24px"',
        '            RADIUS "8px"',
        "        END LINK",
        "    END DIV",
        "END SECTION",
    ]),
    block("floating-whatsapp", "Floating WhatsApp button", "A WhatsApp chat button fixed to the bottom corner of the screen. Replace the number in its link with your own WhatsApp number.", "Engagement", [
        "DIV",
        '    POSITION "fixed"',
        '    OFFSETBOTTOM "20px"',
        '    OFFSETRIGHT "20px"',
        '    ZINDEX "70"',
        "    LINK",
        '        TEXT "Chat on WhatsApp"',
        '        URL "https://wa.me/447700900000"',
        '        BACKGROUND "#25D366"',
        '        COLOR "#FFFFFF"',
        '        PADDING "14px 22px"',
        '        RADIUS "999px"',
        '        WEIGHT "700"',
        "    END LINK",
        "END DIV",
    ]),
    block("photo-badge-card", "Photo card with badge", "A photo with a badge label over its corner (e.g. a pass photo with a PASSED badge) and text under it.", "Content", [
        "DIV",
        '    BACKGROUND "#FFFFFF"',
        '    RADIUS "16px"',
        '    PADDING "0px"',
        "    DIV",
        '        POSITION "relative"',
        "        IMAGE",
        '            SOURCE "images/your-photo.jpg"',
        '            ALT "Describe this photo"',
        '            RADIUS "16px"',
        "        END IMAGE",
        "        DIV",
        '            POSITION "absolute"',
        '            OFFSETOP "14px"',
        '            OFFSETLEFT "14px"',
        '            BACKGROUND "#C81E25"',
        '            COLOR "#FFFFFF"',
        '            PADDING "6px 14px"',
        '            RADIUS "999px"',
        '            WEIGHT "800"',
        '            SIZE "13px"',
        '            TEXT "PASSED"',
        "        END DIV",
        "    END DIV",
        "    DIV",
        '        PADDING "18px"',
        '        H3 "Card heading"',
        '        P "One short line under the photo."',
        "    END DIV",
        "END DIV",
    ]),
    block("login-form", "Log in form", "Email and password form that posts to your own sign-in endpoint (the page itself does not check passwords).", "Engagement", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Log in"',
        '    P "Log in with the email address and password for your account."',
        '    FORM "Log in"',
        "        // TODO: replace this endpoint with your own sign-in endpoint.",
        "        // The page only sends the form; your backend checks the password.",
        '        ACTION "https://example.com/api/login"',
        "        INPUT",
        '            TYPE "EMAIL"',
        '            NAME "Login email"',
        "            REQUIRED TRUE",
        "        END INPUT",
        "        INPUT",
        '            TYPE "PASSWORD"',
        '            NAME "Login password"',
        "            REQUIRED TRUE",
        "        END INPUT",
        "        BUTTON",
        '            TEXT "Log in"',
        '            ACTION "SUBMIT_FORM"',
        "        END BUTTON",
        "    END FORM",
        "    LINK",
        '        TEXT "Forgot your password?"',
        '        URL "/forgot-password"',
        '        PADDING "16px 24px"',
        "    END LINK",
        "END SECTION",
    ]),
    block("map", "Map", "An embedded map of your address (replace the address in this section's settings).", "Media", [
        "SECTION",
        '    MAPADDRESS "Example Street, Your Town"',
        '    PADDING "48px 24px"',
        '    H2 "Find us"',
        '    P "Your business, Example Street, Your Town — replace this with your real address."',
        "END SECTION",
    ]),
    block("icon", "Icon", "One icon (phone, mail, map-pin, star, whatsapp, facebook, instagram, tiktok or google) linking where you choose.", "Media", [
        "SECTION",
        '    PADDING "32px 24px"',
        '    ALIGN "center"',
        "    LINK",
        '        TEXT "Call us"',
        '        ICON "phone"',
        '        ICONSIZE "40px"',
        "        ICONONLY TRUE",
        '        URL "tel:+447000000000"',
        "    END LINK",
        '    P "Replace the icon name and link with your own."',
        "END SECTION",
    ]),
    block("link", "Link", "A plain text link — no button styling.", "Content", [
        "SECTION",
        '    PADDING "32px 24px"',
        "    LINK",
        '        TEXT "Read more about this"',
        '        URL "#learn-more"',
        "    END LINK",
        "END SECTION",
    ]),
    block("divider", "Divider with label", "A divider line with a word in the middle, e.g. between two choices.", "Layout", [
        "SECTION",
        '    PADDING "24px"',
        "    DIV",
        '        DISPLAY "flex"',
        '        ALIGNITEMS "center"',
        '        GAP "16px"',
        "        DIV",
        '            FLEXGROW "1"',
        '            BORDERTOP "1px solid #D9E2EC"',
        "        END DIV",
        '        TEXT "or"',
        "        DIV",
        '            FLEXGROW "1"',
        '            BORDERTOP "1px solid #D9E2EC"',
        "        END DIV",
        "    END DIV",
        "END SECTION",
    ]),
    block("team", "Team", "Team member cards with photo, name, role and a short line (replace with your real team).", "Content", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    ALIGN "center"',
        '    H2 "Meet the team"',
        "    COLUMNS",
        "        DIV",
        '            BACKGROUND "#F5F8FC"',
        '            RADIUS "16px"',
        '            PADDING "24px"',
        "            IMAGE",
        '                SOURCE "images/team-one.jpg"',
        '                ALT "Portrait of the first team member"',
        '                RADIUS "999px"',
        '                WIDTH "120px"',
        '                HEIGHT "120px"',
        "            END IMAGE",
        '            H3 "First member name"',
        '            TEXT "Their role"',
        '            P "One short line about this person."',
        "        END DIV",
        "        DIV",
        '            BACKGROUND "#F5F8FC"',
        '            RADIUS "16px"',
        '            PADDING "24px"',
        "            IMAGE",
        '                SOURCE "images/team-two.jpg"',
        '                ALT "Portrait of the second team member"',
        '                RADIUS "999px"',
        '                WIDTH "120px"',
        '                HEIGHT "120px"',
        "            END IMAGE",
        '            H3 "Second member name"',
        '            TEXT "Their role"',
        '            P "One short line about this person."',
        "        END DIV",
        "        DIV",
        '            BACKGROUND "#F5F8FC"',
        '            RADIUS "16px"',
        '            PADDING "24px"',
        "            IMAGE",
        '                SOURCE "images/team-three.jpg"',
        '                ALT "Portrait of the third team member"',
        '                RADIUS "999px"',
        '                WIDTH "120px"',
        '                HEIGHT "120px"',
        "            END IMAGE",
        '            H3 "Third member name"',
        '            TEXT "Their role"',
        '            P "One short line about this person."',
        "        END DIV",
        "    END COLUMNS",
        "END SECTION",
    ]),
    block("testimonials", "Testimonials", "Three customer quotes side by side (replace with reviews customers actually gave you).", "Content", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    ALIGN "center"',
        '    H2 "What customers say"',
        "    COLUMNS",
        "        DIV",
        '            BACKGROUND "#FFFFFF"',
        '            BORDER "1px solid #D9E2EC"',
        '            RADIUS "16px"',
        '            PADDING "24px"',
        '            ALIGN "left"',
        '            P',
        '                TEXT "★★★★★"',
        '                COLOR "#B45309"',
        "            END",
        '            P "\\"Replace with a real quote from a customer.\\""',
        '            TEXT "— Customer one"',
        "        END DIV",
        "        DIV",
        '            BACKGROUND "#FFFFFF"',
        '            BORDER "1px solid #D9E2EC"',
        '            RADIUS "16px"',
        '            PADDING "24px"',
        '            ALIGN "left"',
        '            P',
        '                TEXT "★★★★★"',
        '                COLOR "#B45309"',
        "            END",
        '            P "\\"Replace with a real quote from a customer.\\""',
        '            TEXT "— Customer two"',
        "        END DIV",
        "        DIV",
        '            BACKGROUND "#FFFFFF"',
        '            BORDER "1px solid #D9E2EC"',
        '            RADIUS "16px"',
        '            PADDING "24px"',
        '            ALIGN "left"',
        '            P',
        '                TEXT "★★★★★"',
        '                COLOR "#B45309"',
        "            END",
        '            P "\\"Replace with a real quote from a customer.\\""',
        '            TEXT "— Customer three"',
        "        END DIV",
        "    END COLUMNS",
        "END SECTION",
    ]),
    block("content-carousel", "Content carousel", "Cards visitors swipe or arrow through — services, offers or highlights.", "Content", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Highlights"',
        "    CAROUSEL",
        '        VISIBLE "3"',
        "        DIV",
        '            BACKGROUND "#F5F8FC"',
        '            RADIUS "16px"',
        '            PADDING "24px"',
        '            H3 "First card"',
        '            P "What this card is about, in one or two lines."',
        "        END DIV",
        "        DIV",
        '            BACKGROUND "#F5F8FC"',
        '            RADIUS "16px"',
        '            PADDING "24px"',
        '            H3 "Second card"',
        '            P "What this card is about, in one or two lines."',
        "        END DIV",
        "        DIV",
        '            BACKGROUND "#F5F8FC"',
        '            RADIUS "16px"',
        '            PADDING "24px"',
        '            H3 "Third card"',
        '            P "What this card is about, in one or two lines."',
        "        END DIV",
        "        DIV",
        '            BACKGROUND "#F5F8FC"',
        '            RADIUS "16px"',
        '            PADDING "24px"',
        '            H3 "Fourth card"',
        '            P "What this card is about, in one or two lines."',
        "        END DIV",
        "    END CAROUSEL",
        "END SECTION",
    ]),
    block("modal", "Modal dialog", "A dialog that opens only when a visitor presses its button — no automatic popup triggers.", "Engagement", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    ALIGN "center"',
        '    H2 "Need the details?"',
        '    P "Open the dialog for the details, without leaving this page."',
        "    BUTTON",
        '        TEXT "Open dialog"',
        '        ONCLICK "OPEN dialog"',
        "    END BUTTON",
        '    MODAL "dialog"',
        '        TITLE "Dialog heading"',
        '        CLOSE "Close"',
        '        P "Your dialog text here — replace this with the details visitors asked for."',
        "        LINK",
        '            TEXT "Get in touch"',
        '            URL "#get-in-touch"',
        '            PADDING "16px 24px"',
        "        END LINK",
        "    END MODAL",
        "END SECTION",
    ]),
    block("alert", "Alert / notice", "A highlighted notice banner for announcements visitors must not miss.", "Content", [
        "SECTION",
        '    PADDING "24px"',
        "    DIV",
        '        BACKGROUND "#FEF3C7"',
        '        BORDER "1px solid #F59E0B"',
        '        RADIUS "12px"',
        '        PADDING "16px 24px"',
        '        ARIA "Notice"',
        '        P "Notice: replace this with your announcement, and delete the block when it no longer applies."',
        "    END DIV",
        "END SECTION",
    ]),
    block("breadcrumb", "Breadcrumb", "Home / section / this page trail so visitors know where they are.", "Layout", [
        "SECTION",
        '    PADDING "24px"',
        "    DIV",
        '        DISPLAY "flex"',
        '        WRAP "true"',
        '        GAP "8px"',
        '        ARIA "Breadcrumb"',
        "        LINK",
        '            TEXT "Home"',
        '            URL "index.html"',
        "        END LINK",
        '        TEXT "/"',
        "        LINK",
        '            TEXT "Services"',
        '            URL "services.html"',
        "        END LINK",
        '        TEXT "/"',
        '        TEXT "This page"',
        "    END DIV",
        "END SECTION",
    ]),
    block("opening-hours", "Opening hours", "Your hours with a live Open now / Closed line worked out from the visitor's clock (set your real hours).", "Engagement", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Opening hours"',
        "    OPENHOURS",
        '        HOURS "Mo-Fr 09:00-17:00; Sa 10:00-14:00; Su closed"',
        '        OPEN "Open now — closes {closes}"',
        '        CLOSED "Closed — opens {next}"',
        "    END OPENHOURS",
        '    P "Monday to Friday 9am–5pm, Saturday 10am–2pm, Sunday closed. Replace with your real hours."',
        "END SECTION",
    ]),
    block("newsletter", "Newsletter signup", "Email-only signup form (point ACTION at your own mailing-list endpoint).", "Engagement", [
        "SECTION",
        '    BACKGROUND "#F5F8FC"',
        '    PADDING "48px 24px"',
        '    ALIGN "center"',
        '    H2 "Stay in the loop"',
        '    P "One email a month. No spam, unsubscribe any time."',
        '    FORM "Join the mailing list"',
        "        // TODO: replace this endpoint with your own mailing-list endpoint,",
        '        // or use ACTION "web3forms" with your KEY.',
        '        ACTION "https://example.com/api/newsletter"',
        '        SUBJECT "Newsletter signup"',
        "        INPUT",
        '            TYPE "EMAIL"',
        '            NAME "Newsletter email"',
        '            PLACEHOLDER "you@example.com"',
        "            REQUIRED TRUE",
        "        END INPUT",
        "        BUTTON",
        '            TEXT "Sign me up"',
        '            ACTION "SUBMIT_FORM"',
        "        END BUTTON",
        "    END FORM",
        "END SECTION",
    ]),
    block("logo-strip", "Logo strip", "A row of partner, supplier or accreditation logos (replace with logos you may use).", "Media", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    ALIGN "center"',
        '    H2 "Trusted by"',
        "    DIV",
        '        DISPLAY "flex"',
        '        WRAP "true"',
        '        JUSTIFY "center"',
        '        ALIGNITEMS "center"',
        '        GAP "32px"',
        "        IMAGE",
        '            SOURCE "images/logo-one.png"',
        '            ALT "First partner logo"',
        '            HEIGHT "48px"',
        "        END IMAGE",
        "        IMAGE",
        '            SOURCE "images/logo-two.png"',
        '            ALT "Second partner logo"',
        '            HEIGHT "48px"',
        "        END IMAGE",
        "        IMAGE",
        '            SOURCE "images/logo-three.png"',
        '            ALT "Third partner logo"',
        '            HEIGHT "48px"',
        "        END IMAGE",
        "        IMAGE",
        '            SOURCE "images/logo-four.png"',
        '            ALT "Fourth partner logo"',
        '            HEIGHT "48px"',
        "        END IMAGE",
        "    END DIV",
        "END SECTION",
    ]),
    block("steps", "Steps / how it works", "Numbered steps showing how working with you goes.", "Content", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    ALIGN "center"',
        '    H2 "How it works"',
        "    COLUMNS",
        "        DIV",
        '            PADDING "24px"',
        '            TEXT "1"',
        '            H3 "First step"',
        '            P "What happens first, in plain words."',
        "        END DIV",
        "        DIV",
        '            PADDING "24px"',
        '            TEXT "2"',
        '            H3 "Second step"',
        '            P "What happens next, in plain words."',
        "        END DIV",
        "        DIV",
        '            PADDING "24px"',
        '            TEXT "3"',
        '            H3 "Third step"',
        '            P "How it finishes, in plain words."',
        "        END DIV",
        "    END COLUMNS",
        "END SECTION",
    ]),
    block("timeline", "Timeline", "Dated milestones down the page — your story so far (replace with your real dates).", "Content", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Our story"',
        "    DIV",
        '        BORDERLEFT "2px solid #D9E2EC"',
        '        PADDING "8px 24px"',
        '        TEXT "First milestone date"',
        '        H3 "Where it started"',
        '        P "What happened then, in your own words."',
        "    END DIV",
        "    DIV",
        '        BORDERLEFT "2px solid #D9E2EC"',
        '        PADDING "8px 24px"',
        '        TEXT "Second milestone date"',
        '        H3 "How it grew"',
        '        P "What changed, in your own words."',
        "    END DIV",
        "    DIV",
        '        BORDERLEFT "2px solid #0B3D66"',
        '        PADDING "8px 24px"',
        '        TEXT "Today"',
        '        H3 "Where we are now"',
        '        P "What you offer today, in your own words."',
        "    END DIV",
        "END SECTION",
    ]),
    block("product", "Single product", "One featured product with cart and checkout (Cash on Delivery on).", "Commerce", [
        "SECTION",
        '    PADDING "48px 24px"',
        '    H2 "Featured product"',
        '    SHOP "featured"',
        '        CURRENCY "£"',
        "        COD TRUE",
        '        PRODUCT "featured-product"',
        '            NAME "Featured product"',
        '            PRICE "10.00"',
        '            STOCK "10"',
        '            DESCRIPTION "A short line about this product — replace with your real product and price."',
        "        END PRODUCT",
        "    END SHOP",
        "END SECTION",
    ]),
    block("back-to-top", "Back to top button", "A button that appears on long pages and scrolls visitors back to the top. Sits on the page itself, not inside a section.", "Layout", [
        'BACKTOTOP "Back to top"',
    ]),
    block("call-bar", "Mobile call bar", "Call and WhatsApp buttons fixed to the bottom of phone screens (replace both numbers). Sits on the page itself, not inside a section.", "Engagement", [
        "CALLBAR",
        "    LINK",
        '        TEXT "Call us"',
        '        URL "tel:+447000000000"',
        '        BACKGROUND "#0B3D66"',
        "    END LINK",
        "    LINK",
        '        TEXT "WhatsApp"',
        '        URL "https://wa.me/447000000000"',
        '        BACKGROUND "#198844"',
        "    END LINK",
        "END CALLBAR",
    ]),
];
/** Look up a palette block by id. Throws on an unknown id. */
export function builderBlock(id) {
    const def = BLOCK_PALETTE.find((b) => b.id === id);
    if (def === undefined) {
        throw new Error(`Unknown Kelik Builder block "${id}": expected one of ${BLOCK_PALETTE.map((b) => b.id).join(", ")}`);
    }
    return def;
}
/** List the page's blocks in order, with style props and image alt. */
export function listBlocks(source) {
    return listSections(source).map((section) => {
        let style = {};
        try {
            style = getSectionStyleProps(source, section.index).base;
        }
        catch {
            style = {};
        }
        const alt = section.texts.find((t) => t.path.endsWith("#prop:ALT"));
        return {
            ...section,
            style,
            hasImage: alt !== undefined,
            imageAlt: alt?.text ?? null,
        };
    });
}
/**
 * Add a palette block at position `atIndex` (default: end of page;
 * clamped to the block range). Returns the new `.kelik` source and
 * the index the block landed at. Inserting a block whose modal id
 * or form field names already exist on the page (a second Popup
 * or Log in form) mints unique ids/names for the new copy.
 */
export function addBlock(source, blockId, atIndex) {
    const def = builderBlock(blockId);
    const count = listSections(source).length;
    const at = Math.max(0, Math.min(atIndex ?? count, count));
    return { source: insertSnippet(source, at, def.source), index: at };
}
/**
 * Add a palette block INSIDE a container (Section / Container /
 * column) instead of after it — drag Heading onto a Section and
 * the heading nests inside. The palette block's own SECTION
 * wrapper is unwrapped when nesting, so a heading inside a
 * section is a heading, not a section inside a section.
 */
/**
 * Blocks that only work as a top-level page block: the map address
 * is a prop of its own section, and the call bar / back-to-top
 * button are page overlays the language rejects nested (KL3029).
 * Dropping one onto a section/container is refused with the reason
 * instead of silently losing the map or breaking the overlay.
 */
export const TOP_LEVEL_ONLY_BLOCKS = new Set([
    "map",
    "call-bar",
    "back-to-top",
]);
export function addBlockIntoContainer(source, blockId, toContainer, toIndex) {
    const def = builderBlock(blockId);
    if (TOP_LEVEL_ONLY_BLOCKS.has(blockId)) {
        throw new Error(`The ${def.name} block sits on the page itself, not inside a section — click it in the palette to add it to the page instead.`);
    }
    let fragment = def.source;
    const lines = fragment.replace(/\n+$/, "").split("\n");
    if ((lines[0] ?? "").trim() === "SECTION" && (lines[lines.length - 1] ?? "").trim() === "END SECTION") {
        // Drop the wrapper + its band props (PADDING/BACKGROUND/… on
        // the wrapper): the container the owner dropped onto owns
        // the band styling now.
        const inner = lines.slice(1, -1).filter((line) => {
            const m = /^    ([A-Z]+) /.exec(line);
            return !(m && ["PADDING", "BACKGROUND", "COLOR", "ALIGN", "RADIUS", "BORDER"].includes(m[1]));
        });
        if (inner.some((l) => l.trim() !== ""))
            fragment = inner.join("\n") + "\n";
    }
    return insertFragmentIntoContainer(source, fragment, toContainer, toIndex);
}
/** Move the block at `from` so it ends up at index `to`. */
export function moveBlock(source, from, to) {
    return moveSection(source, from, to);
}
/**
 * Duplicate the block at `index`; the copy lands right after it.
 * Goes through insertSnippet so the duplicate-ID guard mints
 * unique modal ids / form field names for the copy.
 */
export function duplicateBlock(source, index) {
    return insertSnippet(source, index + 1, copySection(source, index));
}
/** Remove the block at `index`. */
export function removeBlock(source, index) {
    return deleteSection(source, index);
}
/**
 * Apply side-panel style props to a block. Only the props present
 * are written; an empty string removes that prop. Container blocks
 * only (every palette block is one) — studio-core throws otherwise.
 */
export function applyBlockProps(source, index, props) {
    let next = source;
    if (props.background !== undefined)
        next = setSectionProp(next, index, "BACKGROUND", props.background);
    if (props.color !== undefined)
        next = setSectionProp(next, index, "COLOR", props.color);
    if (props.padding !== undefined)
        next = setSectionProp(next, index, "PADDING", props.padding);
    if (props.align !== undefined)
        next = setSectionProp(next, index, "ALIGN", props.align);
    return next;
}
/** Set the first image alt text inside a block. Throws if none. */
export function setBlockImageAlt(source, index, alt) {
    const section = listSections(source)[index];
    if (section === undefined) {
        throw new RangeError(`Block index ${index} is out of range`);
    }
    const altText = section.texts.find((t) => t.path.endsWith("#prop:ALT"));
    if (altText === undefined) {
        throw new Error(`Block ${index} (${section.kind}) has no image alt text to edit`);
    }
    return setSectionText(source, index, altText.path, alt);
}
/* ------------------------------------------------------------------ */
/* Undo / redo                                                         */
/* ------------------------------------------------------------------ */
/**
 * Undo/redo over `.kelik` source snapshots. `push` records a new
 * state (identical states are ignored, so a debounced text edit
 * followed by its change event is one step); rapid pushes with the
 * same `coalesceKey` merge into one step, so typing does not flood
 * the stack. Any push clears the redo stack.
 */
export class BuilderHistory {
    present;
    limit;
    past = [];
    future = [];
    lastKey = null;
    lastAt = 0;
    constructor(present, limit = 100) {
        this.present = present;
        this.limit = limit;
    }
    get current() {
        return this.present;
    }
    get canUndo() {
        return this.past.length > 0;
    }
    get canRedo() {
        return this.future.length > 0;
    }
    push(next, options = {}) {
        if (next === this.present)
            return;
        const now = options.now ?? Date.now();
        const coalesce = options.coalesceKey !== undefined &&
            options.coalesceKey === this.lastKey &&
            now - this.lastAt < 1500;
        if (!coalesce) {
            this.past.push(this.present);
            if (this.past.length > this.limit)
                this.past.splice(0, this.past.length - this.limit);
        }
        this.present = next;
        this.future = [];
        this.lastKey = options.coalesceKey ?? null;
        this.lastAt = now;
    }
    /** Step back; returns the restored source, or null at the start. */
    undo() {
        const previous = this.past.pop();
        if (previous === undefined)
            return null;
        this.future.push(this.present);
        this.present = previous;
        this.lastKey = null;
        return previous;
    }
    /** Step forward; returns the restored source, or null at the end. */
    redo() {
        const next = this.future.pop();
        if (next === undefined)
            return null;
        this.past.push(this.present);
        this.present = next;
        this.lastKey = null;
        return next;
    }
    /** Start over from a new source (page switch, import, rollback). */
    reset(source) {
        this.present = source;
        this.past = [];
        this.future = [];
        this.lastKey = null;
    }
}
/* ------------------------------------------------------------------ */
/* Contrast + spacing validation                                       */
/* ------------------------------------------------------------------ */
/** The 8-point spacing scale Builder offers and validates against. */
export const SPACING_SCALE = [
    0, 8, 16, 24, 32, 40, 48, 56, 64, 72, 80, 96, 128,
];
/**
 * Contrast verdict for a text/background pair, following the Kelik
 * guarantees (KL3051): 4.5:1 passes for body text; 3:1–4.5:1 only
 * passes for large text, so Builder warns; below 3:1 fails outright
 * and blocks publish. Unmeasurable colours fail closed.
 */
export function contrastVerdict(foreground, background) {
    const ratio = contrastRatio(foreground, background);
    if (ratio === null) {
        return {
            ratio: null,
            level: "fail",
            message: `Colour pair ${foreground} on ${background} cannot be measured — use a hex colour such as #0B3D66.`,
        };
    }
    if (ratio >= 4.5) {
        return { ratio, level: "pass", message: `Contrast ${ratio}:1 — passes WCAG AA for body text.` };
    }
    if (ratio >= 3) {
        return {
            ratio,
            level: "warn",
            message: `Contrast ${ratio}:1 — below the 4.5:1 body-text minimum (KL3051); only large headings pass at this level.`,
        };
    }
    return {
        ratio,
        level: "fail",
        message: `Contrast ${ratio}:1 — below 3:1, unreadable even for large text. Pick a darker text colour or lighter background.`,
    };
}
/** Parse a padding value into px numbers; null when not plain px. */
export function parseSpacing(value) {
    const tokens = value.trim().split(/\s+/).filter((t) => t !== "");
    if (tokens.length === 0 || tokens.length > 4)
        return null;
    const numbers = [];
    for (const token of tokens) {
        const match = /^(\d+(?:\.\d+)?)px$/.exec(token) ?? (token === "0" ? ["0", "0"] : null);
        if (match === null)
            return null;
        numbers.push(Number(match[1]));
    }
    return numbers;
}
/** Snap every px value in a padding string to the 8-point scale. */
export function snapSpacing(value) {
    const numbers = parseSpacing(value);
    if (numbers === null)
        return null;
    return numbers.map((n) => `${Math.max(0, Math.round(n / 8) * 8)}px`).join(" ");
}
/**
 * Validate side-panel props for one block. Colour checks measure the
 * pair the visitor sees: a missing side falls back to the page
 * defaults (ink text on white), matching how the compiler bands
 * text. Missing image alt fails (KL3014 is a compile error);
 * off-scale spacing warns with the snapped value.
 */
export function validateBlockProps(props) {
    const issues = [];
    // A section over a background image (imported heroes, video bands)
    // has no flat background colour to measure against — white text on
    // the default-white fallback would false-fail at 1:1 and block
    // publish forever. The language layer's contrast proof (KL3051,
    // overlay-aware) already gates those sections at compile time.
    if (props.backgroundImage !== true &&
        (props.color !== undefined || props.background !== undefined)) {
        const foreground = props.color?.trim() ? props.color.trim() : "#1F2937";
        const background = props.background?.trim() ? props.background.trim() : "#FFFFFF";
        const verdict = contrastVerdict(foreground, background);
        if (verdict.level !== "pass") {
            issues.push({
                level: verdict.level,
                field: props.color?.trim() ? "color" : "background",
                message: verdict.message,
            });
        }
    }
    if (props.padding !== undefined && props.padding.trim() !== "") {
        const numbers = parseSpacing(props.padding);
        if (numbers === null) {
            issues.push({
                level: "fail",
                field: "padding",
                message: `Padding "${props.padding}" is not plain px spacing — use values such as "48px 24px".`,
            });
        }
        else if (numbers.some((n) => n % 8 !== 0)) {
            issues.push({
                level: "warn",
                field: "padding",
                message: `Padding "${props.padding}" is off the 8-point scale — snapped value: "${snapSpacing(props.padding)}".`,
            });
        }
    }
    if (props.align !== undefined &&
        props.align !== "" &&
        !["left", "center", "right"].includes(props.align)) {
        issues.push({
            level: "fail",
            field: "align",
            message: `Alignment "${props.align}" is not left, center or right.`,
        });
    }
    if (props.hasImage === true && (props.alt === undefined || props.alt.trim() === "")) {
        issues.push({
            level: "fail",
            field: "alt",
            message: "This block has an image with no alt text (KL3014) — describe the photo for screen readers.",
        });
    }
    return issues;
}
export function createVersionHistory() {
    return { versions: [], currentId: null, publishedId: null, nextId: 1 };
}
/**
 * Record a saved version. Saving the identical source twice in a
 * row is a no-op (returns the same history), so Save is idempotent.
 */
export function saveVersion(history, source, options = {}) {
    const current = history.versions.find((v) => v.id === history.currentId);
    if (current !== undefined && current.source === source)
        return history;
    const version = {
        id: history.nextId,
        savedAt: (options.now ?? new Date()).toISOString(),
        label: options.label ?? `Saved version ${history.nextId}`,
        source,
    };
    return {
        versions: [...history.versions, version],
        currentId: version.id,
        publishedId: history.publishedId,
        nextId: history.nextId + 1,
    };
}
/**
 * The publish gate: a page publishes only when the Kelik language
 * layer proves it — zero compile errors, the embedded proof record
 * verifies (the same recomputation `kelik verify` runs), and no
 * Builder validation failure (contrast below 3:1, missing alt,
 * malformed spacing/alignment). Warnings publish, but are named.
 */
export function publishGate(input) {
    const reasons = [];
    const warnings = [];
    for (const d of input.diagnostics) {
        if (d.severity === "error")
            reasons.push(`Compile error ${d.code}: ${d.message}`);
        else
            warnings.push(`${d.code}: ${d.message}`);
    }
    if (input.verifyOk !== true) {
        reasons.push(input.verifyOk === null
            ? "No compiled page to verify — fix the compile errors first."
            : "Proof record does not verify — the compiled page does not match its guarantees.");
    }
    for (const issue of input.issues) {
        if (issue.level === "fail")
            reasons.push(issue.message);
        else
            warnings.push(issue.message);
    }
    return { ok: reasons.length === 0, reasons, warnings };
}
/**
 * Publish the current source if the gate passes: saves it as a
 * version (when changed) and marks that version published. On a
 * failing gate the history is returned untouched — nothing is
 * saved, nothing is marked published.
 */
export function publishVersion(history, source, gate, options = {}) {
    if (!gate.ok)
        return { history, published: false };
    const saved = saveVersion(history, source, { label: "Published", now: options.now });
    return {
        history: { ...saved, publishedId: saved.currentId },
        published: true,
    };
}
/**
 * Roll back to the previous saved version. Returns the restored
 * `.kelik` source and the history with `currentId` moved back, or
 * null when there is no earlier saved version.
 */
export function rollbackVersion(history) {
    const at = history.versions.findIndex((v) => v.id === history.currentId);
    if (at <= 0)
        return null;
    const previous = history.versions[at - 1];
    return {
        history: { ...history, currentId: previous.id },
        source: previous.source,
        version: previous,
    };
}
/** True when an earlier saved version exists to roll back to. */
export function canRollback(history) {
    return history.versions.findIndex((v) => v.id === history.currentId) > 0;
}
//# sourceMappingURL=kelik-builder.js.map