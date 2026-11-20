/** Small byte / text helpers with no Buffer or TextEncoder dependency (React Native / Hermes safe). */

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

// Char-code tables: no per-character string lookups or temporary arrays (this runs on the whole ledger)
const ENC = new Uint8Array(64);
const DEC = new Uint8Array(256).fill(255);
for (let i = 0; i < 64; i++) {
  ENC[i] = B64.charCodeAt(i);
  DEC[ENC[i]] = i;
}
const PAD = 61; // '='

function codesToString(codes: Uint8Array): string {
  const parts: string[] = [];
  for (let i = 0; i < codes.length; i += 8192) {
    parts.push(String.fromCharCode.apply(null, codes.subarray(i, i + 8192) as unknown as number[]));
  }
  return parts.join('');
}

export function toBase64(bytes: Uint8Array): string {
  const len = bytes.length;
  const codes = new Uint8Array(Math.ceil(len / 3) * 4);
  let o = 0;
  for (let i = 0; i < len; i += 3) {
    const a = bytes[i];
    const b = i + 1 < len ? bytes[i + 1] : 0;
    const c = i + 2 < len ? bytes[i + 2] : 0;
    codes[o++] = ENC[a >> 2];
    codes[o++] = ENC[((a & 3) << 4) | (b >> 4)];
    codes[o++] = i + 1 < len ? ENC[((b & 15) << 2) | (c >> 6)] : PAD;
    codes[o++] = i + 2 < len ? ENC[c & 63] : PAD;
  }
  return codesToString(codes);
}

export function fromBase64(s: string): Uint8Array {
  const out = new Uint8Array(Math.floor((s.length * 3) / 4));
  let o = 0;
  let acc = 0;
  let bits = 0;
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    const v = code < 256 ? DEC[code] : 255;
    if (v === 255) continue; // padding, newlines, anything else is ignored
    acc = (acc << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (acc >> bits) & 255;
      acc &= (1 << bits) - 1;
    }
  }
  return out.subarray(0, o);
}

export function utf8Encode(s: string): Uint8Array {
  const bin = unescape(encodeURIComponent(s));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function utf8Decode(bytes: Uint8Array): string {
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += 8192) {
    parts.push(String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 8192))));
  }
  return decodeURIComponent(escape(parts.join('')));
}
