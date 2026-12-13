/**
 * Default utility classes available on every site (Zain, MAK parity):
 * a Bootstrap-style flex row/column system usable anywhere a CLASS
 * prop is accepted — Builder elements, header/footer columns, plain
 * Kelik source — without defining anything in STYLES.
 *
 *   DIV
 *       CLASS "row"
 *       DIV
 *           CLASS "col-8 col-md-6 col-sm-12"
 *           ...
 *       END
 *       DIV
 *           CLASS "col-4 col-md-6 col-sm-12"
 *           ...
 *       END
 *   END
 *
 * col-N is N/12 of the row on desktop, col-md-N at tablet widths
 * (761–1024px), col-sm-N at mobile widths (≤760px). A site may still
 * define its own CLASS with the same name in STYLES; its declarations
 * layer over the utility defaults.
 */
import type { ClassDefNode, Prop, SourceSpan } from "./ast.js";

const SPAN: SourceSpan = { line: 1, column: 1, endLine: 1, endColumn: 1 };

function prop(name: string, value: string): Prop {
  return { name, value, span: SPAN };
}

function pct(n: number): string {
  return `${Math.round((n / 12) * 100 * 10000) / 10000}%`;
}

function colProps(n: number): Prop[] {
  return [
    prop("FLEXGROW", "0"),
    prop("FLEXSHRINK", "0"),
    prop("FLEXBASIS", pct(n)),
    prop("MAXWIDTH", pct(n)),
    prop("WIDTH", pct(n)),
  ];
}

export const UTILITY_CLASS_NAMES: string[] = [
  "row",
  ...Array.from({ length: 12 }, (_, i) => `col-${i + 1}`),
  ...Array.from({ length: 12 }, (_, i) => `col-md-${i + 1}`),
  ...Array.from({ length: 12 }, (_, i) => `col-sm-${i + 1}`),
];

const UTILITY_SET = new Set(UTILITY_CLASS_NAMES);

export function isUtilityClass(name: string): boolean {
  return UTILITY_SET.has(name);
}

/** Synthetic class definition for a utility name, or null. */
export function utilityClassDef(name: string): ClassDefNode | null {
  if (name === "row") {
    return {
      kind: "Class",
      name,
      props: [prop("DISPLAY", "flex"), prop("WRAP", "true")],
      variants: {},
      span: SPAN,
      nameSpan: SPAN,
    };
  }
  const m = /^col-(?:(md|sm)-)?([1-9]|1[0-2])$/.exec(name);
  if (!m) return null;
  const n = Number(m[2]);
  if (!m[1]) {
    return { kind: "Class", name, props: colProps(n), variants: {}, span: SPAN, nameSpan: SPAN };
  }
  const variant = m[1] === "md" ? "tablet" : "mobile";
  return {
    kind: "Class",
    name,
    props: [],
    variants: { [variant]: { props: colProps(n), span: SPAN } },
    span: SPAN,
    nameSpan: SPAN,
  };
}

/**
 * Merge utility definitions under a site's own class definitions:
 * utilities the page references are included, and a site definition
 * with a utility name layers over the utility defaults.
 */
export function withUtilityClasses(
  defs: ClassDefNode[],
  referenced: ReadonlySet<string>,
): ClassDefNode[] {
  const own = new Map(defs.map((d) => [d.name, d]));
  const out: ClassDefNode[] = [];
  for (const name of referenced) {
    const util = utilityClassDef(name);
    if (util && !own.has(name)) out.push(util);
  }
  for (const def of defs) {
    const util = utilityClassDef(def.name);
    if (!util) {
      out.push(def);
      continue;
    }
    const variants = { ...util.variants };
    for (const [kind, node] of Object.entries(def.variants)) {
      if (!node) continue;
      const base = variants[kind as keyof typeof variants];
      variants[kind as keyof typeof variants] = {
        props: [...(base?.props ?? []), ...node.props],
        span: node.span,
      };
    }
    out.push({ ...def, props: [...util.props, ...def.props], variants });
  }
  return out;
}
