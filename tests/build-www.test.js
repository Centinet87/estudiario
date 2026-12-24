const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { forWeb } = require('../tools/build-www.js');

const INDEX = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('the web build drops the personal Canvas data script and keeps the rest', () => {
  const html = forWeb(INDEX);

  assert.ok(!html.includes('canvas-datos.js'));
  assert.ok(html.includes('<script src="js/canvas.js"></script>'));
  assert.ok(html.includes('<script src="js/semilla.js"></script>'));
  // The course material is not a tag: app.js loads it after the first paint.
  assert.ok(!html.includes('contenido.js'));
});

test('the web build fails loudly if index.html no longer loads the Canvas data', () => {
  assert.throws(() => forWeb('<script src="js/app.js"></script>'));
});
