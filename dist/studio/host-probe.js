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
import { connect as tlsConnect } from "node:tls";
const HOST_RE = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i;
const IPV4_RE = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;
export function isPrivateHost(host) {
    const h = host.toLowerCase().replace(/^\[|\]$/g, "");
    if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal"))
        return true;
    if (h === "::1" || h.startsWith("fe80:") || h.startsWith("fc") || h.startsWith("fd"))
        return true;
    const m = IPV4_RE.exec(h);
    if (!m)
        return false;
    const [a, b] = [Number(m[1]), Number(m[2])];
    return (a === 10 || a === 127 || a === 0 ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168) ||
        (a === 169 && b === 254) ||
        (a === 100 && b >= 64 && b <= 127));
}
/** Does a SAN list cover this host (exact or one-level wildcard)? */
export function certificateCoversHost(altNames, host) {
    const wanted = host.toLowerCase();
    for (const entry of altNames) {
        const name = entry.replace(/^DNS:/i, "").trim().toLowerCase();
        if (name === wanted)
            return true;
        if (name.startsWith("*.")) {
            const suffix = name.slice(1); // ".example.co.uk"
            if (wanted.endsWith(suffix) && wanted.slice(0, -suffix.length).split(".").length === 1)
                return true;
        }
    }
    return false;
}
function unknownResult(host, port, now, reason) {
    return {
        status: "unknown",
        host,
        port,
        checkedAt: now.toISOString(),
        detail: `Studio could not complete an SSL check for ${host} (${reason}). ` +
            "That does not prove the site is down — the check itself may have been blocked.",
        fix: "Open the site in a browser and confirm the padlock shows, then run the check again. If it keeps failing, ask your hosting provider whether the domain resolves and the certificate is issued.",
        certificate: null,
        protocol: null,
        authorized: null,
        authorizationError: null,
    };
}
/**
 * Probe one host's TLS certificate with a real handshake.
 * `rejectUnauthorized:false` is deliberate: we inspect even a
 * broken certificate so we can report exactly what is wrong,
 * then judge it ourselves (authorized flag + expiry + hostname).
 * No application data is sent.
 */
export function probeTls(hostInput, options = {}) {
    const now = options.now ?? new Date();
    const port = options.port ?? 443;
    const timeoutMs = options.timeoutMs ?? 8000;
    const host = hostInput.trim().toLowerCase().replace(/^https?:\/\//, "").split("/")[0] ?? "";
    if (!HOST_RE.test(host) && !IPV4_RE.test(host))
        return Promise.resolve(unknownResult(host || hostInput, port, now, "that is not a valid domain name"));
    if (!options.allowPrivate && isPrivateHost(host))
        return Promise.resolve(unknownResult(host, port, now, "private or local addresses are not probed"));
    const connectImpl = options.connectImpl ??
        ((opts) => tlsConnect({
            host: opts.host,
            port: opts.port,
            servername: opts.servername,
            rejectUnauthorized: opts.rejectUnauthorized,
            timeout: opts.timeout,
        }));
    return new Promise((resolve) => {
        let settled = false;
        let socket;
        const finish = (result) => {
            if (settled)
                return;
            settled = true;
            try {
                socket?.destroy();
            }
            catch { /* already gone */ }
            resolve(result);
        };
        try {
            socket = connectImpl({
                host,
                port,
                servername: IPV4_RE.test(host) ? "" : host,
                rejectUnauthorized: false,
                timeout: timeoutMs,
            });
        }
        catch (err) {
            resolve(unknownResult(host, port, now, err instanceof Error ? err.message : "connection failed"));
            return;
        }
        socket.on("timeout", () => finish(unknownResult(host, port, now, `no answer within ${Math.round(timeoutMs / 1000)} seconds`)));
        socket.on("error", (err) => finish(unknownResult(host, port, now, err?.message ?? "connection failed")));
        socket.on("secureConnect", () => {
            try {
                const cert = socket.getPeerCertificate(true);
                const validTo = cert.valid_to ? new Date(cert.valid_to) : null;
                const validFrom = cert.valid_from ? new Date(cert.valid_from) : null;
                if (!validTo || Number.isNaN(validTo.getTime()) || !cert.subject) {
                    finish(unknownResult(host, port, now, "the server presented no readable certificate"));
                    return;
                }
                const altNames = (cert.subjectaltname ?? "")
                    .split(",")
                    .map((s) => s.trim())
                    .filter((s) => s !== "");
                const daysToExpiry = Math.floor((validTo.getTime() - now.getTime()) / 86_400_000);
                const authorized = socket.authorized === true;
                const authorizationError = socket.authorizationError?.message ?? null;
                const coversHost = IPV4_RE.test(host) || certificateCoversHost(altNames, host);
                const certificate = {
                    subject: cert.subject.CN ?? host,
                    issuer: cert.issuer?.O ?? cert.issuer?.CN ?? "Unknown issuer",
                    validFrom: validFrom && !Number.isNaN(validFrom.getTime()) ? validFrom.toISOString() : (cert.valid_from ?? ""),
                    validTo: validTo.toISOString(),
                    daysToExpiry,
                    altNames,
                    fingerprint256: cert.fingerprint256 ?? "",
                };
                const base = {
                    host, port, checkedAt: now.toISOString(), certificate,
                    protocol: socket.getProtocol(), authorized, authorizationError,
                };
                if (daysToExpiry < 0) {
                    finish({
                        ...base, status: "fail",
                        detail: `The SSL certificate for ${host} expired on ${validTo.toDateString()}. Visitors will see a security warning.`,
                        fix: "Ask your hosting provider to renew the certificate (usually automatic once DNS points at the host), then re-check.",
                    });
                }
                else if (!coversHost) {
                    finish({
                        ...base, status: "fail",
                        detail: `The certificate served for ${host} is issued for ${altNames.join(", ") || certificate.subject}, not for ${host}. Browsers will warn visitors.`,
                        fix: "Ask your hosting provider to issue a certificate that includes this exact domain (and www if you use it).",
                    });
                }
                else if (!authorized) {
                    finish({
                        ...base, status: "fail",
                        detail: `The certificate for ${host} did not validate (${authorizationError ?? "untrusted issuer"}). Browsers will warn visitors.`,
                        fix: "Replace any self-signed certificate with one from your hosting provider, and make sure the full chain is installed.",
                    });
                }
                else if (daysToExpiry <= 21) {
                    finish({
                        ...base, status: "warn",
                        detail: `The SSL certificate for ${host} expires in ${daysToExpiry} day${daysToExpiry === 1 ? "" : "s"} (${validTo.toDateString()}).`,
                        fix: "Confirm auto-renewal is on with your hosting provider so the certificate renews before it expires.",
                    });
                }
                else {
                    finish({
                        ...base, status: "pass",
                        detail: `SSL is working for ${host} (${base.protocol ?? "TLS"}, issued by ${certificate.issuer}, expires ${validTo.toDateString()}).`,
                        fix: "",
                    });
                }
            }
            catch (err) {
                finish(unknownResult(host, port, now, err instanceof Error ? err.message : "certificate could not be read"));
            }
        });
    });
}
/**
 * Map a probe onto site-health facts. Unknown stays null so the
 * health screen reports "unknown", never a faked pass/fail.
 */
export function tlsProbeToHealthFacts(result) {
    if (result.status === "unknown")
        return { httpsOk: null, sslExpiresAt: null };
    return {
        httpsOk: result.status === "pass" || result.status === "warn",
        sslExpiresAt: result.certificate?.validTo ?? null,
    };
}
//# sourceMappingURL=host-probe.js.map