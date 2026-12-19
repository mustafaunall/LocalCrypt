// Run with: node --test
// The app is one HTML file, so the crypto section is cut out of index.html
// between its marker comments and evaluated here. No build step, no copies.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const vectors = JSON.parse(fs.readFileSync(new URL('./vectors.json', import.meta.url), 'utf8'));

const START = '/* ---------- crypto ---------- */';
const END = '/* ---------- dom ---------- */';
assert.ok(html.includes(START) && html.includes(END), 'crypto section markers missing from index.html');

const { buildZip, zipNames, crc32Update, sniffFormat, sniffText, encryptBytes, decryptBytes, encryptBlob, decryptBlob, openBlob, toBase64, fromBase64, HEADER_LEN, MAGIC, MAGIC3, MAGIC4, HEADER3_LEN, META_LEN, TAG_LEN, CHUNK_SIZE } = new Function(
  html.split(START)[1].split(END)[0] +
    '; return { buildZip, zipNames, crc32Update, sniffFormat, sniffText, encryptBytes, decryptBytes, encryptBlob, decryptBlob, openBlob, toBase64, fromBase64, HEADER_LEN, MAGIC, MAGIC3, MAGIC4, HEADER3_LEN, META_LEN, TAG_LEN, CHUNK_SIZE };',
)();

const enc = new TextEncoder();
const dec = new TextDecoder();
const rejects = (promise) => promise.then(() => false, () => true);

test('v2 round trip keeps Unicode intact', async () => {
  const text = 'Merhaba şğüİ 🔐 世界';
  const out = await encryptBytes(enc.encode(text), 'pw');
  assert.equal(dec.decode(await decryptBytes(out, 'pw')), text);
});

test('v2 output starts with the LC2 header and is never the same twice', async () => {
  const a = await encryptBytes(enc.encode('same'), 'pw');
  const b = await encryptBytes(enc.encode('same'), 'pw');
  assert.deepEqual([...a.subarray(0, MAGIC.length)], [...MAGIC]);
  assert.notDeepEqual([...a], [...b], 'salt and nonce must be fresh per call');
});

test('wrong password is rejected', async () => {
  const out = await encryptBytes(enc.encode('secret'), 'right');
  assert.ok(await rejects(decryptBytes(out, 'wrong')));
});

test('every header byte is authenticated', async () => {
  const out = await encryptBytes(enc.encode('secret'), 'pw');
  for (let i = 0; i < HEADER_LEN; i++) {
    const t = out.slice();
    t[i] ^= 1;
    assert.ok(await rejects(decryptBytes(t, 'pw')), `flipping header byte ${i} must fail`);
  }
});

test('tampering with the ciphertext or tag is rejected', async () => {
  const out = await encryptBytes(enc.encode('secret'), 'pw');
  for (const i of [HEADER_LEN, out.length - 1]) {
    const t = out.slice();
    t[i] ^= 1;
    assert.ok(await rejects(decryptBytes(t, 'pw')));
  }
});

test('truncated and empty input is rejected, not crashed on', async () => {
  const out = await encryptBytes(enc.encode('secret'), 'pw');
  assert.ok(await rejects(decryptBytes(out.slice(0, out.length - 5), 'pw')));
  assert.ok(await rejects(decryptBytes(new Uint8Array(0), 'pw')));
  assert.ok(await rejects(decryptBytes(new Uint8Array(10), 'pw')));
});

test('an absurd iteration count in the header is refused before any work', async () => {
  const out = await encryptBytes(enc.encode('x'), 'pw');
  new DataView(out.buffer).setUint32(MAGIC.length, 0xffffffff);
  assert.ok(await rejects(decryptBytes(out, 'pw')));
});

test('binary data survives, including all byte values', async () => {
  const data = new Uint8Array(300_000).map((_, i) => (i * 31 + 7) & 255);
  const back = await decryptBytes(await encryptBytes(data, 'pw'), 'pw');
  assert.equal(back.length, data.length);
  assert.ok(back.every((v, i) => v === data[i]));
});

test('empty plaintext round-trips', async () => {
  const back = await decryptBytes(await encryptBytes(new Uint8Array(0), 'pw'), 'pw');
  assert.equal(back.length, 0);
});

test('base64 helpers round-trip and tolerate pasted whitespace', () => {
  const bytes = new Uint8Array(70_000).map((_, i) => i & 255);
  const b64 = toBase64(bytes);
  assert.deepEqual([...fromBase64(b64)], [...bytes]);
  assert.deepEqual([...fromBase64(b64.replace(/(.{64})/g, '$1\n  '))], [...bytes]);
});

// Frozen vectors: if a future format change breaks these, old user data would
// stop opening. They must keep passing for as long as we claim compatibility.
test('frozen v2 vector still decrypts', async () => {
  const v = vectors.v2;
  assert.equal(dec.decode(await decryptBytes(fromBase64(v.base64), v.password)), v.plaintext);
});

test('frozen legacy v1 vector (100k rounds, no header) still decrypts', async () => {
  const v = vectors.legacyV1;
  assert.equal(dec.decode(await decryptBytes(fromBase64(v.base64), v.password)), v.plaintext);
});

// The "nothing leaves this page" claim is a feature, so guard it.
test('page makes no network requests and loads nothing remote', () => {
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /default-src 'none'/);
  assert.doesNotMatch(html, /<(script|link|img|iframe)\b[^>]*\b(src|href)=["']https?:/i);
  assert.doesNotMatch(html, /\b(fetch|XMLHttpRequest|WebSocket|sendBeacon)\b/);
  assert.doesNotMatch(html, /@import\s+url\(["']?https?:/i);
});

// ---- password helpers (strength estimate + passphrase generator) ----
const PW_START = '/* ---------- password ---------- */';
assert.ok(html.includes(PW_START), 'password section marker missing from index.html');
const pw = new Function(
  html.split(PW_START)[1].split(END)[0] +
    '; return { generatePassphrase, estimateBits, strengthLevel, WORD_BITS, WORD_COUNT, randInt };',
)();

test('generated passphrase has the documented shape and exact entropy', () => {
  const { text, bits } = pw.generatePassphrase();
  assert.match(text, /^([bdfghjklmnprstvz][aeiou]){2}[bdfghjklmnprstvz](-([bdfghjklmnprstvz][aeiou]){2}[bdfghjklmnprstvz]){5}$/);
  assert.equal(pw.WORD_COUNT, 6);
  assert.ok(Math.abs(bits - 6 * Math.log2(16 ** 3 * 5 ** 2)) < 1e-9);
  assert.ok(bits > 99, 'six words should give about 100 bits');
  assert.equal(pw.strengthLevel(bits), 4);
});

test('generated passphrases do not repeat', () => {
  const seen = new Set();
  for (let i = 0; i < 500; i++) seen.add(pw.generatePassphrase().text);
  assert.equal(seen.size, 500);
});

test('randInt stays in range and covers every value', () => {
  const hit = new Set();
  for (let i = 0; i < 2000; i++) {
    const v = pw.randInt(5);
    assert.ok(Number.isInteger(v) && v >= 0 && v < 5);
    hit.add(v);
  }
  assert.equal(hit.size, 5);
});

test('estimate ranks obviously weak passwords below stronger ones', () => {
  const e = pw.estimateBits;
  assert.equal(e(''), 0);
  assert.ok(e('password') < 10, 'common password');
  assert.ok(e('aaaaaaaaaaaa') < e('qzxvkmwjtpny'), 'repeats count for little');
  assert.ok(e('abcdefghijkl') < e('qzxvkmwjtpny'), 'runs count for little');
  assert.ok(e('abc') < e('abcDEF12!'), 'short and simple below mixed');
  assert.ok(e('Tr0ub4dor&3xK!9q') > e('Tr0ub4dor&3'), 'longer is stronger');
});

test('levels are monotonic and typed passwords cannot reach Strong by repeating', () => {
  assert.deepEqual([0, 35, 36, 59, 60, 79, 80].map(pw.strengthLevel), [1, 1, 2, 2, 3, 3, 4]);
  assert.ok(pw.strengthLevel(pw.estimateBits('a'.repeat(200))) < 4);
});


// ---- chunked files: v4 is written, v3 is read ----
const pattern = (n) => new Uint8Array(n).map((_, i) => (i * 131 + 17) & 255);
const bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer());
const sameBytes = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const SMALL = 1024;                         // smallest legal chunk, keeps multi-chunk cases cheap
const META_SEALED = META_LEN + TAG_LEN;     // the sealed metadata chunk that follows the header
const DATA_START = HEADER3_LEN + META_SEALED;
const FULL = SMALL + TAG_LEN;               // one sealed data chunk at the small test size

test('round trip across chunk boundaries, with exact sealed size', async () => {
  for (const size of [0, 1, SMALL - 1, SMALL, SMALL + 1, 3 * SMALL, 3 * SMALL + 7, 10 * SMALL]) {
    const data = pattern(size);
    const sealed = await encryptBlob(new Blob([data]), 'pw', { chunkSize: SMALL });
    const chunks = Math.max(1, Math.ceil(size / SMALL));
    assert.equal(sealed.size, DATA_START + size + chunks * TAG_LEN, `sealed size for ${size}`);
    assert.ok(sameBytes(await bytesOf(await decryptBlob(sealed, 'pw')), data), `round trip for ${size}`);
  }
});

test('header starts with LC4 and is fresh on every call', async () => {
  const a = await bytesOf(await encryptBlob(new Blob(['same']), 'pw'));
  const b = await bytesOf(await encryptBlob(new Blob(['same']), 'pw'));
  assert.deepEqual([...a.subarray(0, MAGIC4.length)], [...MAGIC4]);
  assert.notDeepEqual([...a], [...b]);
});

test('default chunk size is 1 MiB and a multi-chunk file round-trips', async () => {
  assert.equal(CHUNK_SIZE, 1024 * 1024);
  const data = pattern(CHUNK_SIZE * 2 + 12345);
  const sealed = await encryptBlob(new Blob([data]), 'pw');
  assert.equal(sealed.size, DATA_START + data.length + 3 * TAG_LEN);
  assert.ok(sameBytes(await bytesOf(await decryptBlob(sealed, 'pw')), data));
});

test('handles a large file (64 MiB) in chunks', async () => {
  const data = pattern(64 * 1024 * 1024);
  const sealed = await encryptBlob(new Blob([data]), 'pw');
  assert.ok(sameBytes(await bytesOf(await decryptBlob(sealed, 'pw')), data));
});

test('wrong password is rejected', async () => {
  const sealed = await encryptBlob(new Blob([pattern(5000)]), 'right', { chunkSize: SMALL });
  assert.ok(await rejects(decryptBlob(sealed, 'wrong')));
});

test('every header byte is authenticated', async () => {
  const sealed = await bytesOf(await encryptBlob(new Blob([pattern(3000)]), 'pw', { chunkSize: SMALL }));
  for (let i = 0; i < HEADER3_LEN; i++) {
    const t = sealed.slice();
    t[i] ^= 1;
    assert.ok(await rejects(decryptBlob(new Blob([t]), 'pw')), `flipping header byte ${i} must fail`);
  }
});

test('truncation at a chunk boundary is detected', async () => {
  const sealed = await bytesOf(await encryptBlob(new Blob([pattern(4 * SMALL)]), 'pw', { chunkSize: SMALL }));
  for (const keep of [1, 2, 3]) {
    const cut = sealed.slice(0, DATA_START + keep * FULL);
    assert.ok(await rejects(decryptBlob(new Blob([cut]), 'pw')), `keeping ${keep} data chunks must fail`);
  }
});

test('truncation inside a chunk, down to the metadata or the header, is detected', async () => {
  const sealed = await bytesOf(await encryptBlob(new Blob([pattern(3 * SMALL)]), 'pw', { chunkSize: SMALL }));
  for (const keep of [sealed.length - 1, DATA_START + 5, DATA_START, DATA_START - 1, HEADER3_LEN + 5, HEADER3_LEN]) {
    assert.ok(await rejects(decryptBlob(new Blob([sealed.slice(0, keep)]), 'pw')), `cut to ${keep}`);
  }
});

test('reordered, duplicated or appended chunks are rejected', async () => {
  const sealed = await bytesOf(await encryptBlob(new Blob([pattern(4 * SMALL)]), 'pw', { chunkSize: SMALL }));
  const head = sealed.slice(0, DATA_START);
  const chunk = (i) => sealed.slice(DATA_START + i * FULL, DATA_START + (i + 1) * FULL);
  const join = (...parts) => new Blob(parts);
  assert.ok(await rejects(decryptBlob(join(head, chunk(1), chunk(0), chunk(2), chunk(3)), 'pw')), 'swap');
  assert.ok(await rejects(decryptBlob(join(head, chunk(0), chunk(1), chunk(1), chunk(2), chunk(3)), 'pw')), 'duplicate');
  assert.ok(await rejects(decryptBlob(join(sealed, chunk(0)), 'pw')), 'appended chunk');
  assert.ok(await rejects(decryptBlob(join(sealed, new Uint8Array(40)), 'pw')), 'appended bytes');
});

test('flipping a bit in the metadata or in any chunk is rejected', async () => {
  const sealed = await bytesOf(await encryptBlob(new Blob([pattern(2 * SMALL + 5)]), 'pw', { chunkSize: SMALL, name: 'a.txt' }));
  for (const i of [HEADER3_LEN, HEADER3_LEN + META_LEN, DATA_START, DATA_START + FULL + 3, sealed.length - 1]) {
    const t = sealed.slice();
    t[i] ^= 0x80;
    assert.ok(await rejects(decryptBlob(new Blob([t]), 'pw')), `byte ${i}`);
  }
});

test('absurd header values are refused before any work', async () => {
  const sealed = await bytesOf(await encryptBlob(new Blob([pattern(10)]), 'pw', { chunkSize: SMALL }));
  const view = (t) => new DataView(t.buffer);
  const badIter = sealed.slice(); view(badIter).setUint32(4, 0xffffffff);
  const hugeChunk = sealed.slice(); view(hugeChunk).setUint32(8, 0xffffffff);
  const tinyChunk = sealed.slice(); view(tinyChunk).setUint32(8, 1);
  for (const t of [badIter, hugeChunk, tinyChunk]) assert.ok(await rejects(decryptBlob(new Blob([t]), 'pw')));
  assert.ok(await rejects(encryptBlob(new Blob(['x']), 'pw', { chunkSize: 10 })), 'encrypt refuses tiny chunks');
});

test('progress goes null (key derivation) then rises to 1; cancel aborts cleanly', async () => {
  const seen = [];
  await encryptBlob(new Blob([pattern(5 * SMALL)]), 'pw', { chunkSize: SMALL, onProgress: (p) => seen.push(p) });
  assert.equal(seen[0], null);
  assert.equal(seen.at(-1), 1);
  assert.deepEqual(seen.slice(1), [...seen.slice(1)].sort((a, b) => a - b));
  const ac = new AbortController();
  await assert.rejects(
    encryptBlob(new Blob([pattern(5 * SMALL)]), 'pw', { chunkSize: SMALL, signal: ac.signal, onProgress: (p) => { if (p !== null) ac.abort(); } }),
    (e) => e.name === 'AbortError',
  );
});

// ---- hidden file name (v4 metadata chunk) ----
test('the file name round-trips, including Unicode, and is empty when none was given', async () => {
  for (const name of ['report.pdf', 'Ünïcode résumé 🔐.pdf', '世界 (1).txt', 'a'.repeat(255)]) {
    const sealed = await encryptBlob(new Blob([pattern(300)]), 'pw', { chunkSize: SMALL, name });
    const opened = await openBlob(sealed, 'pw');
    assert.equal(opened.name, name);
    assert.ok(sameBytes(await bytesOf(opened.blob), pattern(300)));
  }
  assert.equal((await openBlob(await encryptBlob(new Blob(['x']), 'pw'), 'pw')).name, '');
});

test('the name does not appear in the sealed bytes and its length does not change the size', async () => {
  const secret = 'tax-return-2025-final.pdf';
  const short = await bytesOf(await encryptBlob(new Blob([pattern(500)]), 'pw', { chunkSize: SMALL, name: secret }));
  const long = await bytesOf(await encryptBlob(new Blob([pattern(500)]), 'pw', { chunkSize: SMALL, name: 'x'.repeat(200) + '.bin' }));
  const none = await bytesOf(await encryptBlob(new Blob([pattern(500)]), 'pw', { chunkSize: SMALL }));
  assert.ok(!Buffer.from(short).includes(Buffer.from(secret)), 'name must not appear in plain');
  assert.ok(!Buffer.from(short).includes(Buffer.from('tax-return')), 'no fragment either');
  assert.equal(short.length, long.length);
  assert.equal(short.length, none.length);
});

test('over-long names are cut to fit, never overflowing the block', async () => {
  const name = '界'.repeat(400);                       // 1200 bytes of UTF-8
  const opened = await openBlob(await encryptBlob(new Blob(['x']), 'pw', { name }), 'pw');
  assert.ok(opened.name.length > 0 && opened.name.length <= 255);
  assert.ok(name.startsWith(opened.name));
});

test('restored names are cleaned: no path separators or control characters', async () => {
  for (const [given, expected] of [['../../etc/passwd', '.._.._etc_passwd'], ['a\\b/c.txt', 'a_b_c.txt'], ['bad\u0000name\n.txt', 'bad_name_.txt'], ['..', ''], ['   ', '']]) {
    const opened = await openBlob(await encryptBlob(new Blob(['x']), 'pw', { name: given }), 'pw');
    assert.equal(opened.name, expected, JSON.stringify(given));
  }
});

test('the metadata chunk is bound to its position', async () => {
  const sealed = await bytesOf(await encryptBlob(new Blob([pattern(2 * SMALL)]), 'pw', { chunkSize: SMALL, name: 'real.txt' }));
  const meta = sealed.slice(HEADER3_LEN, DATA_START);
  const data0 = sealed.slice(DATA_START, DATA_START + FULL);
  const data1 = sealed.slice(DATA_START + FULL);
  const head = sealed.slice(0, HEADER3_LEN);
  // a data chunk cannot be passed off as metadata, nor metadata as data
  assert.ok(await rejects(decryptBlob(new Blob([head, data0, meta, data1]), 'pw')));
  assert.ok(await rejects(decryptBlob(new Blob([head, new Uint8Array(META_LEN + TAG_LEN), data0, data1]), 'pw')));
  // dropping the metadata chunk turns it into a (failing) v3-style stream
  assert.ok(await rejects(decryptBlob(new Blob([head, data0, data1]), 'pw')));
});

test('openBlob and decryptBlob still open v2 and legacy v1 files, with no name', async () => {
  const v2 = vectors.v2;
  const o2 = await openBlob(new Blob([fromBase64(v2.base64)]), v2.password);
  assert.equal(dec.decode(await bytesOf(o2.blob)), v2.plaintext);
  assert.equal(o2.name, '');
  const v1 = vectors.legacyV1;
  assert.equal(dec.decode(await bytesOf(await decryptBlob(new Blob([fromBase64(v1.base64)]), v1.password))), v1.plaintext);
  const fresh = await encryptBytes(pattern(5000), 'pw');
  assert.ok(sameBytes(await bytesOf(await decryptBlob(new Blob([fresh]), 'pw')), pattern(5000)));
});

// Frozen vectors for the chunked formats. v3 is no longer written, so only this keeps it honest.
test('frozen v3 vector still decrypts, with no name (3 chunks of 1 KiB)', async () => {
  const v = vectors.v3;
  const opened = await openBlob(new Blob([fromBase64(v.base64)]), v.password);
  assert.ok(sameBytes(await bytesOf(opened.blob), pattern(v.length)));
  assert.equal(opened.name, '');
});

test('frozen v4 vector still decrypts and restores its name', async () => {
  const v = vectors.v4;
  const opened = await openBlob(new Blob([fromBase64(v.base64)]), v.password);
  assert.ok(sameBytes(await bytesOf(opened.blob), pattern(v.length)));
  assert.equal(opened.name, v.name);
});


// ---- recognising LocalCrypt output (drives the automatic switch to Decrypt) ----
test('sniffFormat recognises every written and readable format', async () => {
  assert.equal(sniffFormat(await encryptBytes(enc.encode('x'), 'pw')), 'v2');
  assert.equal(sniffFormat(await bytesOf(await encryptBlob(new Blob(['x']), 'pw'))), 'v4');
  assert.equal(sniffFormat(fromBase64(vectors.v3.base64)), 'v3');
  assert.equal(sniffFormat(fromBase64(vectors.v4.base64)), 'v4');
});

test('sniffFormat returns null for anything else, including legacy v1 and short input', () => {
  assert.equal(sniffFormat(new Uint8Array(0)), null);
  assert.equal(sniffFormat(new Uint8Array([0x4c, 0x43])), null);
  assert.equal(sniffFormat(enc.encode('Hello, this is plain text')), null);
  assert.equal(sniffFormat(fromBase64(vectors.legacyV1.base64)), null);
  assert.equal(sniffFormat(new Uint8Array(64)), null);
});

test('sniffText recognises encrypted text, tolerating whitespace, and ignores ordinary text', async () => {
  const text = toBase64(await encryptBytes(enc.encode('secret'), 'pw'));
  assert.equal(sniffText(text), 'v2');
  assert.equal(sniffText('\n  ' + text.replace(/(.{20})/g, '$1\n')), 'v2');
  assert.equal(sniffText(toBase64(fromBase64(vectors.v4.base64))), 'v4');
  for (const plain of ['', 'hello', 'Hello world, this is a note', 'TEMy', '{"a":1}', 'password123', '🔐🔐🔐🔐🔐🔐🔐🔐']) {
    assert.equal(sniffText(plain), null, JSON.stringify(plain));
  }
  assert.equal(sniffText(toBase64(fromBase64(vectors.legacyV1.base64))), null, 'legacy v1 has no magic');
});

test('random data is not mistaken for LocalCrypt output', () => {
  let hits = 0;
  for (let i = 0; i < 2000; i++) {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    if (sniffFormat(bytes) || sniffText(toBase64(bytes))) hits++;
  }
  assert.equal(hits, 0);
});


// ---- several files in one ZIP ----
// An independent reader: it trusts nothing the writer says without cross-checking the
// central directory against the local headers and against node's own CRC-32.
function readZip(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const eocd = bytes.length - 22;
  assert.equal(v.getUint32(eocd, true), 0x06054b50, 'end-of-central-directory signature');
  const count = v.getUint16(eocd + 10, true);
  assert.equal(v.getUint16(eocd + 8, true), count);
  const dirSize = v.getUint32(eocd + 12, true), dirStart = v.getUint32(eocd + 16, true);
  assert.equal(dirStart + dirSize, eocd, 'central directory ends where the end record starts');
  const entries = [];
  let p = dirStart;
  for (let i = 0; i < count; i++) {
    assert.equal(v.getUint32(p, true), 0x02014b50, 'central header signature');
    const e = {
      flags: v.getUint16(p + 8, true), method: v.getUint16(p + 10, true),
      time: v.getUint16(p + 12, true), date: v.getUint16(p + 14, true),
      crc: v.getUint32(p + 16, true), csize: v.getUint32(p + 20, true), usize: v.getUint32(p + 24, true),
    };
    const nlen = v.getUint16(p + 28, true), elen = v.getUint16(p + 30, true), clen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    e.name = dec.decode(bytes.subarray(p + 46, p + 46 + nlen));
    assert.equal(v.getUint32(local, true), 0x04034b50, 'local header signature');
    const lnlen = v.getUint16(local + 26, true), lelen = v.getUint16(local + 28, true);
    assert.equal(dec.decode(bytes.subarray(local + 30, local + 30 + lnlen)), e.name, 'local and central names agree');
    assert.equal(v.getUint32(local + 14, true), e.crc, 'local and central CRC agree');
    assert.equal(v.getUint32(local + 22, true), e.usize);
    const start = local + 30 + lnlen + lelen;
    e.data = bytes.subarray(start, start + e.usize);
    entries.push(e);
    p += 46 + nlen + elen + clen;
  }
  assert.equal(p, dirStart + dirSize, 'central directory is fully consumed');
  return entries;
}
const zipOf = async (files, opts) => bytesOf(await buildZip(files, opts));
const mkFile = (bytes, name, lastModified = Date.UTC(2024, 4, 6, 12, 0, 0)) => new File([bytes], name, { lastModified });

test('zip: several files come out byte-identical with correct CRCs and stored method', async () => {
  const files = [
    mkFile(pattern(5 * 1024 * 1024 + 17), 'big.bin'),     // crosses the 4 MiB read step
    mkFile(new Uint8Array(0), 'empty.txt'),
    mkFile(enc.encode('Merhaba şğü 🔐'), 'Ünïcode résumé 🔐.txt'),
    mkFile(pattern(1), 'one.dat'),
  ];
  const entries = readZip(await zipOf(files));
  assert.equal(entries.length, 4);
  for (const [i, e] of entries.entries()) {
    const original = new Uint8Array(await files[i].arrayBuffer());
    assert.equal(e.name, files[i].name);
    assert.ok(sameBytes(e.data, original), e.name);
    assert.equal(e.crc, zlib.crc32(original), `CRC of ${e.name}`);
    assert.equal(e.method, 0, 'stored, not compressed');
    assert.equal(e.csize, e.usize);
    assert.equal(e.flags & 0x0800, 0x0800, 'UTF-8 name flag');
  }
});

test('zip: crc32Update matches node zlib across chunk splits', () => {
  const data = pattern(100_000);
  assert.equal(crc32Update(0, new Uint8Array(0)), 0);
  assert.equal(crc32Update(0, enc.encode('123456789')), 0xCBF43926, 'standard check value');
  let crc = 0;
  for (let i = 0; i < data.length; i += 7777) crc = crc32Update(crc, data.subarray(i, i + 7777));
  assert.equal(crc, zlib.crc32(data));
});

test('zip: names are cleaned, plain, and unique', () => {
  const names = zipNames([{ name: 'a.txt' }, { name: 'a.txt' }, { name: 'A.TXT' }, { name: 'noext' }, { name: 'noext' }, { name: '../evil/x.txt' }, { name: '' }, { name: '..' }, { name: 'dir\\win.txt' }]);
  assert.deepEqual(names, ['a.txt', 'a (2).txt', 'A (3).TXT', 'noext', 'noext (2)', '.._evil_x.txt', 'file', 'file (2)', 'dir_win.txt']);
  for (const n of names) assert.ok(!/[\\/]/.test(n));
});

test('zip: timestamps are encoded as DOS date and time, and pre-1980 is clamped', async () => {
  const local = new Date(2024, 4, 6, 7, 8, 10);                       // local time, as DOS stores it
  const [a, b] = readZip(await zipOf([mkFile(pattern(3), 'a', local.getTime()), mkFile(pattern(3), 'b', 0)]));
  assert.deepEqual([1980 + (a.date >> 9), (a.date >> 5) & 15, a.date & 31], [2024, 5, 6]);
  assert.deepEqual([a.time >> 11, (a.time >> 5) & 63, (a.time & 31) * 2], [7, 8, 10]);
  assert.deepEqual([1980 + (b.date >> 9), (b.date >> 5) & 15, b.date & 31], [1980, 1, 1]);
});

test('zip: edge cases, a single empty file and all-empty files', async () => {
  const [one] = readZip(await zipOf([mkFile(new Uint8Array(0), 'e')]));
  assert.equal(one.usize, 0);
  assert.equal(one.crc, 0);
  assert.equal(readZip(await zipOf([mkFile(new Uint8Array(0), 'x'), mkFile(new Uint8Array(0), 'y')])).length, 2);
});

test('zip: refuses nothing, too many files, or more than 2 GiB, before reading anything', async () => {
  await assert.rejects(buildZip([]), /no-files/);
  const many = Array.from({ length: 1001 }, (_, i) => ({ name: `f${i}`, size: 0 }));
  await assert.rejects(buildZip(many), /too-many-files/);
  await assert.rejects(buildZip([{ name: 'huge', size: 3 * 1024 ** 3 }]), /zip-too-large/);
  assert.equal(readZip(await zipOf(Array.from({ length: 1000 }, (_, i) => mkFile(pattern(2), `f${i}`)))).length, 1000);
});

test('zip: progress rises to 1 and cancel aborts cleanly', async () => {
  const files = [mkFile(pattern(9 * 1024 * 1024), 'a'), mkFile(pattern(3 * 1024 * 1024), 'b')];
  const seen = [];
  await buildZip(files, { onProgress: (p) => seen.push(p) });
  assert.equal(seen.at(-1), 1);
  assert.deepEqual(seen, [...seen].sort((x, y) => x - y));
  const ac = new AbortController();
  await assert.rejects(buildZip(files, { signal: ac.signal, onProgress: () => ac.abort() }), (e) => e.name === 'AbortError');
});

test('zip: end to end, packed, encrypted, decrypted, and still a valid zip with the stored name', async () => {
  const files = [mkFile(pattern(2 * SMALL + 3), 'one.bin'), mkFile(enc.encode('hello'), 'two.txt')];
  const sealed = await encryptBlob(await buildZip(files), 'pw', { chunkSize: SMALL, name: 'LocalCrypt-files.zip' });
  const opened = await openBlob(sealed, 'pw');
  assert.equal(opened.name, 'LocalCrypt-files.zip');
  const entries = readZip(await bytesOf(opened.blob));
  assert.deepEqual(entries.map((e) => e.name), ['one.bin', 'two.txt']);
  assert.ok(sameBytes(entries[0].data, pattern(2 * SMALL + 3)));
  assert.equal(dec.decode(entries[1].data), 'hello');
});

// ---- accessibility guard: theme colours keep WCAG contrast in both themes ----
function themeTokens(selector) {
  const m = html.match(new RegExp(selector.replace(/[[\]"=]/g, '\\$&') + '\\s*\\{([^}]*)\\}'));
  assert.ok(m, `CSS block ${selector} not found`);
  return Object.fromEntries([...m[1].matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map((x) => [x[1], x[2]]));
}
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const dark = themeTokens(':root');
const light = { ...dark, ...themeTokens('[data-theme="light"]') };

for (const [name, t] of [['dark', dark], ['light', light]]) {
  test(`${name} theme: text, accent and control colours meet WCAG contrast`, () => {
    const needs = [
      // text needs 4.5:1
      ['text', 'bg', 4.5], ['text', 'surface', 4.5], ['text', 'raised', 4.5],
      ['muted', 'bg', 4.5], ['muted', 'surface', 4.5], ['muted', 'raised', 4.5],
      ['on-signal', 'signal', 4.5], ['err', 'surface', 4.5], ['err', 'raised', 4.5], ['ok', 'raised', 4.5],
      // non-text parts that identify a control need 3:1
      ['signal', 'bg', 3], ['signal', 'surface', 3], ['focus', 'bg', 3], ['focus', 'surface', 3],
      ['edge', 'bg', 3], ['edge', 'surface', 3], ['edge', 'raised', 3],
    ];
    for (const [fg, bg, min] of needs) {
      const ratio = contrast(t[fg], t[bg]);
      assert.ok(ratio >= min, `${name}: ${fg} ${t[fg]} on ${bg} ${t[bg]} is ${ratio.toFixed(2)}:1, needs ${min}:1`);
    }
  });
}

test('form controls draw their boundary with the accessible edge colour', () => {
  for (const selector of ['input[type=password], input[type=text], textarea', '.ghost', '.drop', '.mode', '.icon-btn']) {
    const rule = html.match(new RegExp(selector.replace(/[[\]=,.]/g, '\\$&') + '\\s*\\{([^}]*)\\}'));
    assert.ok(rule, `rule ${selector} not found`);
    assert.match(rule[1], /var\(--edge\)/, `${selector} must use --edge for its border`);
  }
});

test('password fields do not invite saved-login autofill, and unsupported browsers are told up front', () => {
  assert.match(html, /<input type="password" id="pw" autocomplete="new-password"/);
  assert.match(html, /<input type="password" id="pw2" autocomplete="new-password"/);
  assert.match(html, /id="unsupported"[^>]*role="alert"/);
  assert.match(html, /if \(!subtle\) \{\s*\$\('unsupported'\)\.hidden = false;/);
});
