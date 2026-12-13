# SoulMate

<img src="app.png" width="160" alt="Icono del pájaro azul de SoulMate">

Cliente de música de escritorio creado por **GRIFFIX**, con interfaz azul y una mascota original. Desarrollado con Electron y el motor independiente slskd.

## Icono de SoulMate

El pájaro original está incluido en el proyecto: [icono PNG](app.png), [icono de Windows ICO](app.ico) y [mascota en alta resolución](ui/mascot-original.png).

## Estado

- **Windows:** versión de desarrollo funcional.
- **macOS Apple Silicon e Intel:** paquetes experimentales; falta validación en un Mac físico. El script de empaquetado está incluido.
- **Versión:** 1.0.0. No hay un instalador público firmado en este repositorio.

## Funciones

- Búsqueda simultánea en Soulseek, YouTube y SoundCloud.
- Prioridad del catálogo de YouTube Music, con respaldo de vídeos normales.
- Selección de canciones de listas y álbumes; cola automática con pausa, cancelación y limpieza.
- Preferencia de versiones Explicit identificadas; las coincidencias dudosas quedan para revisión.
- Consulta de códec y bitrate de origen. El bitrate declarado no certifica que un archivo nunca se haya recodificado.
- Etiquetas y portadas de la fuente; consulta de datos faltantes en MusicBrainz y Cover Art Archive sin sustituir etiquetas existentes.
- Minirreproductor, transferencias, salas y chats privados.
- Interfaz en español e inglés y extensión opcional para Chrome.

## Ejecutar en Windows

Requiere Node.js/npm compatibles con las dependencias del proyecto y Python 3 para preparar los motores.

1. Descarga FFmpeg y FFprobe para Windows desde [la página oficial de FFmpeg](https://ffmpeg.org/download.html). Conserva sus licencias.
2. Ejecuta `python scripts/setup_windows.py --ffmpeg-dir RUTA_A_LA_CARPETA_BIN` para preparar herramientas locales. Descarga slskd 0.26.2 y yt-dlp 2026.10.26 desde sus publicaciones oficiales y comprueba sus hashes.
3. Ejecuta `npm ci` y después `npm start`.
4. Configura tus propias preferencias dentro de SoulMate.

El repositorio contiene código y recursos de interfaz, sin ejecutables de terceros, cuentas, perfiles, archivos descargados ni música de About. No contiene cookies de navegador.

## Pruebas y compilación

- Pruebas de aplicación: `node --test test/*.test.cjs` (los casos de audio real requieren FFmpeg y FFprobe en `tools`).
- Pruebas del empaquetado Mac: `python -m unittest discover -s test -p 'test_*.py'`.
- Interfaz de demostración: `npm start -- --smoke --preview`. La música de About es opcional; esta copia pública no la incluye.
- Windows: `npm run package` genera `dist`. El instalador se define en `installer/SoulMate.iss`.
- Mac: `python installer/build-macos.py --arch both --output dist` genera ZIP separados arm64 y x64, con motores nativos y comprobaciones de integridad. Son paquetes sin Developer ID ni notarización de Apple; requieren preparación local y pruebas en macOS 13 o posterior.

El uso diario de los paquetes Mac no requiere Python ni Homebrew. El empaquetado descarga los componentes en un directorio temporal que se elimina al terminar.

## Extensión Chrome

En `chrome://extensions`, activa el modo de desarrollador y carga la carpeta `chrome-extension`. La app debe estar abierta. El receptor escucha exclusivamente en `127.0.0.1:17849` y valida el origen de la extensión. No está publicada en Chrome Web Store.

## Contribuir

Se agradecen informes de errores y propuestas mediante Issues. Para los fallos, indica sistema operativo, versión, pasos para reproducirlo y resultado esperado. No adjuntes credenciales, cookies, perfiles personales ni canciones.

Se necesitan especialmente pruebas en Mac Intel y Apple Silicon. Las pruebas automatizadas no envían mensajes reales de Soulseek ni descargan canciones comerciales.

## Licencias y servicios externos

Código bajo **AGPL-3.0-only**, según `LICENSE`. Las licencias y procedencia de componentes externos se documentan en `THIRD-PARTY.txt`, `engine/LICENSE`, `tools` y `ui/fonts`.

SoulMate es independiente y no está afiliado a Soulseek, YouTube, SoundCloud, MusicBrainz ni sus autores. Utiliza descargas y contenido para los que tengas autorización y respeta las condiciones de cada servicio. MusicBrainz limita las peticiones; la app las espacia y conserva datos si no hay una coincidencia segura.
