/**
 * Módulo 2.2 — Aplicación Cliente y Receptor BLE (Juan José Hincapié)
 * Conexión Web Bluetooth con el ESP32, recepción de notificaciones y comandos.
 */
window.Bascula = window.Bascula || {};

(function (App) {
  const BLE_SERVICE_UUID   = "4fafc201-1fb5-459e-8fcc-c5c9c331914b";
  const BLE_CHAR_MEAS_UUID = "beb5483e-36e1-4688-b7f5-ea07361b26a8";
  const BLE_CHAR_CTRL_UUID = "beb5483f-36e1-4688-b7f5-ea07361b26a8";

  let bleDevice = null;
  let bleMeasChar = null;
  let bleCtrlChar = null;

  function setBleUiConnected(connected) {
    const { els } = App;
    if (connected) {
      els.bleStatusBadge.className = "badge badge-online";
      els.bleStatusBadge.textContent = "BLE: Conectado";
      els.btnConnectBle.classList.add("hidden");
      els.btnDisconnectBle.classList.remove("hidden");
      els.btnTare.disabled = false;
      els.btnCalibrate.disabled = false;
      els.scaleStatusText.textContent = "Báscula conectada por BLE. Súbete para medir o usa Tara / Calibrar.";
    } else {
      els.bleStatusBadge.className = "badge badge-offline";
      els.bleStatusBadge.textContent = "BLE: Desconectado";
      els.btnConnectBle.classList.remove("hidden");
      els.btnDisconnectBle.classList.add("hidden");
      els.btnTare.disabled = true;
      els.btnCalibrate.disabled = true;
      els.scaleStatusText.textContent = "Conecta el ESP32 por BLE o usa 'Simular Medición' para probar.";
    }
  }

  function handleCompletedMeasurement(data, sourceLabel) {
    const entry = App.saveMeasurementEntry(data, sourceLabel);
    App.renderHistory();
    App.renderChart();
    if (App.els.autoAiToggle.checked) {
      App.generateAiRecommendation(entry);
    }
  }

  function onBleNotification(event) {
    const rawText = new TextDecoder().decode(event.target.value);
    try {
      const data = JSON.parse(rawText);
      App.renderLiveMetrics(data);

      if (data.ev === "tare_ok") {
        App.els.scaleStatusText.textContent = "Tara completada en el ESP32 (puesta en cero).";
      } else if (data.ev === "cal_ok") {
        App.els.scaleStatusText.textContent = "Calibración guardada en memoria flash del ESP32.";
      } else if (data.stable && (data.ev === "stable" || data.ev === "sim")) {
        const originLabel = data.ev === "sim"
          ? "ESP32 (Sim)"
          : (data.src === "ble_scale" ? "ONE PIXEL → ESP32" : "ESP32 BLE");
        const impInfo = data.imp > 0 ? ` · Imp: ${Number(data.imp).toFixed(1)} Ω` : "";
        App.els.scaleStatusText.textContent = `Medición estable recibida (${Number(data.w).toFixed(2)} kg${impInfo}).`;
        handleCompletedMeasurement(data, originLabel);
      }
    } catch (err) {
      console.warn("Payload BLE no JSON:", rawText, err);
    }
  }

  App.sendBleCommand = async function (command) {
    if (!bleCtrlChar) return;
    await bleCtrlChar.writeValue(new TextEncoder().encode(command));
  };

  App.isBleCommandReady = function () {
    return Boolean(bleCtrlChar);
  };

  App.syncProfileToEsp32 = async function () {
    if (!bleCtrlChar) return;
    const p = App.getProfile();
    try {
      await App.sendBleCommand(`PROFILE:${p.age},${p.heightCm},${p.sex}`);
    } catch (err) {
      console.warn("No se pudo enviar perfil por BLE:", err);
    }
  };

  App.connectBle = async function () {
    if (!navigator.bluetooth) {
      App.els.bleSupportAlert.classList.remove("hidden");
      return;
    }

    try {
      App.els.scaleStatusText.textContent = "Buscando dispositivo BLE 'Bascula-ESP32-IA'...";
      bleDevice = await navigator.bluetooth.requestDevice({
        filters: [{ services: [BLE_SERVICE_UUID] }],
        optionalServices: [BLE_SERVICE_UUID]
      });

      bleDevice.addEventListener("gattserverdisconnected", () => {
        bleMeasChar = null;
        bleCtrlChar = null;
        setBleUiConnected(false);
      });

      const server = await bleDevice.gatt.connect();
      const service = await server.getPrimaryService(BLE_SERVICE_UUID);
      bleMeasChar = await service.getCharacteristic(BLE_CHAR_MEAS_UUID);
      bleCtrlChar = await service.getCharacteristic(BLE_CHAR_CTRL_UUID);

      await bleMeasChar.startNotifications();
      bleMeasChar.addEventListener("characteristicvaluechanged", onBleNotification);

      setBleUiConnected(true);
      await App.syncProfileToEsp32();
      await App.sendBleCommand("STATUS");
    } catch (err) {
      console.error("Error BLE:", err);
      App.els.scaleStatusText.textContent = `Error al conectar BLE: ${err.message}`;
    }
  };

  App.disconnectBle = function () {
    if (bleDevice && bleDevice.gatt.connected) {
      bleDevice.gatt.disconnect();
    }
  };

  App.simulateLocalMeasurement = function () {
    const profile = App.getProfile();
    const base = App.state.currentMeasurement ? App.state.currentMeasurement.w : 70.0;
    const randomWeight = Number((base + (Math.random() * 1.2 - 0.6)).toFixed(2));
    const metrics = App.computeBodyMetricsLocal(randomWeight, profile);
    App.renderLiveMetrics({ ...metrics, stable: true });
    handleCompletedMeasurement(metrics, "Simulación Web");
    App.els.scaleStatusText.textContent = `Medición simulada registrada (${metrics.w.toFixed(2)} kg).`;
  };
})(window.Bascula);
