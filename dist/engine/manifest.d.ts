/**
 * MCP-style tool manifest (spec 3.6): the machine-readable contract
 * an AI agent uses to drive the Kelik engine. The shape follows the
 * Model Context Protocol tools/list convention (name, description,
 * inputSchema) so MCP hosts can register these tools directly; the
 * same operations exist as CLI commands and as the JS API in
 * engine/index.ts.
 */
export interface EngineTool {
    name: string;
    description: string;
    inputSchema: Record<string, unknown>;
    /** The equivalent CLI command. */
    cli: string;
}
export interface EngineToolManifest {
    name: string;
    version: string;
    description: string;
    loop: string[];
    tools: EngineTool[];
}
/** Build the MCP-style manifest for the engine's agent tools. */
export declare function buildToolManifest(): EngineToolManifest;
