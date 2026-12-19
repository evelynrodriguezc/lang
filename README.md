# Lang

App personal para preparar el **TOEFL iBT** (formato vigente desde el 21 de enero de 2026) desde el iPhone o el iPad. Funciona sin conexión, no necesita cuenta ni servidor, y tu progreso se guarda en el dispositivo.

La interfaz está **en inglés**, como inmersión. Las traducciones y las notas de falsos amigos están en español.

Estado actual: **fase 1** (vocabulario académico con repetición espaciada), más **Build a Sentence** (Writing), **Take an Interview** y **Listen and Repeat** (Speaking).

---

## 1. Publicarla gratis en GitHub Pages

Solo se hace una vez. Necesitas una cuenta gratuita de GitHub.

1. En GitHub, crea un repositorio nuevo llamado `lang`. Puede ser público o privado; en cuentas gratuitas, Pages solo funciona con repositorios **públicos**. El contenido de la app no tiene datos personales: tu progreso nunca sale del teléfono.
2. En la Terminal, dentro de esta carpeta:
   ```sh
   git add -A
   git commit -m "Lang: fase 1"
   git remote add origin https://github.com/TU-USUARIO/lang.git
   git push -u origin main
   ```
3. En GitHub, abre el repositorio y ve a **Settings → Pages**. En **Build and deployment** elige:
   - Source: **Deploy from a branch**
   - Branch: **main**, carpeta **/ (root)**

   Luego toca **Save**.
4. Espera uno o dos minutos. La app quedará en `https://TU-USUARIO.github.io/lang/`.

## 2. Instalarla en el iPhone

1. Abre la dirección de la app en **Safari**. Tiene que ser Safari; en otros navegadores de iOS no aparece la opción.
2. Toca el botón **Compartir** (el cuadrado con la flecha hacia arriba).
3. Elige **Agregar a pantalla de inicio**, deja el nombre "Lang" y toca **Agregar**.
4. Abre Lang **desde el icono**, una vez con conexión, para que descargue todo el contenido.
5. Para comprobar que funciona sin conexión, activa el **modo avión**, cierra Lang y vuelve a abrirla. Debe cargar normal.

En el iPad los pasos son los mismos.

## 3. Respaldo de tu progreso

Tu progreso vive solo en este dispositivo, en el almacenamiento de la app.

- **Exportar:** ve a **Settings → Export backup**. Se abre la hoja de compartir; elige **Guardar en Archivos** (iCloud Drive es buena opción). El archivo se llama `lang-backup-AAAA-MM-DD.json`.
- **Importar:** ve a **Settings → Import backup** y elige el archivo. Esto **reemplaza** todo el progreso actual del dispositivo.
- Si pasan 7 días sin respaldo, la pantalla **Today** te lo recuerda.

> iOS puede borrar los datos de sitios web que no visitas en semanas. Las apps agregadas a la pantalla de inicio no tienen ese límite, pero conviene respaldar de todos modos: si borras la app o cambias de teléfono, el respaldo es lo único que conserva tu progreso.

## 4. Actualizar la app

Cuando cambies cualquier archivo:

1. Sube el número de versión en **dos lugares**: `VERSION` en `sw.js` y `APP_VERSION` en `src/app.js`. Deben coincidir; las pruebas lo verifican.
2. Si agregaste archivos, inclúyelos en la lista `PRECACHE` de `sw.js`. Las pruebas fallan si falta alguno.
3. Ejecuta `npm test`, haz commit y `git push`.
4. En el iPhone, abre Lang con conexión. Aparecerá **"A new version of Lang is available"**; toca **Update**.

## 5. Cómo funciona el repaso

- **Pantalla Today:** arma un bloque que cabe en el tiempo elegido (5, 7, 10 o 15 min). Primero van los repasos pendientes y después las tarjetas nuevas (15 por día, ajustable en Settings).
- **Varios bloques al día:** si tienes más tiempo, **Keep going · another block** suma 10 tarjetas nuevas extra solo por hoy. Así puedes repartir una sesión larga en bloques cortos.
- **Colores:** en **Settings → Appearance** eliges la paleta Classic, Earth o Neon. Claro u oscuro sigue el ajuste del iPhone.
- **Tres tipos de tarjeta por palabra**, introducidos en este orden:
  1. **Significado:** ves la palabra en una oración y luego la respuesta.
  2. **Complete the Words:** escribes la segunda mitad de la palabra dentro de una oración, igual que en Reading. Si fallas por una letra, puedes marcarlo como error de dedo.
  3. **Familia de palabras:** las otras formas (n., adj., adv.).
- **Sistema Leitner de 5 cajas:** Good sube una caja, Easy sube dos y Again vuelve a la caja 1. Los repasos son a 1, 2, 4, 8 y 16 días.
  - Las tarjetas que fallas se vuelven a practicar al final de la sesión.
  - Solo sale una tarjeta por palabra al día.
- **Con fecha de examen:** ningún repaso queda programado después del examen, y la última semana no entran tarjetas nuevas.
- **Atajos en iPad con teclado:** Espacio muestra la respuesta; 1, 2 y 3 eligen Again, Good o Easy.

### Build a Sentence

- Ves lo que dice una persona y armas la respuesta tocando las fichas en orden. Toca una ficha ya puesta para quitarla.
- **Siempre sobra una ficha:** es la trampa típica de hispanohablantes (does en una pregunta indirecta, will después de if, said me…).
- Al revisar ves la oración correcta, qué fichas quedaron mal, el nombre del patrón y una explicación en español.
- 72 oraciones en 12 patrones: preguntas indirectas, present perfect vs. pasado, present perfect continuo, past perfect, pasiva, condicionales, modales en pasado (should have…), estilo indirecto, futuro, gerundio o infinitivo, relativos y concordancia.
- Usan el mismo sistema Leitner. Entran **6 nuevas por día** (ajustable en Settings) y se mezclan los patrones desde el primer día.
- En cada sesión ocupan hasta el **40 % del tiempo**; el resto es vocabulario. Si no hay vocabulario pendiente, pueden ocupar toda la sesión.
- Teclado: 1–9 eligen una ficha, Retroceso quita la última, Enter revisa.

### Take an Interview

- En **Today → Speaking**, una entrevista al día: 4 preguntas sobre un tema, de lo personal a lo abstracto. Rotan 12 temas.
- Igual que en el examen: escuchas la pregunta (voz del iPhone), suena un pitido y tienes **45 segundos**, sin preparación. ETS no publica el tiempo en el blueprint; 45 s es lo que reportan las guías. Si TestReady muestra otro, cámbialo en `responseSeconds` de `exam.json`.
- **Ayuda que se va retirando:** en las primeras 3 entrevistas ves frases para empezar y dos ideas; de la 4 a la 7, solo el esquema Respuesta → Razón → Ejemplo (las ideas, si las pides); desde la 8, nada salvo que pidas una pista.
- **Al terminar** escuchas cada respuesta y ves cuánto tardaste en empezar, cuánto hablaste y tu pausa más larga (se mide con el volumen del micrófono, sin conexión). Si hay conexión, también la transcripción, las palabras por minuto y las muletillas (um, like…).
- Luego marcas la checklist y te pones una nota de 0 a 5 según la rúbrica.
- **Privacidad:** las grabaciones se borran al salir de la pantalla. Solo se guardan tus notas y las mediciones.
- Para practicar como en el examen, desactiva **Show the question text** en la pantalla inicial: así solo escuchas la pregunta.
- Si no das permiso al micrófono, puedes practicar igual en voz alta con el temporizador.

### Listen and Repeat

- En **Today → Speaking**. 7 frases de un escenario (zoológico, biblioteca, laboratorio…), de más corta a más larga, como en el examen. Rotan 12 escenarios.
- Escuchas cada frase **una sola vez**, suena un pitido y la repites. La grabación se detiene sola cuando dejas de hablar (o a los 8, 10 o 12 segundos, según el largo).
- Al final ves cada frase. Con conexión, Lang compara lo que dijiste palabra por palabra y marca en rojo las que faltaron. Sin conexión, escuchas tu grabación y eliges cuánto repetiste.
- **Practice in parts:** para las frases difíciles, escuchas la frase creciendo por bloques ("At the end of your shift" → "… please return your radio" → …) y la repites en voz alta en cada paso. Es la técnica para retener frases largas: memorizar bloques, no palabras sueltas.
- El audio es real y está pregenerado con voces de EE. UU., Reino Unido y Australia. Funciona sin conexión.

## 6. El formato del examen (resumen)

Fuente: *ETS, TOEFL iBT Test: 2026 Update — Test Blueprint and Specifications* y la tabla oficial de la escala 1–6.

| Sección | Tareas | Ítems | Tiempo |
|---|---|---|---|
| Reading (adaptativa) | Complete the Words · Read in Daily Life · Read an Academic Passage | 50 | ~27–30 min |
| Listening (adaptativa, audio una vez) | Listen and Choose a Response · Conversation · Announcement · Academic Talk | 47 | ~25–29 min |
| Writing | Build a Sentence ×10 · Write an Email · Write for an Academic Discussion | 12 | 23 min |
| Speaking | Listen and Repeat ×7 · Take an Interview ×4 | 11 | ~8 min |

- **Escala:** de 1 a 6, en medias bandas. El total es el promedio de las cuatro secciones.
- **Puntaje comparable:** hasta enero de 2028 el reporte incluye también un total en la escala 0–120.
- **Metas:** puedes fijar una banda objetivo por sección en **Settings → Goals**.

## 7. Recursos oficiales gratuitos de ETS (úsalos aparte)

Practica con material real además de Lang:

- **TOEFL TestReady** — <https://www.ets.org/toefl-testready>. Incluye un examen de práctica completo gratis con puntuación automática.
  - Puedes hacerlo más de una vez para comparar con la estimación de Lang.
  - Antes de empezar, confirma que el test sea del **formato 2026**: debe tener Listen and Repeat, Take an Interview y Build a Sentence.
- **Contenido y estructura del examen** — <https://www.ets.org/toefl/test-takers/ibt/about/content.html>.
- **Escala 1–6 y tabla de equivalencias** — <https://www.ets.org/toefl/institutions/ibt/score-scale-update.html>.
- **Blueprint 2026 (PDF)** — <https://www.ets.org/pdfs/toefl/toefl-ibt-test-specifications-2026.pdf>.

> Cuidado con el material del formato anterior: dos lecturas de ~700 palabras, Speaking con 4 tareas "independent/integrated", o puntaje solo 0–120. No sirve para las tareas nuevas.

## 8. Contenido

Todo el contenido de práctica es **original** y vive en archivos JSON, separado del código:

```
exams/toefl-ibt-2026/
  exam.json                 secciones, tareas, escala, mazos de vocabulario
  vocab/academic-core.json  150 palabras académicas, 23 falsos amigos
  writing/build-sentence.json  72 oraciones para Build a Sentence
  speaking/interview.json      12 entrevistas de 4 preguntas
  speaking/listen-repeat.json  12 escenarios de 7 frases
  speaking/audio/              audio generado (no editar a mano)
```

Cada palabra se ve así:

```json
{
  "id": "substantial",
  "word": "substantial",
  "pos": "adj.",
  "es": "considerable; sustancial",
  "def": "large in amount, value, or importance",
  "example": "The researchers observed a substantial increase in pollination after the hedgerows were restored.",
  "family": [{ "word": "substantially", "pos": "adv." }],
  "note": "Cognado: sustancial — en inglés se escribe con b.",
  "tags": ["awl", "ciencia"]
}
```

Reglas, que `npm run validate` revisa:

- `word` aparece **exactamente una vez** en `example`, en la misma forma. Ahí se arma la tarjeta Complete the Words.
- `def` no contiene la palabra.
- `pos` es uno de `n.`, `v.`, `adj.`, `adv.`.

Cada oración de Build a Sentence se ve así:

```json
{
  "id": "iq-02",
  "pattern": "indirect-question",
  "context": "The seminar was moved again.",
  "response": "Could you tell me [what time] [it] [starts] [now]?",
  "distractor": "does",
  "note": "Sin do/does en la pregunta indirecta: what time it starts…"
}
```

Cada `[ficha]` se ordena; el resto ya viene escrito. `response` empieza con texto dado (si no, la mayúscula delataría la primera ficha), tiene de 3 a 8 fichas, y `distractor` no repite ninguna. Si otro orden también es correcto, agrégalo en `accept` como lista de fichas. Evita fichas que puedan moverse libremente (adverbios como already o never sueltos): júntalas con el verbo, por ejemplo `[had already]`.

Para agregar un mazo nuevo, crea el archivo en `vocab/` y añádelo en `vocabDecks` de `exam.json` y en `PRECACHE` de `sw.js`.

No copies preguntas ni textos de ETS ni de libros de preparación.

### Otros exámenes o idiomas

Cada examen es una carpeta `exams/<id>/` con su `exam.json`. El código del núcleo (`src/core/`) no sabe nada del TOEFL. Para agregar, por ejemplo, el IELTS, crea `exams/ielts/` con su propio contenido.

## 9. Listening: voz del sistema o audio pregenerado

Para la fase 5 hay dos opciones:

| | Voz del sistema (Web Speech API) | Audio pregenerado (archivos .m4a) |
|---|---|---|
| Cómo funciona | El teléfono lee el texto en el momento | Se generan los audios una vez en la Mac y se guardan con la app |
| Calidad | Depende del dispositivo; suele sonar plana, con poca entonación y sin reducciones naturales | Siempre igual; voces neurales con buena prosodia |
| Acento y velocidad | Poco control; cambia según las voces instaladas en iOS | Tú eliges voz, acento (EE. UU., Reino Unido, Australia, como en el examen) y velocidad |
| Conversaciones | Difícil alternar dos voces con fiabilidad | Dos voces distintas, fácil |
| Sin conexión | Depende de que iOS tenga la voz descargada | Funciona siempre (los archivos se guardan en caché) |
| Costo | Ninguno | Ninguno: se genera gratis en tu Mac con `say` o con Piper (TTS libre) |
| Tamaño | 0 MB | Unos pocos MB |

**Decisión: audio pregenerado.** En Listening y en Listen and Repeat la entonación es justo lo que imitas y lo que tienes que entender. Una voz plana o que cambia según el dispositivo te entrena con una señal distinta a la del examen. La voz del sistema queda solo como respaldo, para pronunciar una palabra suelta en las tarjetas.

## 10. Desarrollo

Requisitos: Python 3, para servir los archivos, y Node 20 o superior, solo para las pruebas.

```sh
npm run serve      # http://localhost:8080
npm test           # pruebas: repaso, fechas, sesión, respaldo, contenido, precache
npm run validate   # revisa los JSON de contenido
npm run icons      # regenera los iconos
npm run audio      # genera el audio de Listen and Repeat (solo en Mac)
```

**Audio:** si cambias una frase en `listen-repeat.json`, ejecuta `npm run audio`. Solo se regeneran los archivos que cambiaron, con las voces de macOS (`say`) y `afconvert`, ambos incluidos en el sistema. `npm run validate` avisa si algún audio no coincide con su texto. El service worker guarda todos los audios para usarlos sin conexión, a partir de la lista `speaking/audio/index.json`.

- No hay paso de compilación ni dependencias: HTML, CSS y JavaScript (módulos ES) tal cual.
- `src/core/` contiene la lógica, sin DOM, y se prueba con `node:test`.
- `src/ui/` contiene las pantallas.

### IA opcional (más adelante)

Si se agrega retroalimentación con IA, por ejemplo para Writing, irá detrás de un ajuste que está **apagado por defecto**. Sin conexión, la app seguirá usando la rúbrica de autoevaluación.

## 11. Fases

1. ✅ Vocabulario con repetición espaciada, sin conexión, instalable.
2. Reading: Complete the Words, Read in Daily Life, Read an Academic Passage, con temporizador y explicación de cada respuesta.
3. Speaking: ✅ Take an Interview (grabación, medición de pausas, andamio que se retira, rúbrica) y ✅ Listen and Repeat (audio pregenerado, comparación palabra por palabra, práctica por bloques).
4. Writing: ✅ Build a Sentence (tiempos verbales). Pendiente: Email y Academic Discussion, con temporizador, contador de palabras y rúbrica.
5. Listening con audio pregenerado.
6. Progreso por sección (como rango de banda) y un plan de "Today" completo, según tus resultados y la fecha del examen.
