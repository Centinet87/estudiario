// Downloads your active Canvas courses and pending tasks into js/canvas-datos.js, which the app reads on start.
// The browser cannot call Canvas itself (no CORS), and this way the token never reaches the app.
// Token: CANVAS_TOKEN / CANVAS_URL env vars, else ~/.mcp-universidades.env (same file the universities MCP uses).
// Usage, from the app-estudio folder:  node tools/sync-canvas.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ENV_FILE = path.join(os.homedir(), '.mcp-universidades.env');
const OUT_FILE = path.join(__dirname, '..', 'js', 'canvas-datos.js');
const DEFAULT_URL = 'https://canvas.unab.cl';
const MAX_PAGES = 10;
const REQUEST_MS = 60000; // Canvas can take 10+ s on a page of modules
const DAY_MS = 86400000;
const PAST_DAYS = 7;
const AHEAD_DAYS = 30;
// UNAB prefixes course names with the term and section, e.g. "202620.1912 | ELECTRICIDAD Y MAGNETISMO".
const TERM_PREFIX = /^\s*\d+(\.\d+)?\s*\|\s*/;
/** "202620 | SEGUNDO SEMESTRE 2026" → "Segundo semestre 2026"; short words like "VRA" keep their capitals. */
function termName(raw) {
  const text = raw.replace(TERM_PREFIX, '').trim() || raw;
  const words = text.split(/\s+/).map(w => (w.length > 3 ? w.toLowerCase() : w));
  return words.join(' ').replace(/^\p{Ll}/u, ch => ch.toUpperCase());
}

const TASK_TYPES = new Set(['assignment', 'quiz', 'discussion_topic']);

function readConfig() {
  const file = fs.existsSync(ENV_FILE) ? fs.readFileSync(ENV_FILE, 'utf8') : '';
  const fromFile = Object.fromEntries(file.split(/\r?\n/)
    .map(line => line.trim()).filter(line => line && !line.startsWith('#') && line.includes('='))
    .map(line => [line.slice(0, line.indexOf('=')).trim(), line.slice(line.indexOf('=') + 1).trim()]));
  const url = process.env.CANVAS_URL || fromFile.CANVAS_URL || DEFAULT_URL;
  const token = process.env.CANVAS_TOKEN || fromFile.CANVAS_TOKEN;
  if (!token) throw new Error(`Falta CANVAS_TOKEN. Ponlo en ${ENV_FILE} o como variable de entorno.`);
  if (new URL(url).protocol !== 'https:') throw new Error('CANVAS_URL tiene que empezar con https://');
  return { base: new URL(url).origin, token };
}

const RETRIES = 2;
const RETRY_WAIT_MS = 3000;

/** One GET; Canvas sometimes answers 502/503/504 under load, so those are retried a couple of times. */
async function getOnce(url, token) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(REQUEST_MS) });
    if (res.status < 500 || attempt === RETRIES) return res;
    await new Promise(resolve => setTimeout(resolve, RETRY_WAIT_MS));
  }
}

/** GET that follows Canvas pagination (Link: rel="next"). */
async function getAll(base, token, route) {
  let url = `${base}/api/v1${route}`;
  const items = [];
  for (let page = 0; url && page < MAX_PAGES; page++) {
    const res = await getOnce(url, token);
    if (res.status === 401) throw new Error('Canvas rechazó el token (401). Genera uno nuevo en Cuenta → Configuración.');
    if (!res.ok) throw new Error(`Canvas respondió ${res.status} en ${route}.`);
    items.push(...await res.json());
    const next = /<([^>]+)>;\s*rel="next"/.exec(res.headers.get('link') || '');
    url = next && new URL(next[1]).origin === base ? next[1] : null;
  }
  return items;
}

const FILE_TYPES = [[/\.pdf$/, 'pdf'], [/\.(pptx?|key|odp)$/, 'slides'], [/\.(docx?|odt|rtf|txt)$/, 'doc'], [/\.(xlsx?|csv|ods)$/, 'sheet'], [/\.(mp4|mov|webm|mp3|m4a)$/, 'video']];
const TASK_ITEMS = new Set(['Assignment', 'Quiz', 'Discussion']);
const VIDEO_SITES = /youtube\.com|youtu\.be|vimeo\.com/;

const byPattern = (rules, text) => (rules.find(([re]) => re.test(text)) || [])[1];

/** File type from its title, else from the real file name Canvas gives in content_details (titles are often renamed without extension). */
function fileType(item) {
  const realName = item.content_details && item.content_details.display_name;
  return byPattern(FILE_TYPES, String(item.title || '').toLowerCase()) || byPattern(FILE_TYPES, String(realName || '').toLowerCase()) || 'file';
}

function materialType(item) {
  if (item.type === 'File') return fileType(item);
  if (item.type === 'Page') return 'page';
  if (TASK_ITEMS.has(item.type)) return 'task';
  if (item.type === 'ExternalUrl' || item.type === 'ExternalTool') return VIDEO_SITES.test(item.external_url || '') ? 'video' : 'link';
  return null;
}

/** Module items of one course as links back to Canvas. knownIds: items seen in the last sync (null on the first one, so nothing is "new"). */
function toMaterials(courseId, modules, knownIds) {
  return modules.flatMap(mod => (mod.items || []).map(item => ({ item, type: materialType(item) }))
    .filter(({ item, type }) => type && item.html_url && item.title)
    .map(({ item, type }) => ({
      id: item.id, courseId, module: String(mod.name || 'Material'), title: String(item.title), type, url: item.html_url,
      isNew: Boolean(knownIds) && !knownIds.has(item.id),
    })));
}

/** Material from the previous canvas-datos.js ([] on the first sync or if the file is unreadable). */
function previousMaterials() {
  try {
    const text = fs.readFileSync(OUT_FILE, 'utf8');
    const old = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
    return Array.isArray(old.materials) ? old.materials : [];
  } catch (err) {
    return [];
  }
}

/** A course's material from the last sync, used when Canvas fails for it so it does not vanish from the app. */
const keepPrevious = (previous, courseId) => previous.filter(m => m.courseId === courseId).map(m => ({ ...m, isNew: false }));

/** Material of every course; a course whose modules are closed to students is skipped, not fatal. */
async function fetchMaterials(base, token, courses) {
  const previous = previousMaterials();
  const known = previous.length ? new Set(previous.map(m => m.id)) : null;
  const lists = await Promise.all(courses.map(c => getAll(base, token, `/courses/${c.id}/modules?include[]=items&include[]=content_details&per_page=100`)
    .then(modules => toMaterials(c.id, modules, known))
    .catch(err => {
      process.stderr.write(`Sin material nuevo de «${c.name}» (${err.message}); dejo el de la sincronización anterior.
`);
      return keepPrevious(previous, c.id);
    })));
  return lists.flat();
}

async function main() {
  const { base, token } = readConfig();
  const courses = (await getAll(base, token, '/courses?enrollment_state=active&include[]=term&per_page=100'))
    .filter(c => c.id && c.name && !c.access_restricted_by_date)
    .map(c => ({ id: c.id, name: c.name.replace(TERM_PREFIX, '').trim() || c.name, term: c.term && c.term.name ? termName(c.term.name) : null }));
  const ids = new Set(courses.map(c => c.id));
  const start = new Date(Date.now() - PAST_DAYS * DAY_MS).toISOString();
  const end = new Date(Date.now() + AHEAD_DAYS * DAY_MS).toISOString();
  const items = await getAll(base, token, `/planner/items?start_date=${start}&end_date=${end}&per_page=100`);
  const tasks = items
    .filter(i => TASK_TYPES.has(i.plannable_type) && ids.has(i.course_id) && i.plannable && i.html_url)
    .map(i => ({
      courseId: i.course_id,
      title: i.plannable.title,
      due: i.plannable.due_at || i.plannable_date || null,
      url: new URL(i.html_url, base).href,
      done: Boolean(i.submissions && (i.submissions.submitted || i.submissions.excused)) || Boolean(i.planner_override && i.planner_override.marked_complete),
    }));
  const materials = await fetchMaterials(base, token, courses);
  const data = { syncedAt: new Date().toISOString(), baseUrl: base, courses, tasks, materials };
  fs.writeFileSync(OUT_FILE, `// Generated by tools/sync-canvas.js. Do not edit by hand.\nwindow.CANVAS = ${JSON.stringify(data, null, 1)};\n`);
  const pending = tasks.filter(t => !t.done).length;
  process.stdout.write(`Listo: ${courses.length} cursos, ${pending} tareas pendientes y ${materials.length} materiales. Recarga la app.\n`);
}

if (require.main === module) main().catch(err => { process.stderr.write(`No pude sincronizar con Canvas: ${err.message}\n`); process.exit(1); });
module.exports = { toMaterials, keepPrevious, readConfig, getAll, getOnce, fileType, TERM_PREFIX };
