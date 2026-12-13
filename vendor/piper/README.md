# Runtime local de Piper

Motor de síntesis de voz neuronal que se ejecuta íntegramente en el navegador.

| Componente | Versión / origen | Licencia | Archivos |
| --- | --- | --- | --- |
| ONNX Runtime Web | 1.18.0, Microsoft | MIT | `ort.wasm.min.js`, `ort-wasm-simd.wasm` |
| Piper / piper-phonemize | Rhasspy / wide-video | MIT | `piper_phonemize.js`, `.wasm`, `.data` |
| piper-wasm build | diffusion-studio | MIT | base del fonemizador |
| eSpeak NG y datos de voz | https://github.com/espeak-ng/espeak-ng | GPLv3 | incluido dentro de `piper_phonemize.data` |
| Worker de integración | este proyecto | GPLv3 | `piper-worker.js` |

- La licencia completa de ONNX Runtime está en `LICENSE-onnxruntime.txt`.
- Piper es MIT: https://github.com/rhasspy/piper
- La compilación WASM del fonemizador es MIT: https://github.com/diffusion-studio/piper-wasm
- eSpeak NG es GPLv3, compatible con la licencia GPLv3 de este proyecto. El código fuente está en https://github.com/espeak-ng/espeak-ng.
- Las voces Dave (español) y Joe (inglés) son CC0; sus tarjetas de modelo están en `assets/piper/voices/`.

El worker importa los scripts clásicos con `importScripts`, configura ONNX Runtime en modo WebAssembly de un solo hilo (sin exigir `SharedArrayBuffer` ni cabeceras COOP/COEP) y conserva en memoria una única sesión de voz para reducir el consumo en móvil. Los archivos `.onnx` y `.onnx.json` se obtienen del directorio local; no hay peticiones a servicios externos.
