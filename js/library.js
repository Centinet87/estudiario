// PDFs bundled with the APK (open books and Canvas files), matched to subjects by keywords in the subject's name.
(function (root) {
  const SAFE_FILE = /^biblioteca\/\d+\.pdf$/;

  /** «02 · Anatomía» → «anatomia»: no accents, no case, no numbering prefix. */
  const normalize = text => String(text).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/^\s*\d+\s*·\s*/, '').trim();

  /** The bundled PDFs for a subject: those with a key contained in its name. */
  const forSubject = (entries, subjectName) => {
    const name = normalize(subjectName);
    return entries.filter(e => e.keys.some(k => name.includes(normalize(k))));
  };

  const isSafeFile = file => SAFE_FILE.test(String(file));

  const api = { normalize, forSubject, isSafeFile };
  root.Library = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
