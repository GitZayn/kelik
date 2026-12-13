/**
 * Kelik Studio — live SSL/host health probing (parity depth).
 * SERVER-ONLY (Node tls): run from the website's own backend or
 * the CLI, never in the browser. site-health.ts judges facts;
 * this module measures them.
 *
 * Honesty rules:
 *  - A probe that cannot connect (DNS failure, timeout, refused,
 *    reset) reports status "unknown" with the reason — it never
 *    claims the site is down or the certificate is bad, because
 *    the probe itself may be the problem.
 *  - A certificate that is measured and found expired,
 *    self-signed/untrusted, or issued for another hostname is a
 *    "fail" — that is a fact from the handshake.
 *  - Expiring within 21 days is "warn".
 *  - Private/loopback targets are refused unless explicitly
 *    allowed, so a hosted prober cannot be aimed at internal
 *    addresses (SSRF guard).
 */
export type TlsProbeStatus = "pass" | "warn" | "fail" | "unknown";
export interface TlsProbeResult {
    status: TlsProbeStatus;
    host: string;
    port: number;
    checkedAt: string;
    /** Plain-English summary for the health screen. */
    detail: string;
    /** Exact next step; "" when passing. */
    fix: string;
    /** Measured certificate facts; null when unknown. */
    certificate: {
        subject: string;
        issuer: string;
        validFrom: string;
        validTo: string;
        daysToExpiry: number;
        /** Subject alternative names, e.g. ["DNS:example.co.uk"]. */
        altNames: string[];
        fingerprint256: string;
    } | null;
    /** TLS protocol negotiated, e.g. "TLSv1.3"; null when unknown. */
    protocol: string | null;
    /** Whether the chain validated against public roots. */
    authorized: boolean | null;
    authorizationError: string | null;
}
export interface TlsProbeOptions {
    port?: number;
    timeoutMs?: number;
    /** Allow localhost/private targets (local testing only). */
    allowPrivate?: boolean;
    now?: Date;
    /**
     * Injectable connect for tests. Must return a socket-like
     * object emitting "secureConnect"/"error"/"timeout" with
     * getPeerCertificate/authorized/authorizationError/
     * getProtocol/destroy — the TLSSocket surface used here.
     */
    connectImpl?: (options: {
        host: string;
        port: number;
        servername: string;
        rejectUnauthorized: boolean;
        timeout: number;
    }) => ProbeSocket;
}
export interface ProbeSocket {
    on(event: "secureConnect" | "error" | "timeout", listener: (err?: Error) => void): unknown;
    getPeerCertificate(detailed?: boolean): {
        subject?: {
            CN?: string;
        };
        issuer?: {
            CN?: string;
            O?: string;
        };
        valid_from?: string;
        valid_to?: string;
        subjectaltname?: string;
        fingerprint256?: string;
    };
    authorized: boolean;
    authorizationError: Error | null;
    getProtocol(): string | null;
    destroy(): void;
}
export declare function isPrivateHost(host: string): boolean;
/** Does a SAN list cover this host (exact or one-level wildcard)? */
export declare function certificateCoversHost(altNames: string[], host: string): boolean;
/**
 * Probe one host's TLS certificate with a real handshake.
 * `rejectUnauthorized:false` is deliberate: we inspect even a
 * broken certificate so we can report exactly what is wrong,
 * then judge it ourselves (authorized flag + expiry + hostname).
 * No application data is sent.
 */
export declare function probeTls(hostInput: string, options?: TlsProbeOptions): Promise<TlsProbeResult>;
/**
 * Map a probe onto site-health facts. Unknown stays null so the
 * health screen reports "unknown", never a faked pass/fail.
 */
export declare function tlsProbeToHealthFacts(result: TlsProbeResult): {
    httpsOk: boolean | null;
    sslExpiresAt: string | null;
};
