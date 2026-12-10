/**
 * Example Kelik plugin: a TESTIMONIAL command for customer quotes.
 *
 * Usage in Kelik source:
 *
 *   plugin:TESTIMONIAL
 *       QUOTE "Passed first time — brilliant instructor."
 *       AUTHOR "Aisha Khan"
 *       ROLE "Passed in Yardley, 2026"
 *   END
 *
 * This file is plain JavaScript (ESM) on purpose: plugins do not
 * need TypeScript or a build step. The default export is the plugin
 * object the compiler expects:
 *
 *   { name, version, commands: [{ name, kind, props,
 *       check?, renderHtml, renderCanvas }] }
 *
 * TRUST MODEL: plugin code runs with compiler-level trust and
 * renderHtml() output is inserted into the page AS-IS. That is why
 * every user value below passes through helpers.escapeHtml — a
 * quote containing `<script>` must render as text, never as markup.
 * renderCanvas() returns data ops instead of markup, so the canvas
 * generator handles escaping there.
 */

function propValue(node, helpers, name) {
  const prop = helpers.getProp(node.props, name);
  return prop && typeof prop.value === "string" ? prop.value : "";
}

const testimonialPlugin = {
  name: "testimonial",
  version: "1.0.0",
  commands: [
    {
      name: "TESTIMONIAL",
      kind: "block",
      description: "A customer testimonial quote with attribution.",
      example: [
        "plugin:TESTIMONIAL",
        '    QUOTE "Passed first time — brilliant instructor."',
        '    AUTHOR "Aisha Khan"',
        '    ROLE "Passed in Yardley, 2026"',
        "END",
      ].join("\n"),
      props: [
        { name: "QUOTE", type: "string", required: true, description: "The quote text." },
        { name: "AUTHOR", type: "string", required: true, description: "Who said it." },
        { name: "ROLE", type: "string", required: false, description: "Optional context, e.g. job or location." },
      ],

      // Extra semantic check beyond the prop specs: very long
      // quotes make weak testimonials. Warning only — the page
      // still compiles. The span points at the QUOTE prop so an
      // agent can find and shorten it.
      check(node, helpers) {
        const quoteProp = helpers.getProp(node.props, "QUOTE");
        if (!quoteProp || typeof quoteProp.value !== "string") return [];
        if (quoteProp.value.length <= 280) return [];
        return [
          {
            severity: "warning",
            code: "KL3018",
            message: "Quote is long; consider shortening",
            span: quoteProp.span,
          },
        ];
      },

      renderHtml(node, helpers) {
        const quote = propValue(node, helpers, "QUOTE");
        const author = propValue(node, helpers, "AUTHOR");
        const role = propValue(node, helpers, "ROLE");
        const attribution = role
          ? `${helpers.escapeHtml(author)}, ${helpers.escapeHtml(role)}`
          : helpers.escapeHtml(author);
        return (
          `<blockquote><p>“${helpers.escapeHtml(quote)}”</p>` +
          `<footer>— ${attribution}</footer></blockquote>`
        );
      },

      renderCanvas(node, helpers) {
        const quote = propValue(node, helpers, "QUOTE");
        const author = propValue(node, helpers, "AUTHOR");
        const role = propValue(node, helpers, "ROLE");
        if (!quote) return [];
        const op = { op: "quote", text: quote };
        const attribution = role ? `${author}, ${role}` : author;
        if (attribution) op.attribution = attribution;
        return [op];
      },
    },
  ],
};

export default testimonialPlugin;
