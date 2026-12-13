# Voces Piper locales

Estas voces permiten sintetizar audio sin conexión y sin depender de las voces instaladas en el sistema operativo. Se cargan bajo demanda desde `assets/piper/voices/` y se ejecutan en un Web Worker.

| Voz | Idioma | Tamaño | Licencia | Origen |
| --- | --- | --- | --- | --- |
| `es_ES-davefx-medium.onnx` | Español (España) | 63,2 MB | CC0 | https://huggingface.co/rhasspy/piper-voices/tree/main/es/es_ES/davefx/medium |
| `en_US-joe-medium.onnx` | Inglés (EE. UU.) | 63,2 MB | CC0 | https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/joe/medium |

Los archivos `*.MODEL_CARD` incluidos junto a cada modelo documentan el dataset, la licencia y la procedencia originales.

Los modelos se distribuyen sin modificaciones. La aplicación no reclama derechos sobre ellos; se usan como pesos de síntesis de voz Piper. Piper, el fonemizador y el runtime se distribuyen con sus propias licencias, documentadas en `vendor/piper/README.md`.

Para una APK o un entorno sin red, estos archivos deben empaquetarse junto con `vendor/piper/` y servirse desde el mismo origen que la aplicación.
