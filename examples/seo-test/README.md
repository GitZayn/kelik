# Kelik SEO test: canvas mirror vs HTML target

Two pages with **identical content** — same title, headings, paragraphs,
list and links. The only difference is one line:

- `seo-test-html.kelik` — `TARGET "html"` (semantic HTML/CSS)
- `seo-test-canvas.kelik` — `TARGET "canvas"` (canvas-drawn page +
  semantic mirror + Reader view)

Both contain the unique phrase **"Kelik mirror indexability
measurement"** in an `H2` and a paragraph, so indexing can be checked
with an exact-phrase search.

## What this test can and cannot show

It measures **indexability**: can a search engine discover, read and
index the text of the canvas page (via its mirror) as completely as
the HTML page? It does **not** measure ranking equivalence, and no
result here would prove canvas pages rank the same as HTML pages —
ranking depends on relevance, links, authority and many other
factors. Kelik's position (SPEC §7.1.3): canvas pages are indexable
because the mirror carries text identical to the visible content (an
accessibility pattern, like alt text); the HTML target remains the
recommendation for SEO-critical pages because it has zero hidden-text
risk. This protocol exists to replace assertion with measurement.

## Protocol

1. **Compile both pages.**

   ```sh
   kelik compile seo-test-html.kelik -o seo-test-html.html
   kelik compile seo-test-canvas.kelik -o seo-test-canvas.html
   kelik verify seo-test-canvas.html   # mirror-equivalence proof
   ```

2. **Deploy both** to the same site, at stable URLs, e.g.
   `https://example.co.uk/seo-test-html.html` and
   `https://example.co.uk/seo-test-canvas.html`. Same domain, same
   day, no other content changes between them. Link both from one
   indexable page so crawlers can find them the same way.

3. **URL Inspection (Search Console)** for each URL, before and after
   requesting indexing:
   - *Rendered HTML*: save the rendered HTML Search Console shows for
     each page. Compare the extracted text: headings (H1/H2 order and
     wording), paragraphs, list items, link texts and destinations.
   - *Indexing status*: record "URL is on Google" / coverage state
     and the last crawl date for each.
   - *Enhancements*: note any structured-data detection differences.

4. **Exact-phrase search.** Search for
   `"Kelik mirror indexability measurement"` and record whether each
   URL appears, and which heading/snippet is shown.

5. **Repeat after 7 days and 28 days.** Record the same four data
   points each time: indexed or not, headings extracted, phrase
   found, rendered-HTML text match.

## Success criteria

The canvas mirror is doing its job if, at the 28-day check:

- both URLs are indexed;
- Search Console's rendered HTML for the canvas page contains the
  same headings, paragraphs and links as the HTML page (the mirror
  text, verbatim);
- the exact-phrase search finds the canvas page.

If the canvas page is indexed but its extracted headings or text are
incomplete, that is a mirror bug to fix — `kelik verify` proves the
mirror text equals the canvas text, so a gap would be in crawler
processing, and the HTML target stays the safe choice for pages where
search matters most. Record results (with dates and screenshots of
URL Inspection) in this folder as `RESULTS.md` when the test is run;
do not edit this protocol after deployment — note deviations instead.
