// MD5 and MD4 for the Digest and NTLM checks. WebCrypto has neither. Test server only.
const rotl = (x, n) => (x << n) | (x >>> (32 - n));

function words(bytes) {
  const len = bytes.length, out = new Int32Array((((len + 8) >> 6) + 1) * 16);
  for (let i = 0; i < len; i++) out[i >> 2] |= bytes[i] << ((i % 4) * 8);
  out[len >> 2] |= 0x80 << ((len % 4) * 8);
  out[out.length - 2] = (len * 8) | 0;
  return out;
}
function bytesOf(state) {
  const out = new Uint8Array(16);
  state.forEach((v, i) => { for (let j = 0; j < 4; j++) out[i * 4 + j] = (v >>> (j * 8)) & 255; });
  return out;
}

const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0);

export function md5(bytes) {
  const m = words(bytes), state = [0x67452301, 0xefcdab89 | 0, 0x98badcfe | 0, 0x10325476];
  for (let at = 0; at < m.length; at += 16) {
    let [a, b, c, d] = state;
    for (let i = 0; i < 64; i++) {
      let f, g;
      if (i < 16) { f = (b & c) | (~b & d); g = i; }
      else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) % 16; }
      else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) % 16; }
      else { f = c ^ (b | ~d); g = (7 * i) % 16; }
      f = (f + a + K[i] + m[at + g]) | 0;
      a = d; d = c; c = b;
      b = (b + rotl(f, S[(i >> 4) * 4 + (i % 4)])) | 0;
    }
    [a, b, c, d].forEach((v, i) => { state[i] = (state[i] + v) | 0; });
  }
  return bytesOf(state);
}

export function md4(bytes) {
  const m = words(bytes), state = [0x67452301, 0xefcdab89 | 0, 0x98badcfe | 0, 0x10325476];
  for (let at = 0; at < m.length; at += 16) {
    let [a, b, c, d] = state;
    const x = (i) => m[at + i];
    const F = (p, q, r) => (p & q) | (~p & r), G = (p, q, r) => (p & q) | (p & r) | (q & r), H = (p, q, r) => p ^ q ^ r;
    const step = (fn, w, p, q, r, i, s, k) => rotl((w + fn(p, q, r) + x(i) + k) | 0, s);
    for (const i of [0, 4, 8, 12]) {
      a = step(F, a, b, c, d, i, 3, 0); d = step(F, d, a, b, c, i + 1, 7, 0);
      c = step(F, c, d, a, b, i + 2, 11, 0); b = step(F, b, c, d, a, i + 3, 19, 0);
    }
    for (const i of [0, 1, 2, 3]) {
      a = step(G, a, b, c, d, i, 3, 0x5a827999); d = step(G, d, a, b, c, i + 4, 5, 0x5a827999);
      c = step(G, c, d, a, b, i + 8, 9, 0x5a827999); b = step(G, b, c, d, a, i + 12, 13, 0x5a827999);
    }
    for (const i of [0, 2, 1, 3]) {
      a = step(H, a, b, c, d, i, 3, 0x6ed9eba1); d = step(H, d, a, b, c, i + 8, 9, 0x6ed9eba1);
      c = step(H, c, d, a, b, i + 4, 11, 0x6ed9eba1); b = step(H, b, c, d, a, i + 12, 15, 0x6ed9eba1);
    }
    [a, b, c, d].forEach((v, i) => { state[i] = (state[i] + v) | 0; });
  }
  return bytesOf(state);
}

export function hmacMd5(key, data) {
  const block = new Uint8Array(64);
  block.set(key.length > 64 ? md5(key) : key);
  const join = (pad, rest) => { const out = new Uint8Array(64 + rest.length); block.forEach((v, i) => { out[i] = v ^ pad; }); out.set(rest, 64); return out; };
  return md5(join(0x5c, md5(join(0x36, data))));
}
