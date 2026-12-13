# Material para presentar SoulMate

El vídeo y las capturas usan datos ficticios. El vídeo dura 30 segundos y no tiene audio. No muestran archivos descargados reales, cuentas personales ni el escritorio.

- [Vídeo MP4](docs/media/soulmate-demo.mp4)
- [Vista previa animada](docs/media/soulmate-demo.gif)
- [Búsqueda simultánea](docs/media/busqueda.png)
- [Lista automática](docs/media/lista-automatica.png)
- [Descargas y reproductor](docs/media/descargas-reproductor.png)

## Mensaje breve en español

Estoy desarrollando SoulMate: búsqueda en varias fuentes, listas automáticas y metadatos/portadas. Windows y Mac (experimental). Busco gente que la pruebe y me cuente qué mejoraría.
https://github.com/cesarcan077/SoulMate

## Presentación con más detalle

Hola, estoy desarrollando SoulMate, una aplicación de escritorio independiente para buscar y organizar música desde varias fuentes.

Incluye búsquedas simultáneas, listas automáticas, información del códec y bitrate de origen, metadatos y portadas, un minirreproductor e interfaz en español e inglés.

Hay instalador para Windows y versiones experimentales para Mac Intel y Apple Silicon. Me vendrían especialmente bien pruebas en Mac y comentarios sobre la interfaz o los errores que encontréis.

El código y las descargas están aquí:
https://github.com/cesarcan077/SoulMate

Soy el autor del proyecto. Gracias por probarlo; las sugerencias e informes de errores ayudan mucho.

## Short English version

I'm building SoulMate, an independent desktop music app with multi-source search, automatic queues, metadata and cover art. Available for Windows and experimentally for Mac Intel/Apple Silicon. I'd love feedback and bug reports.
https://github.com/cesarcan077/SoulMate

## Antes de compartir

Comprueba que la comunidad admita presentar proyectos propios y di que eres su autor. Acompaña el texto con el vídeo o una captura. No publiques mensajes repetidos ni pidas estrellas sin explicar para qué sirve la aplicación. No se ha enviado este material a ninguna comunidad automáticamente.

## Regenerar las capturas

Con las dependencias de desarrollo instaladas, ejecuta `npx electron scripts/capture-demo.cjs . demo-output`. El script utiliza un perfil aislado, bloquea HTTP/HTTPS, simula los resultados y genera 150 fotogramas y tres capturas. No arranca slskd. El archivo WAV temporal es silencio generado para comprobar el reproductor; no forma parte del vídeo ni del material público.
