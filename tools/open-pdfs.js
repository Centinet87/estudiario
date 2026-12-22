// Downloads the free, legal PDFs listed in tools/open-pdfs.json into libros-abiertos/<career>/<subject>/, skipping files already there.
// Usage, from the estudiario folder:  node tools/open-pdfs.js [folder]
const fs = require('node:fs');
const path = require('node:path');
const { Readable, Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { safeName } = require('./canvas-pdfs.js');

const LIST = require('./open-pdfs.json');
const DEFAULT_DIR = path.join(__dirname, '..', '..', 'libros-abiertos');
const MAX_BYTES = 600 * 1024 * 1024; // the largest OpenStax book is about 455 MB
const PDF_MAGIC = '%PDF-';
const TIMEOUT_MS = 15 * 60 * 1000;

/** Downloads one file to a .part file, checks it is a PDF, then renames it, so a cut download never looks finished. */
async function download(entry, dir) {
  const root = path.resolve(dir);
  const target = path.resolve(root, safeName(entry.career), safeName(entry.subject), `${safeName(entry.name)}.pdf`);
  if (!target.startsWith(root + path.sep)) throw new Error('ruta fuera de la carpeta');
  if (fs.existsSync(target)) return 'ya estaba';
  // A browser User-Agent: some servers (e.g. fbi.gov) answer 403 to the empty default one.
  const res = await fetch(entry.url, { redirect: 'follow', headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`respondió ${res.status}`);
  if (Number(res.headers.get('content-length')) > MAX_BYTES) return 'muy grande, omitido';
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const part = `${target}.part`;
  // Streamed to disk: holding a 450 MB book in memory broke every download after it.
  let bytes = 0;
  const cap = new Transform({ transform(chunk, _enc, done) { bytes += chunk.length; done(bytes > MAX_BYTES ? new Error('muy grande') : null, chunk); } });
  try {
    await pipeline(Readable.fromWeb(res.body), cap, fs.createWriteStream(part));
    const head = Buffer.alloc(PDF_MAGIC.length);
    const fd = fs.openSync(part, 'r');
    fs.readSync(fd, head, 0, head.length, 0);
    fs.closeSync(fd);
    if (head.toString('latin1') !== PDF_MAGIC) throw new Error('no es PDF');
    fs.renameSync(part, target);
  } catch (err) {
    fs.rmSync(part, { force: true });
    throw err;
  }
  return `descargado (${(bytes / 1048576).toFixed(1)} MB)`;
}

/** One retry: big files from far servers sometimes get cut halfway. */
const downloadWithRetry = (entry, dir) => download(entry, dir).catch(() => download(entry, dir));

async function main() {
  const dir = process.argv[2] || DEFAULT_DIR;
  let done = 0;
  // OpenStax books (up to 450 MB) last: when one gets cut the connection can drop, and the small files should be in by then.
  const ordered = [...LIST.filter(e => !e.url.includes('openstax')), ...LIST.filter(e => e.url.includes('openstax'))];
  for (const entry of ordered) {
    const status = await downloadWithRetry(entry, dir).catch(err => `error: ${err.message}${err.cause ? ` (${err.cause.code || err.cause.message})` : ''}`);
    if (status.startsWith('descargado')) done++;
    process.stdout.write(`${entry.career} / ${entry.subject} / ${entry.name}: ${status}\n`);
  }
  process.stdout.write(`Listo: ${done} PDF nuevos en ${dir}\n`);
}

main().catch(err => { process.stderr.write(`No pude bajar los PDF: ${err.message}\n`); process.exit(1); });
