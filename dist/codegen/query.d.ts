/**
 * QUERY loop resolution (compile-time content loop).
 *
 * A QUERY block parses onto the BIND node shape (props carry a
 * QUERY "true" marker plus LIMIT/SORT/ORDER), so this module is
 * the one place that turns collected BIND bindings into QUERY
 * bindings: snapshot rows are resolved, sorted and limited at
 * build time, and the binding is pinned non-live — a QUERY never
 * refreshes at runtime (use BIND for live refresh; semantic
 * analysis refuses LIVE/REFRESH on QUERY, KL3177).
 *
 * Row sources, in order:
 *  1. a declared DATA table of the same name — its RECORD seeds,
 *     or build-supplied snapshot rows (compile option
 *     `liveSnapshots`, keyed by source name) projected onto the
 *     table's public FIELDs by collectBindings;
 *  2. build-supplied snapshot rows for "posts"/"products" with no
 *     DATA declaration, projected onto the built-in fields;
 *  3. for "products" with a SHOP block and no DATA "products"
 *     table, the SHOP products themselves.
 * With no rows the EMPTY note renders (honest empty state).
 * Sorting is deterministic: primary key, then title/name, then
 * slug/sku, then source order; rows missing the sort value go
 * last in both directions.
 */
import { type BindNode, type PageNode } from "../ast.js";
import { type LiveBinding, type LiveProjectConfig, type LiveRow } from "../live/model.js";
import { type DataTableSchema } from "../data/schema.js";
/** True when a Bind node came from a QUERY block (or carries the marker). */
export declare function isQueryNode(node: BindNode): boolean;
/** Sort + limit snapshot rows per the QUERY props (semantic-validated). */
export declare function applyQueryRows(rows: LiveRow[], node: BindNode): LiveRow[];
/**
 * Collect BIND bindings with QUERY bindings resolved (rows,
 * sort/limit, non-live). Every codegen surface that renders,
 * proofs or configures bindings must use this instead of
 * collectBindings directly, so the document, mirror, proof
 * claim and live config all carry the same snapshot.
 */
export declare function queryBindings(page: PageNode, schemas?: DataTableSchema[], config?: LiveProjectConfig | null, snapshotOverrides?: Record<string, LiveRow[]>): LiveBinding[];
