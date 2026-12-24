// Rebuilds carreras/catalogo.json from every carreras/<id>/carrera.json, and stops with an error if one is malformed.
// Run: node tools/build-catalog.js           (writes carreras/catalogo.json)
//      node tools/build-catalog.js --check   (only checks; exits 1 if the catalog is out of date)
// The GitHub Action in .github/workflows/catalogo.yml runs it on every push to main.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const CAREERS_DIR = path.join(ROOT, 'carreras');
const OUT = path.join(CAREERS_DIR, 'catalogo.json');
const FORMAT = 1;
const ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const PDF_PATH_RE = /^pdfs\/[A-Za-z0-9._-]+\.pdf$/;
const AREAS = ['agro', 'medicina', 'educacion', 'derecho', 'tecnologia', 'ciencias', 'humanidades', 'sociales', 'negocios', 'artes', 'general'];

const isText = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;

/** Every problem in one carrera.json, as Spanish sentences; an empty list means it is fine. */
function problems(career, folder) {
  const out = [];
  const need = (ok, why) => { if (!ok) out.push(why); };
  need(career && typeof career === 'object', 'no es un objeto JSON');
  if (!out.length) {
    need(career.formato === FORMAT, `"formato" debe ser ${FORMAT}`);
    need(career.id === folder, `"id" debe ser igual al nombre de la carpeta (${folder})`);
    need(ID_RE.test(career.id || ''), '"id" solo lleva minúsculas, números y guiones');
    need(isText(career.nombre, 200), 'falta "nombre"');
    need(AREAS.includes(career.area), `"area" debe ser una de: ${AREAS.join(', ')}`);
    need(Number.isInteger(career.version) && career.version > 0, '"version" debe ser un entero mayor que 0');
    need(DATE_RE.test(career.actualizada || ''), '"actualizada" debe ser una fecha AAAA-MM-DD');
    need(Array.isArray(career.modulos) && career.modulos.length > 0, '"modulos" debe ser una lista con al menos un módulo');
  }
  const seen = new Set();
  for (const [i, m] of (Array.isArray(career && career.modulos) ? career.modulos : []).entries()) {
    const where = `módulo ${i + 1}${m && m.nombre ? ` («${m.nombre}»)` : ''}`;
    if (!m || !isText(m.nombre, 200)) { out.push(`${where}: falta "nombre"`); continue; }
    if (seen.has(m.nombre)) out.push(`${where}: el nombre está repetido`);
    seen.add(m.nombre);
    need(Number.isInteger(m.semestre) && m.semestre >= 1 && m.semestre <= 20, `${where}: "semestre" debe ser un entero de 1 a 20`);
    for (const c of m.tarjetas || []) need(c && isText(c.front, 20000) && isText(c.back, 20000), `${where}: hay una tarjeta sin "front" o "back"`);
    for (const e of m.examenes || []) {
      need(e && isText(e.title, 300) && Array.isArray(e.questions) && e.questions.length > 0, `${where}: hay un examen sin "title" o sin preguntas`);
      for (const q of (e && e.questions) || []) {
        need(q && Number.isInteger(q.n) && isText(q.text, 20000), `${where}: hay una pregunta sin "n" o "text"`);
        if (q && Array.isArray(q.options)) need(q.options.some(o => o && o.key === q.answer), `${where}, pregunta ${q.n}: "answer" no es una de sus alternativas`);
      }
    }
    for (const p of m.pdfs || []) {
      need(p && isText(p.titulo, 200), `${where}: hay un PDF sin "titulo"`);
      need(p && isText(p.fuente, 200) && isText(p.licencia, 100), `${where}: cada PDF necesita "fuente" y "licencia"`);
      const byFile = p && typeof p.archivo === 'string';
      const byLink = p && typeof p.url === 'string';
      need(byFile !== byLink, `${where}: cada PDF lleva "archivo" o "url", no ambos`);
      if (byFile) {
        need(PDF_PATH_RE.test(p.archivo), `${where}: "archivo" debe ser pdfs/nombre.pdf`);
        need(fs.existsSync(path.join(CAREERS_DIR, folder, p.archivo || '')), `${where}: no existe ${folder}/${p.archivo}`);
      }
      if (byLink) need(/^https:\/\/[^\s]+$/.test(p.url), `${where}: "url" debe empezar con https://`);
    }
  }
  return out;
}

const count = (career, key) => career.modulos.reduce((n, m) => n + (m[key] || []).length, 0);

/** The catalog entry of one career: what the app lists before downloading it. */
function entry(career) {
  return {
    id: career.id,
    nombre: career.nombre,
    institucion: career.institucion || '',
    area: career.area,
    version: career.version,
    actualizada: career.actualizada,
    semestres: Math.max(...career.modulos.map(m => m.semestre)),
    modulos: career.modulos.length,
    tarjetas: count(career, 'tarjetas'),
    examenes: count(career, 'examenes'),
    pdfs: count(career, 'pdfs'),
    datos: `carreras/${career.id}/carrera.json`,
  };
}

/** @returns {{catalog: object, errors: string[]}} */
function build() {
  const errors = [];
  const carreras = [];
  const folders = fs.existsSync(CAREERS_DIR) ? fs.readdirSync(CAREERS_DIR, { withFileTypes: true }).filter(d => d.isDirectory() && !d.name.startsWith('.')).map(d => d.name).sort() : [];
  for (const folder of folders) {
    const file = path.join(CAREERS_DIR, folder, 'carrera.json');
    if (!fs.existsSync(file)) { errors.push(`${folder}: falta carrera.json`); continue; }
    let career;
    try { career = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (err) { errors.push(`${folder}: carrera.json no es JSON válido (${err.message})`); continue; }
    const found = problems(career, folder);
    if (found.length) { errors.push(...found.map(p => `${folder}: ${p}`)); continue; }
    carreras.push(entry(career));
  }
  return { catalog: { formato: FORMAT, carreras }, errors };
}

if (require.main === module) {
  const { catalog, errors } = build();
  if (errors.length) {
    process.stderr.write(`Hay problemas en las carreras:\n${errors.map(e => `- ${e}`).join('\n')}\n`);
    process.exit(1);
  }
  const text = `${JSON.stringify(catalog, null, 2)}\n`;
  if (process.argv.includes('--check')) {
    const current = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    if (current !== text) { process.stderr.write('carreras/catalogo.json no está al día: corre node tools/build-catalog.js\n'); process.exit(1); }
    process.stdout.write('carreras/catalogo.json está al día.\n');
  } else {
    fs.writeFileSync(OUT, text, 'utf8');
    process.stdout.write(`carreras/catalogo.json: ${catalog.carreras.map(c => `${c.nombre} v${c.version}`).join(', ') || 'sin carreras'}\n`);
  }
}

module.exports = { problems, entry, build };
