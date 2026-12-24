const test = require('node:test');
const assert = require('node:assert/strict');
const Library = require('../js/library.js');

const entries = [
  { file: 'biblioteca/1.pdf', name: 'Anatomy and Physiology', keys: ['anatomia', 'fisiologia'] },
  { file: 'biblioteca/2.pdf', name: 'Derecho penal, parte general', keys: ['parte general del derecho penal'] },
  { file: 'biblioteca/3.pdf', name: 'Clase 1', keys: ['electricidad y magnetismo'] },
];

test('a subject gets the PDFs whose key appears in its name, ignoring accents, case and the «NN ·» prefix', () => {
  assert.deepEqual(Library.forSubject(entries, '02 · Anatomía').map(e => e.file), ['biblioteca/1.pdf']);
  assert.deepEqual(Library.forSubject(entries, 'Parte General del Derecho Penal').map(e => e.file), ['biblioteca/2.pdf']);
  assert.deepEqual(Library.forSubject(entries, 'ELECTRICIDAD Y MAGNETISMO').map(e => e.file), ['biblioteca/3.pdf']);
});

test('a subject with no matching key gets nothing, and «Fisiopatología» is not «Fisiología»', () => {
  assert.deepEqual(Library.forSubject(entries, '09 · Fisiopatología'), []);
  assert.deepEqual(Library.forSubject([], 'Anatomía'), []);
});

test('only PDF files inside biblioteca/ are opened, so a tampered list cannot point elsewhere', () => {
  assert.equal(Library.isSafeFile('biblioteca/12.pdf'), true);
  assert.equal(Library.isSafeFile('biblioteca/../index.html'), false);
  assert.equal(Library.isSafeFile('https://example.com/x.pdf'), false);
});
