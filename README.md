# Letras para Amazon Music

**Español** · [English](README.en.md)

Extensión de Chrome que muestra la letra de la canción que suena en el reproductor
web de Amazon Music, **sincronizada en tiempo real** y con un estilo de pantalla
completa parecido al de Apple Music, incluida la animación **palabra por palabra**.

> **Proyecto independiente y no oficial.** No está hecho, respaldado ni afiliado a
> Amazon. "Amazon Music" se menciona solo para indicar en qué sitio funciona.

![Letra palabra por palabra](capturas/captura-palabra-por-palabra.png)
![Pantalla completa](capturas/captura-pantalla-completa.png)

## Instalación (modo desarrollador)

La extensión aún no está en la Chrome Web Store, así que se instala a mano:

1. Descarga `letras-amazon-music.zip` desde la página de
   [Releases](../../releases/latest) y descomprímelo en una carpeta.
   (También puedes clonar este repositorio y usar la carpeta `extension/`.)
2. En Chrome abre `chrome://extensions` y activa **Modo de desarrollador**
   (arriba a la derecha).
3. Pulsa **Cargar descomprimida** y elige la carpeta descomprimida
   (la que contiene `manifest.json`).
4. Abre <https://music.amazon.com>, reproduce una canción y pulsa el botón
   **🎤 Letras**.

Funciona también en Edge y Brave. Dominios compatibles: music.amazon.com, .es,
.com.mx, .com.br, .co.uk, .de, .fr, .it y .ca.

## Uso

- **🎤 Letras** o el icono de la extensión: mostrar u ocultar el panel.
- **⤢**: pantalla completa (Esc para salir). **A− / A+**: tamaño de letra.
- **Clic en una línea**: salta a ese momento de la canción.
- **Sincronía automática**: compara todas las versiones de la letra que hay en
  LRCLIB con la misma duración, descarta las que van corridas y usa para cada línea
  el tiempo en que coincide la mayoría.
- **−0,25 s / +0,25 s** (o Alt+← / Alt+→): corrige si la letra va adelantada o
  atrasada (útil con auriculares Bluetooth). Se guarda por canción.
- **Otra versión**: recorre las versiones disponibles; la elegida se recuerda para
  esa canción.
- **Por palabra**: la línea actual se ilumina palabra por palabra. Si LRCLIB tiene
  tiempos reales por palabra se usan; si no, se estiman según las sílabas.
- **Diagnóstico**: copia al portapapeles datos técnicos del reproductor (sin datos
  de tu cuenta) para reportar problemas de sincronía.

## Límites

- **Las letras vienen de [LRCLIB](https://lrclib.net)**, una base de datos libre y
  comunitaria. Si una canción no está en LRCLIB, o solo tiene letra sin tiempos, no
  se podrá mostrar sincronizada. La calidad de la sincronía depende de esas letras.
- **No toca el audio.** La extensión no graba, descarga ni analiza la música; solo
  lee el título, el artista y la posición del reproductor para saber qué línea mostrar.
- Si Amazon cambia su reproductor web, la extensión puede dejar de funcionar hasta
  que se actualice.

## Privacidad

Solo se envían a LRCLIB el título, el artista, el álbum y la duración de la canción
para buscar la letra. Las preferencias (tamaño, desfase, versión elegida) se guardan
en tu navegador con `chrome.storage`. No hay analíticas ni servidores propios.

## Cómo funciona

- `page-bridge.js` lee la canción de `navigator.mediaSession` y la posición del
  reproductor de la página (10 veces por segundo y al instante en cada pausa, salto
  o cambio de canción).
- `background.js` busca en LRCLIB (`/api/get` y, si no hay resultado, `/api/search`).
- `lrc.js` interpreta las letras LRC y elige y combina las mejores versiones.
- `content.js` dibuja el panel, con un reloj propio que se corrige suavemente para
  que la letra no dé tirones.

## Licencia

[MIT](LICENSE)
