# Carreras para descargar

Esta carpeta guarda las carreras que Estudiario puede descargar: la malla de cada carrera, sus tarjetas, sus exámenes y enlaces a PDF de acceso abierto. Agregar o corregir una carrera es subir archivos aquí. La app no se vuelve a compilar: lee esta carpeta desde GitHub mientras corre, y la compilación (`tools/build-www.js`) no la incluye.

## Cómo funciona

1. Cada carrera vive en su carpeta: `carreras/<id>/carrera.json`, y si trae PDF propios, en `carreras/<id>/pdfs/`.
2. Al subir cambios a `main`, la Action **Catálogo** revisa todas las carreras, corre las pruebas y rearma `carreras/catalogo.json`. Si una carrera tiene un error, la Action falla y dice cuál.
3. La app lee `carreras/catalogo.json` desde `https://raw.githubusercontent.com/Centinet87/estudiario/main/`, muestra las carreras con su versión y baja la que elijas. Los PDF se bajan recién cuando los abres.

La app solo ve lo que está en `main`, y el repositorio tiene que ser **público** para que pueda leerlo sin contraseña.

## Agregar una carrera

1. Crea la carpeta `carreras/<id>/`. El id va en minúsculas con guiones, por ejemplo `civil-industrial-udec`.
2. Escribe ahí `carrera.json` con el formato de abajo.
3. Súbela a `main`. La Action agrega la carrera al catálogo.

Para corregir una carrera ya publicada, edítala y **sube su `version` en 1**. La app ofrece «Actualizar» a quien tenga una versión anterior, y conserva el avance de cada tarjeta.

Para probar antes de subir: `node tools/build-catalog.js` arma el catálogo y avisa los errores. `node --test` corre las pruebas.

## Formato de `carrera.json`

```json
{
  "formato": 1,
  "id": "civil-electronica-ucsc",
  "nombre": "Ingeniería Civil Electrónica",
  "institucion": "Universidad Católica de la Santísima Concepción (UCSC)",
  "area": "tecnologia",
  "version": 1,
  "actualizada": "2026-12-22",
  "malla": { "fuente": "https://…", "revisada": "2026-12-22", "nota": "…" },
  "modulos": [
    {
      "nombre": "Cálculo II",
      "semestre": 2,
      "tarjetas": [{ "front": "Pregunta", "back": "Respuesta" }],
      "examenes": [
        {
          "number": 1, "title": "Cálculo II", "minutes": 20, "passMark": { "need": 4, "total": 5 },
          "questions": [
            {
              "n": 1, "text": "Enunciado",
              "options": [{ "key": "a", "text": "…" }, { "key": "b", "text": "…" }],
              "answer": "b", "explanation": "Por qué",
              "steps": [{ "label": "Resultado", "text": "alternativa b)." }]
            }
          ]
        }
      ],
      "pdfs": [
        { "titulo": "Cálculo volumen 2 (OpenStax)", "url": "https://openstax.org/…", "fuente": "OpenStax (Rice University)", "licencia": "CC BY-NC-SA 4.0" }
      ]
    }
  ]
}
```

| Campo | Qué es |
| --- | --- |
| `formato` | Siempre `1` por ahora. |
| `id` | Igual al nombre de la carpeta. Si la carrera ya viene en la app como malla lista, usa el mismo id (`civil-electronica-ucsc`, `civil-informatica-unab`, `medicina-unab`, `derecho-chile`) para que la descarga complete esa carrera en vez de duplicarla. |
| `area` | Una de: `agro`, `medicina`, `educacion`, `derecho`, `tecnologia`, `ciencias`, `humanidades`, `sociales`, `negocios`, `artes`, `general`. Define los colores y cómo se estudia la carrera en la app. |
| `version` | Entero. Súbelo en 1 en cada cambio. |
| `modulos` | Un módulo por ramo. `nombre` es el nombre del ramo tal como sale en la malla, y no se repite. `semestre` va de 1 en adelante. |
| `tarjetas` | Pares `front` / `back`. Las fórmulas van entre `$…$` (KaTeX). |
| `examenes` | Mismo formato que usa la app al leer un examen en Markdown: preguntas con `options`, `answer` y `explanation`, y opcionalmente `steps` para el desglose paso a paso. |
| `pdfs` | Cada PDF lleva `titulo`, `fuente`, `licencia` y **uno** de estos dos: `archivo` (`pdfs/nombre.pdf`, dentro de la carpeta de la carrera; la app lo baja y lo guarda) o `url` (`https://…`, la app lo abre en el navegador). |

Solo se publican PDF de acceso abierto o de dominio público, con su fuente y licencia. Los libros de OpenStax en español (Cálculo, Física universitaria) tienen licencia CC BY-NC-SA 4.0: se enlazan a su página oficial, que ofrece el PDF gratis.

## Formato de `carreras/catalogo.json`

Lo escribe la Action; no se edita a mano.

```json
{
  "formato": 1,
  "carreras": [
    {
      "id": "civil-electronica-ucsc", "nombre": "Ingeniería Civil Electrónica",
      "institucion": "Universidad Católica de la Santísima Concepción (UCSC)", "area": "tecnologia",
      "version": 1, "actualizada": "2026-12-22",
      "semestres": 11, "modulos": 56, "tarjetas": 535, "examenes": 56, "pdfs": 6,
      "datos": "carreras/civil-electronica-ucsc/carrera.json"
    }
  ]
}
```

## Carreras

- **Ingeniería Civil Electrónica (UCSC)**: malla oficial de admisión 2027, 11 semestres y 56 ramos.
- **Ingeniería Civil Informática (UNAB)**: plan diurno, 10 semestres y 48 ramos.
- **OSINT y Hacking Ético**: programa propio de Estudiario, 4 semestres y 16 módulos. El hacking se practica solo en laboratorios propios o con autorización expresa del titular del sistema.
