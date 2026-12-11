/**
 * Browser shim for node:crypto (spec 3.9 playground bundle).
 * Implements exactly what the compiler uses: createHash("sha256")
 * with update(text, "utf8").digest("hex"). A real SHA-256 — the
 * proof build hash computed in the browser matches the CLI's.
 */
declare class Hash {
    private chunks;
    update(data: string | Uint8Array, encoding?: string): this;
    digest(encoding: string): string;
}
export declare function createHash(algorithm: string): Hash;
export declare const webcrypto: import("crypto").webcrypto.Crypto;
declare const _default: {
    createHash: typeof createHash;
    webcrypto: import("crypto").webcrypto.Crypto;
};
export default _default;
