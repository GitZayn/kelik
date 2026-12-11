/**
 * Browser shim for node:zlib (spec 3.9 playground bundle).
 * Implements gzipSync with a real DEFLATE compressor (LZ77 +
 * fixed Huffman, RFC 1951) and a gzip wrapper (RFC 1952), so the
 * proof record's gzip claim is a genuine compressed size measured
 * in the browser. Note: zlib (Node) and this compressor may choose
 * different encodings, so a browser-compiled file's gzip figure can
 * differ by a few bytes from `kelik verify` under Node — the
 * playground status line says sizes are measured in-browser.
 */
const LENGTH_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LENGTH_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
class BitWriter {
    bytes = [];
    bitBuf = 0;
    bitLen = 0;
    write(value, bits) {
        this.bitBuf |= value << this.bitLen;
        this.bitLen += bits;
        while (this.bitLen >= 8) {
            this.bytes.push(this.bitBuf & 0xff);
            this.bitBuf >>= 8;
            this.bitLen -= 8;
        }
    }
    /** Huffman codes are written most-significant-bit first. */
    writeHuff(code, bits) {
        let reversed = 0;
        for (let i = 0; i < bits; i++)
            reversed = (reversed << 1) | ((code >> i) & 1);
        this.write(reversed, bits);
    }
    finish() {
        if (this.bitLen > 0)
            this.bytes.push(this.bitBuf & 0xff);
        return new Uint8Array(this.bytes);
    }
}
/** Fixed Huffman literal/length code for a symbol (RFC 1951 §3.2.6). */
function litCode(sym) {
    if (sym < 144)
        return [0x30 + sym, 8];
    if (sym < 256)
        return [0x190 + (sym - 144), 9];
    if (sym < 280)
        return [sym - 256, 7];
    return [0xc0 + (sym - 280), 8];
}
function lengthSymbol(len) {
    for (let i = LENGTH_BASE.length - 1; i >= 0; i--) {
        if (len >= LENGTH_BASE[i]) {
            return [257 + i, len - LENGTH_BASE[i], LENGTH_EXTRA[i]];
        }
    }
    return [257, 0, 0];
}
function distSymbol(dist) {
    for (let i = DIST_BASE.length - 1; i >= 0; i--) {
        if (dist >= DIST_BASE[i]) {
            return [i, dist - DIST_BASE[i], DIST_EXTRA[i]];
        }
    }
    return [0, 0, 0];
}
/** DEFLATE with LZ77 hash-chain matching + fixed Huffman. */
function deflate(data) {
    const w = new BitWriter();
    w.write(1, 1); // BFINAL
    w.write(1, 2); // BTYPE = fixed Huffman
    const HASH_BITS = 15;
    const HASH_SIZE = 1 << HASH_BITS;
    const head = new Int32Array(HASH_SIZE).fill(-1);
    const prev = new Int32Array(data.length).fill(-1);
    const hashAt = (i) => (((data[i] << 10) ^ (data[i + 1] << 5) ^ data[i + 2]) & (HASH_SIZE - 1));
    const insert = (i) => {
        if (i + 2 >= data.length)
            return;
        const h = hashAt(i);
        prev[i] = head[h];
        head[h] = i;
    };
    let i = 0;
    while (i < data.length) {
        let bestLen = 0;
        let bestDist = 0;
        if (i + 2 < data.length) {
            let cand = head[hashAt(i)];
            let tries = 0;
            const maxLen = Math.min(258, data.length - i);
            while (cand >= 0 && i - cand <= 32768 && tries < 64) {
                let len = 0;
                while (len < maxLen && data[cand + len] === data[i + len])
                    len++;
                if (len >= 3 && len > bestLen) {
                    bestLen = len;
                    bestDist = i - cand;
                    if (len >= maxLen)
                        break;
                }
                cand = prev[cand];
                tries++;
            }
        }
        if (bestLen >= 3) {
            const [sym, extra, extraBits] = lengthSymbol(bestLen);
            const [code, bits] = litCode(sym);
            w.writeHuff(code, bits);
            if (extraBits > 0)
                w.write(extra, extraBits);
            const [dsym, dextra, dextraBits] = distSymbol(bestDist);
            w.writeHuff(dsym, 5);
            if (dextraBits > 0)
                w.write(dextra, dextraBits);
            for (let j = 0; j < bestLen; j++)
                insert(i + j);
            i += bestLen;
        }
        else {
            const [code, bits] = litCode(data[i]);
            w.writeHuff(code, bits);
            insert(i);
            i++;
        }
    }
    const [endCode, endBits] = litCode(256);
    w.writeHuff(endCode, endBits);
    return w.finish();
}
const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++)
            c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        table[n] = c >>> 0;
    }
    return table;
})();
function crc32(data) {
    let c = 0xffffffff;
    for (let i = 0; i < data.length; i++)
        c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
}
export function gzipSync(input) {
    const data = typeof input === "string" ? new TextEncoder().encode(input) : input;
    const body = deflate(data);
    const out = new Uint8Array(10 + body.length + 8);
    out.set([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 0xff], 0);
    out.set(body, 10);
    const view = new DataView(out.buffer);
    view.setUint32(10 + body.length, crc32(data), true);
    view.setUint32(14 + body.length, data.length >>> 0, true);
    return out;
}
export default { gzipSync };
//# sourceMappingURL=zlib.js.map