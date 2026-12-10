/**
 * Kelik Abstract Syntax Tree.
 *
 * Every node carries a SourceSpan so later phases (semantic analysis,
 * code generation, editor tooling) can point back at the original source.
 */
/** Look up a property by name (first occurrence wins). */
export function getProp(props, name) {
    return props.find((p) => p.name === name);
}
/** Walk every body node depth-first. */
export function walkBody(nodes, visit) {
    for (const node of nodes) {
        visit(node);
        if (node.kind === "Container" || node.kind === "Form" || node.kind === "Plugin" || node.kind === "Modal" || node.kind === "Use") {
            walkBody(node.children, visit);
        }
        else if (node.kind === "Tabs") {
            for (const tab of node.tabs)
                walkBody(tab.children, visit);
        }
        else if (node.kind === "Accordion") {
            for (const item of node.items)
                walkBody(item.children, visit);
        }
    }
}
//# sourceMappingURL=ast.js.map