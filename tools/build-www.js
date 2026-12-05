// Copies the app into www/, the folder Firebase Hosting and Capacitor (Android) publish, with the Firebase SDK bundled locally.
// Usage, from app-estudio:  node tools/build-www.js            (web, without the personal Canvas data)
//                           node tools/build-www.js --android  (APK)
//                           node tools/build-www.js --desktop  (Tauri installer)
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'www');
const FILES = ['index.html', 'styles.css', 'icon.svg'];
const FIREBASE = ['firebase-app-compat.js', 'firebase-auth-compat.js', 'firebase-firestore-compat.js'];

/**
 * Capacitor's Android bridge is injected as an inline <script>, which script-src 'self' blocks.
 * shortcut: the APK allows inline scripts; the app itself never builds HTML from data. Upgrade if Capacitor ships a CSP-safe bridge.
 */
const forAndroid = html => html.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'");

const CANVAS_DATA = 'canvas-datos.js';
const CANVAS_TAG = `  <script src="js/${CANVAS_DATA}"></script>\n`;

/** The public site must not serve the owner's Canvas courses and tasks; only the APK and the desktop app carry them. */
function forWeb(html) {
  const normalized = html.replace(/\r\n/g, '\n');
  if (!normalized.includes(CANVAS_TAG)) throw new Error(`No encontré el <script> de ${CANVAS_DATA} en index.html.`);
  return normalized.replace(CANVAS_TAG, '');
}

/** KaTeX with its fonts (woff2 is enough for every browser the app supports) and the chemistry extension. */
function copyKatex() {
  const dist = path.join(ROOT, 'node_modules', 'katex', 'dist');
  const out = path.join(OUT, 'vendor', 'katex');
  fs.mkdirSync(path.join(out, 'fonts'), { recursive: true });
  for (const file of ['katex.min.js', 'katex.min.css']) fs.copyFileSync(path.join(dist, file), path.join(out, file));
  fs.copyFileSync(path.join(dist, 'contrib', 'mhchem.min.js'), path.join(out, 'mhchem.min.js'));
  for (const font of fs.readdirSync(path.join(dist, 'fonts')).filter(f => f.endsWith('.woff2'))) {
    fs.copyFileSync(path.join(dist, 'fonts', font), path.join(out, 'fonts', font));
  }
}

/** @param {'web'|'android'|'desktop'} target */
function build(target) {
  const isWeb = target === 'web';
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(path.join(OUT, 'vendor'), { recursive: true });
  for (const file of FILES) fs.copyFileSync(path.join(ROOT, file), path.join(OUT, file));
  const keep = src => !path.basename(src).startsWith('.') && !(isWeb && path.basename(src) === CANVAS_DATA);
  fs.cpSync(path.join(ROOT, 'js'), path.join(OUT, 'js'), { recursive: true, filter: keep });
  for (const file of FIREBASE) fs.copyFileSync(path.join(ROOT, 'node_modules', 'firebase', file), path.join(OUT, 'vendor', file));
  copyKatex();
  const index = path.join(OUT, 'index.html');
  const html = fs.readFileSync(index, 'utf8');
  if (isWeb) fs.writeFileSync(index, forWeb(html));
  if (target === 'android') {
    if (!html.includes("script-src 'self'")) throw new Error('No encontré script-src en el CSP de index.html.');
    fs.writeFileSync(index, forAndroid(html));
  }
  process.stdout.write(`Listo: www/ para ${{ web: 'la web', android: 'Android', desktop: 'escritorio' }[target]}.\n`);
}

if (require.main === module) {
  const target = process.argv.includes('--android') ? 'android' : process.argv.includes('--desktop') ? 'desktop' : 'web';
  try { build(target); } catch (err) { process.stderr.write(`No pude armar www/: ${err.message}\n`); process.exit(1); }
}
module.exports = { forAndroid, forWeb };
