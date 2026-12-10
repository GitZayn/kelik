# Showcase: PassFirst Driving School

A complete four-page UK driving-school website written in Kelik —
home, prices, recent passes, and a contact page with an enquiry
form. All four pages use the default `html` target (no `TARGET`
line needed); add `TARGET "canvas"` to a page's `HEAD` to render
that page on the canvas target instead.

```sh
kelik compile index.kelik     # -> index.html
kelik compile prices.kelik
kelik compile passes.kelik
kelik compile contact.kelik
kelik verify index.html       # recompute the proof record
```

`html-equivalent/` contains the same site hand-written in
HTML/CSS/JS (four pages + `style.css` + `app.js`) for comparison.
Measured numbers and the authoring log are in
[docs/SHOWCASE.md](../../docs/SHOWCASE.md); the raw check-loop
record is in [AUTHORING-LOG.md](AUTHORING-LOG.md).
