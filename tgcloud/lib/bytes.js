// أدوات بايتات صغيرة: بيئة التشغيل لا تسمح بمكتبات npm.

export function utf8(s) {
  const bin = unescape(encodeURIComponent(s));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export const isPdf = (bytes) => {
  let head = '';
  for (const b of bytes.subarray(0, 1024)) head += String.fromCharCode(b);
  return head.includes('%PDF-');
};

const K = [];
const H0 = [];
{
  // ثوابت SHA-256: الجزء الكسري لجذور الأعداد الأولية
  const frac = (x) => ((x - Math.floor(x)) * 0x100000000) | 0;
  for (let n = 2; K.length < 64; n++) {
    let prime = true;
    for (let i = 2; i * i <= n; i++) if (n % i === 0) { prime = false; break; }
    if (!prime) continue;
    if (H0.length < 8) H0.push(frac(Math.sqrt(n)));
    K.push(frac(Math.cbrt(n)));
  }
}

/** بصمة الملف: نفس الملف = نفس البصمة، حتى لو أُعيد رفعه باسم آخر. */
export function sha256(bytes) {
  const h = [...H0];
  const w = new Int32Array(64);
  const length = ((bytes.length + 8) >> 6) * 64 + 64;
  const tail = new Uint8Array(128);
  const full = bytes.length & ~63;                      // الكتل الكاملة تُقرأ مباشرة بدون نسخ
  tail.set(bytes.subarray(full));
  tail[bytes.length - full] = 0x80;
  const view = new DataView(tail.buffer);
  view.setUint32(length - full - 8, Math.floor(bytes.length / 0x20000000));
  view.setUint32(length - full - 4, bytes.length << 3);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));

  for (let off = 0; off < length; off += 64) {
    const src = off < full ? bytes : tail;
    const at = off < full ? off : off - full;
    for (let i = 0; i < 16; i++) {
      const j = at + i * 4;
      w[i] = (src[j] << 24) | (src[j + 1] << 16) | (src[j + 2] << 8) | src[j + 3];
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, k] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (k + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      k = g; g = f; f = e; e = (d + t1) | 0;
      d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    [a, b, c, d, e, f, g, k].forEach((v, i) => { h[i] = (h[i] + v) | 0; });
  }
  return h.map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
}

const CRC = new Uint32Array(256).map((_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1;
  return n;
});
function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** ملف ZIP بدون ضغط (يكفي لملف Excel). files = { name: string } */
export function zip(files) {
  const parts = [];
  const central = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const n = utf8(name);
    const data = utf8(content);
    const crc = crc32(data);
    const common = (v, p) => {                          // الحقول المشتركة بين الترويستين
      v.setUint16(p, 20, true);
      v.setUint16(p + 2, 0x0800, true);
      v.setUint16(p + 8, 0x0021, true);                 // تاريخ ثابت 1980-01-01
      v.setUint32(p + 10, crc, true);
      v.setUint32(p + 14, data.length, true);
      v.setUint32(p + 18, data.length, true);
      v.setUint16(p + 22, n.length, true);
    };
    const local = new Uint8Array(30);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    common(lv, 4);
    const dir = new Uint8Array(46);
    const dv = new DataView(dir.buffer);
    dv.setUint32(0, 0x02014b50, true);
    dv.setUint16(4, 20, true);
    common(dv, 6);
    dv.setUint32(42, offset, true);
    parts.push(local, n, data);
    central.push(dir, n);
    offset += 30 + n.length + data.length;
  }
  const size = central.reduce((s, p) => s + p.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, central.length / 2, true);
  ev.setUint16(10, central.length / 2, true);
  ev.setUint32(12, size, true);
  ev.setUint32(16, offset, true);
  const all = [...parts, ...central, end];
  const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
  let at = 0;
  for (const p of all) { out.set(p, at); at += p.length; }
  return out;
}
