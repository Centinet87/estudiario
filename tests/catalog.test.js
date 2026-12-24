const test = require('node:test');
const assert = require('node:assert/strict');
const { problems, entry, build } = require('../tools/build-catalog.js');

const career = () => ({
  formato: 1, id: 'demo', nombre: 'Demo', area: 'tecnologia', version: 1, actualizada: '2026-12-22',
  modulos: [{ nombre: 'Cálculo I', semestre: 1, tarjetas: [{ front: 'a', back: 'b' }], examenes: [], pdfs: [{ titulo: 'Libro', url: 'https://example.org/libro', fuente: 'X', licencia: 'CC BY 4.0' }] }],
});

test('a well-formed career has no problems and counts its parts', () => {
  assert.deepEqual(problems(career(), 'demo'), []);
  const e = entry(career());
  assert.deepEqual([e.semestres, e.modulos, e.tarjetas, e.examenes, e.pdfs, e.datos], [1, 1, 1, 0, 1, 'carreras/demo/carrera.json']);
});

test('problems catch a wrong folder, a repeated module, a bad answer and an unsafe PDF', () => {
  const bad = career();
  bad.modulos.push({ ...bad.modulos[0] });
  bad.modulos[0].examenes = [{ title: 'E', questions: [{ n: 1, text: '¿?', options: [{ key: 'a', text: 'x' }], answer: 'b' }] }];
  bad.modulos[0].pdfs = [{ titulo: 'P', url: 'javascript:alert(1)', fuente: 'X', licencia: 'Y' }, { titulo: 'Q', archivo: '../x.pdf', fuente: 'X', licencia: 'Y' }];
  const found = problems(bad, 'otra').join('\n');
  for (const word of ['carpeta', 'repetido', '"answer"', 'https://', 'pdfs/nombre.pdf']) assert.match(found, new RegExp(word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
});

test('the careers in this repository build without errors', () => {
  const { errors, catalog } = build();
  assert.deepEqual(errors, []);
  assert.ok(catalog.carreras.length > 0);
});
