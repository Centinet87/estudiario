# Estudiario

App para estudiar por cuenta propia: tarjetas con repetición espaciada, exámenes con pauta, juegos y cronómetro. Funciona en el navegador, en Android (Capacitor) y en Windows (Tauri).

Web: https://estudio-autodidacta.web.app

## Qué hace

- **Repasar**: tarjetas con repetición espaciada (SM-2 simplificado). Escribes tu respuesta antes de ver la correcta y la calificas. Si una tarjeta está mal escrita, la corriges ahí mismo sin perder su historial.
- **Exámenes**: los rindes con tiempo, se corrigen solos y lo que fallas vuelve a Repasar. «Ver resuelto» muestra cada pregunta con su desglose paso a paso: qué te piden, la fórmula, por qué se usa y cómo se llega a la respuesta.
- **Juegos**: parejas, contrarreloj, contrarreloj infinito, verdadero o falso y ahorcado, con tus propias tarjetas.
- **Cronómetro**: pomodoro y sesiones guiadas que suman minutos a tu semana.
- **Semana**: calendario de estudio, registro de sueño y ánimo, y los apuntes que escribiste en las sesiones.
- Sincroniza entre dispositivos con una cuenta de Google (Firebase).

Trae de ejemplo 15 materias de medicina y un ramo de física (Electricidad y magnetismo).

## Correr

La app es HTML, CSS y JavaScript sin framework. Basta servir la carpeta:

```
python -m http.server 8000
```

Para el inicio de sesión con Google y la sincronización, copia `js/firebase-config.example.js` a `js/firebase-config.js` con la configuración de tu proyecto de Firebase. Sin ese archivo la app funciona igual, solo sin nube.

Tests:

```
node --test
```

Compilar:

```
npm install
node tools/build-www.js              # web, en www/
node tools/build-www.js --android    # luego: npx cap sync android y gradlew assembleDebug en android/
npx tauri build                      # instalador de Windows
```

## Descargar carreras

En Materias, «Descargar carreras» lista las carreras publicadas en la carpeta [`carreras/`](carreras/) de este repositorio, en la rama `main`: cada una trae su malla, tarjetas, exámenes y enlaces a PDF de acceso abierto. La app las lee desde GitHub mientras corre, así que no van dentro de la compilación. Se bajan una por una o todas juntas, y cuando una carrera sube de versión la app ofrece «Actualizar» sin perder el avance de las tarjetas. Los PDF se bajan desde cada materia, cuando los abres. Agregar una carrera es subir su carpeta a `carreras/` en `main`: la Action «Catálogo» rearma `carreras/catalogo.json`. El formato está en [`carreras/README.md`](carreras/README.md).

## Contenido

Los exámenes se escriben en Markdown con una sección `## Pauta`. Bajo cada respuesta, las líneas `   - Etiqueta: texto` son los pasos del desglose. Las fórmulas van entre `$…$` (KaTeX).
