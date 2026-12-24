const test = require('node:test');
const assert = require('node:assert/strict');
const { safeName, withPdf } = require('../tools/canvas-pdfs.js');

test('downloaded file names lose folders and Windows-reserved characters, and end in .pdf', () => {
  assert.equal(withPdf(safeName('Clase 1: a/b?.')), 'Clase 1 a b.pdf');
  assert.equal(safeName('..'), 'archivo');
  assert.ok(!safeName('..\\..\\x').includes('\\'));
  assert.equal(withPdf('Guía.PDF'), 'Guía.PDF');
});
