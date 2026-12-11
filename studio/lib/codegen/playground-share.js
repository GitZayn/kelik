/**
 * Playground share links (spec 3.10): the Try playground encodes
 * the editor source into the URL hash so a link carries the
 * exact program.
 *
 * Format: `#k1.<base64url>` — the source is UTF-8 encoded,
 * deflated (zlib format via CompressionStream "deflate"), then
 * base64url-encoded. When CompressionStream is unavailable the
 * fallback is `#k0.<base64url>` over the raw UTF-8 bytes.
 * Decoding accepts both; anything malformed decodes to null and
 * the playground loads its default preset instead.
 *
 * This module holds the TypeScript implementation (used by
 * tests and available to embedders) and PLAYGROUND_SHARE_JS,
 * the equivalent fixed JavaScript string the HTML codegen
 * emits into PLAYGROUND pages. The two must stay format-
 * compatible: the test suite round-trips both directions.
 */
export const SHARE_PREFIX_COMPRESSED = "k1.";
export const SHARE_PREFIX_RAW = "k0.";
/** Cap on decoded source size accepted from a hash (256 KB). */
export const MAX_SHARE_SOURCE_BYTES = 256 * 1024;
function bytesToBase64Url(bytes) {
    let binary = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function base64UrlToBytes(text) {
    if (!/^[A-Za-z0-9_-]+$/.test(text))
        return null;
    const padded = text.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (text.length % 4)) % 4);
    try {
        const binary = atob(padded);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1)
            bytes[i] = binary.charCodeAt(i);
        return bytes;
    }
    catch {
        return null;
    }
}
async function streamThrough(bytes, stream) {
    const writer = stream.writable.getWriter();
    // A malformed deflate payload errors the stream: the reader
    // below surfaces that as a rejection (callers turn it into a
    // null decode), so the writer's own rejections are swallowed
    // here to keep them from escaping as unhandled.
    void writer.write(new Uint8Array(bytes)).catch(() => undefined);
    void writer.close().catch(() => undefined);
    const chunks = [];
    const reader = stream.readable.getReader();
    for (;;) {
        const { done, value } = await reader.read();
        if (done)
            break;
        if (value)
            chunks.push(value);
    }
    const total = chunks.reduce((sum, c) => sum + c.length, 0);
    const out = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
        out.set(chunk, offset);
        offset += chunk.length;
    }
    return out;
}
function compressionAvailable() {
    return typeof CompressionStream !== "undefined" && typeof DecompressionStream !== "undefined";
}
/**
 * Encode playground source into a hash payload ("k1.…" or the
 * "k0.…" raw fallback). The payload excludes the leading '#'.
 */
export async function encodePlaygroundSource(source) {
    const bytes = new TextEncoder().encode(source);
    if (compressionAvailable()) {
        try {
            const deflated = await streamThrough(bytes, new CompressionStream("deflate"));
            return SHARE_PREFIX_COMPRESSED + bytesToBase64Url(deflated);
        }
        catch {
            /* fall through to the raw encoding */
        }
    }
    return SHARE_PREFIX_RAW + bytesToBase64Url(bytes);
}
/**
 * Decode a URL hash ("#k1.…" / "k1.…" / "#k0.…" / "k0.…") back
 * to playground source. Returns null for anything that is not
 * a well-formed share payload — callers load their default.
 */
export async function decodePlaygroundHash(hash) {
    try {
        const payload = hash.startsWith("#") ? hash.slice(1) : hash;
        let bytes;
        if (payload.startsWith(SHARE_PREFIX_COMPRESSED)) {
            const encoded = base64UrlToBytes(payload.slice(SHARE_PREFIX_COMPRESSED.length));
            if (encoded === null || !compressionAvailable())
                return null;
            bytes = await streamThrough(encoded, new DecompressionStream("deflate"));
        }
        else if (payload.startsWith(SHARE_PREFIX_RAW)) {
            bytes = base64UrlToBytes(payload.slice(SHARE_PREFIX_RAW.length));
        }
        else {
            return null;
        }
        if (bytes === null || bytes.length === 0 || bytes.length > MAX_SHARE_SOURCE_BYTES)
            return null;
        const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
        return text.length > 0 ? text : null;
    }
    catch {
        return null;
    }
}
/**
 * The share-link helpers as fixed JavaScript for PLAYGROUND
 * pages (spec 3.10). Defines kpgEncode(source)->Promise<payload>
 * and kpgDecode(hash)->Promise<source|null> in the playground
 * runtime scope. Mirrors encodePlaygroundSource /
 * decodePlaygroundHash above exactly.
 */
export const PLAYGROUND_SHARE_JS = "function kpgB64(bytes){var bin='';for(var i=0;i<bytes.length;i+=32768){bin+=String.fromCharCode.apply(null,bytes.subarray(i,i+32768))}return btoa(bin).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'')}" +
    "function kpgUnb64(text){if(!/^[A-Za-z0-9_-]+$/.test(text))return null;var padded=text.replace(/-/g,'+').replace(/_/g,'/');while(padded.length%4)padded+='=';try{var bin=atob(padded);var bytes=new Uint8Array(bin.length);for(var i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);return bytes}catch(e){return null}}" +
    "function kpgPipe(bytes,stream){var w=stream.writable.getWriter();w.write(bytes).catch(function(){});w.close().catch(function(){});var chunks=[];var r=stream.readable.getReader();function next(){return r.read().then(function(res){if(res.done){var total=0;chunks.forEach(function(c){total+=c.length});var out=new Uint8Array(total);var off=0;chunks.forEach(function(c){out.set(c,off);off+=c.length});return out}if(res.value)chunks.push(res.value);return next()})}return next()}" +
    "function kpgHasCompression(){return typeof CompressionStream!=='undefined'&&typeof DecompressionStream!=='undefined'}" +
    "function kpgEncode(source){var bytes=new TextEncoder().encode(source);if(kpgHasCompression()){return kpgPipe(bytes,new CompressionStream('deflate')).then(function(deflated){return 'k1.'+kpgB64(deflated)},function(){return 'k0.'+kpgB64(bytes)})}return Promise.resolve('k0.'+kpgB64(bytes))}" +
    "function kpgDecode(hash){var payload=hash.charAt(0)==='#'?hash.slice(1):hash;var done=function(bytes){if(!bytes||bytes.length===0||bytes.length>262144)return null;try{var text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);return text.length>0?text:null}catch(e){return null}};if(payload.indexOf('k1.')===0){var enc=kpgUnb64(payload.slice(3));if(!enc||!kpgHasCompression())return Promise.resolve(null);return kpgPipe(enc,new DecompressionStream('deflate')).then(done,function(){return null})}if(payload.indexOf('k0.')===0){return Promise.resolve(done(kpgUnb64(payload.slice(3))))}return Promise.resolve(null)}";
//# sourceMappingURL=playground-share.js.map