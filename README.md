# Báscula Digital Inteligente (ESP32-S3 + BLE + Gemini IA)

Proyecto implementado en PlatformIO (Arduino sobre ESP32-S3) + Web App modular con **Web Bluetooth** y recomendaciones personalizadas mediante **Google Gemini API**.

## 1. Arquitectura Modular y Estructura del Proyecto

- `include/scale_metrics.h`, `src/scale_metrics.cpp`: Persistencia NVS (`Preferences`), ajuste/tara por software y cálculo de composición corporal (IMC, % grasa Deurenberg, % agua Watson, % masa muscular).
- `include/ble_bridge.h`, `src/ble_bridge.cpp`, `src/main.cpp`: Escáner/decodificador BLE para báscula comercial ONE PIXEL (`0xC0`) y servidor GATT `Bascula-ESP32-IA`.
- `web/index.html`, `web/styles.css`, `web/js/`:
  - `storage.js`: Persistencia local en `localStorage` y exportación CSV.
  - `prompts.js`: Gestión de perfil y constructor de prompts de salud.
  - `charts.js`: Renderizado de métricas, tablas y gráfica de tendencias con Chart.js.
  - `ble-client.js`: Conexión Web Bluetooth, notificaciones en vivo y simulación.
  - `gemini.js`: Cliente Gemini API con fallback automático de modelos y medición de latencia.
  - `main.js`: Orquestador de interfaz y eventos.
- `server.py` / `start_web.bat`: Servidor HTTP local en `http://localhost:8080`.
- `test/test_e2e.py`: Suite de pruebas End-to-End.

## 2. Subir Firmware y Probar

1. Compilar y subir el firmware al ESP32-S3 por USB:
   ```powershell
   C:\Users\david\.platformio\penv\Scripts\platformio.exe run --target upload
   ```
2. Iniciar la Web App haciendo doble clic en `start_web.bat` (o ejecutando `C:\Users\david\.platformio\python3\python.exe server.py`).
3. Abrir `http://localhost:8080` en **Google Chrome** o **Microsoft Edge**, configurar tu **Gemini API Key** en **⚙️ IA / API Key** y conectar `Bascula-ESP32-IA`.
4. Ejecutar las pruebas End-to-End:
   ```powershell
   C:\Users\david\.platformio\python3\python.exe test\test_e2e.py
   ```
