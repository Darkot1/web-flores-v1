# Jardín vivo · web-flores-v1

Una web-regalo para ella. La relación es un jardín que se cultiva:
cada día juntos, cada recuerdo y cada carta lo hacen crecer.

1. **Inicio** (amanecer): una semilla cae, brota y se abre una margarita morada.
2. **Recuerdos** (pleno día): el calendario y el jardín vivo que nace de ellos.
3. **Cartas** (atardecer y noche): la pérgola de cartas y el cierre con la margarita ya florecida.

Modo claro u oscuro con el botón Noche/Día (se recuerda en cada dispositivo). El jardín no depende del
tema: sigue la hora real (de día de 6:00 a 18:00, configurable en `config.gardenClock`); de noche hay luna, luciérnagas y los faroles de cada mesiversario encendidos.

**Zoom del jardín:** botones + / − / ver todo, pellizco en el móvil, Ctrl/⌘ + rueda o pellizco
del trackpad en el ordenador, doble toque o doble clic, y teclas + − 0 con el jardín enfocado.
Con zoom, se arrastra para recorrerlo.

## Comandos

```bash
npm install
npm run dev       # desarrollo
npm test          # reglas del jardín, layout, fechas y migración (node --test)
npm run build     # producción en dist/
```

## Personalizar

Todo lo editable está en `src/config.js`:

| Qué | Dónde |
| --- | --- |
| Nombre de la portada | **Ajustes del jardín → "Su nombre"** (se guarda en Supabase, no en el código) |
| Fecha de inicio | `config.relationshipStart` (`"YYYY-MM-DD"` o `null`). También se puede elegir desde la app en **Ajustes del jardín**, y eso tiene prioridad. Con `null` la web muestra "aún no empieza". |
| Nombres de él y ella | `config.authors` (por defecto "Él"/"Ella"). Se cambian desde la app en **Ajustes del jardín**. |
| Frases | `config.intro`, `config.memories`, `config.letters`, `config.closing`, `config.signature` |
| Clima | `config.climate`: `"tropical"` (Colombia: verano y lluvias), `"north"` o `"south"` |
| Maduración | `config.growth` (días para brote → capullo → flor abierta → flor plena) |
| Música | `config.music.src`: `null` usa la nana del jardín; para vuestra canción copia el archivo a `public/musica/` y pon `"/musica/nombre.mp3"` |

**Cartas iniciales:** viven en Supabase (tabla `letters` con `initial = true`), así que solo se ven
con la llave. La carta de las margaritas moradas ya está ahí; su fecha sigue a la fecha de inicio y no
se puede borrar desde la web. `src/data/letters.js` queda vacío a propósito: lo que se escribe ahí lo
puede leer cualquiera que inspeccione la web.

**Hitos** (salen solos de la fecha de inicio):
- **El árbol del primer día:** dos troncos que se entrelazan hasta formar una sola copa de cerezo (sakura) morado. Preside la cabecera del camino y crece con los años: primero dos brotes enroscados, luego un árbol joven y al final un árbol pleno con un columpio.
- **Cada mes:** un farolillo colgado en la guirnalda del cielo, con una guirnalda de 12 luces por año. De noche se encienden.
- **Cada 3 meses:** un gran arco de flores sobre el camino, con los colores de la temporada. En el aniversario es dorado.
- **El estanque:** un pez por cada carta, del color de su flor, y un koi dorado por cada aniversario.
- **Días especiales:** al crear o editar un recuerdo, activa **"Es un día especial"**. Su margarita crece dentro de un corazón de flores doradas y moradas que brilla de noche, y el día se marca en dorado en el calendario.

Los recuerdos y las flores silvestres se reparten por todo el prado, desde el camino hasta los bordes.

**Sesión de fotos** (sección **Fotos**): "Subir fotos" deja elegir varias a la vez. Cada foto se
convierte en un recuerdo con su flor en el jardín; la fecha se toma de la cámara (EXIF) y se puede
cambiar. Las fotos se reducen en el navegador antes de subirse: WebP (JPEG si el navegador no sabe
generar WebP), 2048 px la grande y 900 px la miniatura. El muro elige sola la versión según la pantalla.
También se puede añadir, cambiar o quitar la foto de cualquier recuerdo al editarlo.

**Corazones:** cada uno puede darle "me encanta" a una foto (el corazón de la polaroid, el botón
"Me encanta" del visor o doble toque sobre la foto). La primera vez se pregunta "¿Quién eres?" y se
recuerda en ese dispositivo (se cambia en Ajustes → "En este dispositivo soy"). Se ve quién lo dio
("A los dos les encanta") y, si el otro da un corazón, aparece un aviso. Se guardan en la columna
`likes` y se cambian con la función atómica `set_like`.

**Portada viva:** la foto con más corazones (si empatan, la más reciente) aparece en la portada junto
a la margarita; al tocarla se abre en grande. Si un día como hoy, en otro año, se guardó un recuerdo
o una carta, aparece la tarjeta "Hace un año, hoy" (la lógica está en `src/lib/moments.js`).

**Movimiento:** las animaciones con resorte usan [Motion](https://motion.dev) (`motion`). El visor
nace desde la foto que se tocó y vuelve a ella al cerrar; en el móvil la foto sigue al dedo y un
gesto rápido basta para pasar a la siguiente. Con "reducir movimiento" todo se funde sin desplazarse.

**Sembrar en un sitio del jardín:** toca la tierra y elige "Sembrar un recuerdo aquí". El recuerdo crece justo en ese punto, que queda guardado. Lo que se siembra desde el calendario se coloca solo a lo largo del camino según su fecha.

## Guardado: modo local y modo compartido

| | Modo local (por defecto) | Modo compartido (Supabase) |
| --- | --- | --- |
| Dónde vive | `localStorage` de cada navegador | Base de datos en Supabase |
| Quién lo ve | Solo ese dispositivo | Los dos, cada uno en su dispositivo |
| Requisitos | Ninguno | `config.supabase` (ya apunta al proyecto "jardin") o `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` |
| Fotos | IndexedDB de ese navegador | Bucket privado `fotos` (URLs firmadas 7 días) |
| Copia de seguridad | Ajustes → Descargar / Restaurar copia | En la nube |

El proyecto Supabase **jardin** ya está montado (tablas, funciones, bucket `fotos` y la función
Edge `fotos`) y la web apunta a él desde `src/config.js`. Para entrar:

- **La llave del jardín** (el código) es como una contraseña compartida entre los dos. Abrid la web
  una vez con `https://tu-web/#c=LA-LLAVE` (o tocad "Tengo la llave" y escribidla). Se recuerda en
  cada dispositivo y se borra de la barra de direcciones.
- **Sin la llave** la web solo muestra una margarita y "Está creciendo · Solo dos personas tienen la
  llave": no se ve el nombre, ni el calendario, ni las fotos, ni las cartas.
- **Cambiar la llave:** Ajustes del jardín → "La llave del jardín". El otro dispositivo verá el jardín
  cerrado ("Esa llave ya no abre este jardín") hasta escribir la nueva. "Cerrar el jardín en este
  dispositivo" olvida la llave y la copia local.
- La primera vez que un dispositivo entra al jardín compartido, si la nube está vacía, sube solo lo
  que tenía guardado en local (recuerdos, cartas, ajustes y fotos).

Para montarlo en otro proyecto: ejecuta `supabase/schema.sql`, despliega
`supabase/functions/fotos` (`supabase functions deploy fotos`), crea el jardín con un código largo
(la última línea del SQL) y cambia `config.supabase` o las variables de `.env`.

**Fotos privadas:** el bucket `fotos` es privado y la anon key no puede leerlo ni escribir en él. La
función Edge `fotos` comprueba el código del jardín y firma subidas y lecturas solo dentro de la
carpeta de ese jardín. Al borrar un recuerdo, su foto se borra a los 15 s (da tiempo a "Deshacer").

Las tablas tienen RLS sin políticas: la anon key, que es pública, no puede leer nada por sí sola.
Todo pasa por funciones que exigen el código. Sin conexión se guarda en local y se sincroniza al volver.
Lo que plantó el otro aparece al volver a la pestaña o cada 30 s.

## Cartas selladas, días especiales y avisos

- **Cartas selladas:** al escribir se elige cuándo se podrá abrir. Hasta ese día el servidor no
  envía su texto (`open_at` + `list_letters(p_code, p_today)`), en la pérgola llevan candado y su
  flor se queda en botón.
- **Días especiales:** cada mes, cada aniversario y los días redondos (100, 200, 300, 500, 1000 y
  cada 500) crecen solos en el jardín. Ese día, al entrar, aparece una celebración.
- **Avisos (notificaciones push):** la web es instalable (PWA: `public/manifest.webmanifest` y
  `public/sw.js`, sin caché). Se activan en Ajustes → "Avisos en este dispositivo". Avisan al otro
  cuando se escribe una carta, se planta un recuerdo (varias fotos seguidas = un aviso) o se da ❤️,
  y a las 9 de la mañana de un día especial o cuando se abre una carta sellada.
  - Android: Chrome, en el navegador o instalada. iPhone (iOS 16.4+): solo instalada desde Safari
    (Compartir → Agregar a pantalla de inicio).
  - La función Edge `avisos` comprueba el código del jardín, genera sus claves VAPID la primera vez
    (tabla `push_config`) y guarda los dispositivos en `push_subscriptions`. Un `pg_cron` la llama
    cada hora con un secreto para los avisos diarios (ver el final de `schema.sql`).
  - Desplegarla sin verificación JWT: `supabase functions deploy avisos --no-verify-jwt`.

## Estructura

```
src/
  main.js                 arranque y orquestación
  config.js               nombre, fecha, autores, textos, clima
  data/letters.js         cartas iniciales
  lib/                    storage (+ local, supabase), store, photos, migrate, dates, seed, motion, audio
  garden/growth.js        reglas puras: etapas, hitos, estaciones, matas
  garden/layout.js        posiciones deterministas (camino en perspectiva)
  garden/symbols.js       sprite SVG (<symbol>/<use>)
  garden/renderer.js      dibujo e interacción del jardín
  components/             daisy, intro, counters, calendar, memory-sheet, timeline,
                          photo-session, letters, letter-composer, settings, modal, toast
  styles/                 tokens, base, hero, calendar, garden, photos, letters, dialogs
supabase/schema.sql
supabase/functions/fotos/ función Edge que protege las fotos
supabase/functions/avisos/ función Edge de las notificaciones push
tests/
```
