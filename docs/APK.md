# Empaquetado en una APK

La aplicación es un SPA estático. Para llevarla a Android sin depender de un servidor externo se puede envolver con Capacitor, que sirve los archivos locales a través de su propio esquema HTTPS (`https://localhost`). Los Web Workers, WebAssembly, las voces Piper y el audio funcionan igual que en el navegador.

## Preparación

Requisitos: Node.js 18+, Java/Android Studio y SDK de Android.

```powershell
npm install --save-dev @capacitor/cli @capacitor/core @capacitor/android
npm run prepare:web
npx cap add android
npx cap sync android
npx cap open android
```

```bash
npm install --save-dev @capacitor/cli @capacitor/core @capacitor/android
npm run prepare:web
npx cap add android
npx cap sync android
npx cap open android
```

`npm run prepare:web` genera `www/` con `index.html`, `src/`, `assets/`, `vendor/` y `LICENSE`; `capacitor.config.json` ya apunta a esa carpeta. `www/` está ignorado por Git para no duplicar los modelos de voz en el repositorio.

## Tamaño y Gradle

La app base ocupa unos 7 MB. Las dos voces Piper añaden unos 121 MB y el runtime de voz unos 30 MB, así que la APK final rondará los 160–170 MB antes de compresión. Para que Android no comprima en exceso los modelos ni los wasm y el WebView pueda servirlos con eficiencia, añade en `android/app/build.gradle`:

```gradle
android {
    androidResources {
        noCompress += ['onnx', 'wasm', 'data']
    }
}
```

Si el tamaño es crítico, se pueden empaquetar solo una de las dos voces y dejar la otra como descarga opcional; el selector de voz está preparado para añadir o retirar proveedores.

## Comprobaciones en el dispositivo

- La app debe cargar desde el esquema local de Capacitor, no desde `file://`.
- Probar la voz en Ajustes → Voz del tutor → Piper local → Probar voz, con español e inglés.
- La primera síntesis carga el modelo local y crea la sesión ONNX; puede tardar unos segundos. Después se reutiliza.
- Verificar que el primer toque desbloquea el audio; el contexto de audio se crea en el primer gesto.
- Comprobar que el WebView tiene WebAssembly SIMD (Android/WebView actualizado). En dispositivos muy antiguos se puede usar la voz del sistema o añadir un runtime sin SIMD.
- Revisar memoria en teléfonos modestos: se conserva una sola sesión de voz y se libera al cambiar de idioma.

## Alternativa PWA

También se puede servir desde un alojamiento HTTPS y usar la aplicación como PWA; el servidor local incluido sirve para desarrollo. Para APK, Capacitor evita depender de un hosting y mantiene todos los recursos, incluidas las voces, dentro del dispositivo.
