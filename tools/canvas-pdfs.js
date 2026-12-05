// Downloads the PDFs of your active Canvas courses to a local folder, one subfolder per course, skipping files already there.
// Then load them in the app from each subject's «Material» (Cargar PDF accepts many files at once).
// Usage, from the app-estudio folder:  node tools/canvas-pdfs.js --list   (only sizes)   |   node tools/canvas-pdfs.js [folder] [--only=ELECTRICIDAD,SIST]
const fs = require('node:fs');
const path = require('node:path');
const { readConfig, getAll, getOnce, fileType, TERM_PREFIX } = require('./sync-canvas.js');

const DEFAULT_DIR = path.join(__dirname, '..', '..', 'PDF Canvas');
const MAX_BYTES = 100 * 1024 * 1024; // same cap as the app's PDF storage
const PDF_MAGIC = '%PDF-';
const MB = 1048576;

/** Name safe for Windows folders: no reserved characters, no trailing dots or spaces. */
const safeName = raw => String(raw).replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 120) || 'archivo';
const withPdf = name => (/\.pdf$/i.test(name) ? name : `${name}.pdf`);

/** PDF files linked from each course's modules, with their size and download URL. */
async function listPdfs(base, token) {
  const courses = (await getAll(base, token, '/courses?enrollment_state=active&per_page=100'))
    .filter(c => c.id && c.name && !c.access_restricted_by_date)
    .map(c => ({ id: c.id, name: c.name.replace(TERM_PREFIX, '').trim() || c.name }));
  const found = [];
  for (const course of courses) {
    const modules = await getAll(base, token, `/courses/${course.id}/modules?include[]=items&include[]=content_details&per_page=100`).catch(() => []);
    const items = modules.flatMap(m => m.items || []).filter(i => i.type === 'File' && i.content_id && fileType(i) === 'pdf');
    const seen = new Set();
    for (const item of items) {
      if (seen.has(item.content_id)) continue;
      seen.add(item.content_id);
      const res = await getOnce(`${base}/api/v1/files/${item.content_id}`, token);
      if (!res.ok) { process.stderr.write(`Sin acceso a «${item.title}» (${res.status}).\n`); continue; }
      const file = await res.json();
      found.push({ course: course.name, name: withPdf(safeName(file.display_name || item.title)), size: file.size || 0, url: file.url });
    }
  }
  return found;
}

/** Downloads one file, checking it is a PDF under the cap, and writes it only inside dir. */
async function download(file, dir) {
  const target = path.resolve(dir, safeName(file.course), file.name);
  if (!target.startsWith(path.resolve(dir) + path.sep)) throw new Error('ruta fuera de la carpeta');
  if (fs.existsSync(target)) return 'ya estaba';
  if (file.size > MAX_BYTES) return 'muy grande, omitido';
  const res = await fetch(file.url, { signal: AbortSignal.timeout(120000) }); // Canvas gives a signed URL: no token needed or sent
  if (!res.ok) throw new Error(`descarga ${res.status}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length > MAX_BYTES) return 'muy grande, omitido';
  if (bytes.subarray(0, PDF_MAGIC.length).toString('latin1') !== PDF_MAGIC) return 'no es PDF, omitido';
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, bytes, { flag: 'wx' });
  return 'descargado';
}

async function main() {
  const args = process.argv.slice(2);
  const isListOnly = args.includes('--list');
  const dir = args.find(a => !a.startsWith('--')) || DEFAULT_DIR;
  const { base, token } = readConfig();
  const only = (args.find(a => a.startsWith('--only=')) || '').slice('--only='.length).split(',').filter(Boolean).map(w => w.toLowerCase());
  const files = (await listPdfs(base, token)).filter(f => !only.length || only.some(w => f.course.toLowerCase().includes(w)));
  const byCourse = {};
  files.forEach(f => { byCourse[f.course] = byCourse[f.course] || { n: 0, bytes: 0 }; byCourse[f.course].n++; byCourse[f.course].bytes += f.size; });
  Object.entries(byCourse).forEach(([c, v]) => process.stdout.write(`${c}: ${v.n} PDF, ${(v.bytes / MB).toFixed(1)} MB\n`));
  process.stdout.write(`Total: ${files.length} PDF, ${(files.reduce((a, f) => a + f.size, 0) / MB).toFixed(1)} MB\n`);
  if (isListOnly) return;
  let done = 0;
  for (const f of files) {
    const status = await download(f, dir).catch(err => `error: ${err.message}`);
    if (status === 'descargado') done++;
    else if (status !== 'ya estaba') process.stdout.write(`${f.course} / ${f.name}: ${status}\n`);
  }
  process.stdout.write(`Listo: ${done} PDF nuevos en ${dir}\n`);
}

if (require.main === module) main().catch(err => { process.stderr.write(`No pude bajar los PDF: ${err.message}\n`); process.exit(1); });
module.exports = { safeName, withPdf };
