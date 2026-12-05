#include <Arduino.h>
#include <BLEDevice.h>
#include <BLEScan.h>
#include "ble_bridge.h"
#include "scale_metrics.h"

static const uint32_t LIVE_NOTIFY_MS = 250;

static ScaleCalibration calibration{0.0f, 1.0f, true};
static UserProfile      userProfile{25, 170, 0};

static bool     bleScaleLocked        = false;
static bool     bleScalePresent       = false;
static uint8_t  lastScaleSeq          = 255;
static float    lastRawWeightKg       = 0.0f;
static float    lastAdjustedWeightKg  = 0.0f;
static uint32_t lastBleScanTriggerMs  = 0;
static uint32_t lastBleBridgeNotifyMs = 0;

static void handleCommand(String cmd) {
  cmd.trim();
  if (cmd.length() == 0) return;

  Serial.print("[CMD] ");
  Serial.println(cmd);

  if (cmd.equalsIgnoreCase("TARE")) {
    calibration.tareOffsetKg = lastRawWeightKg;
    calibration.isCalibrated = true;
    saveScaleCalibration(calibration);
    bleScaleLocked = false;
    Serial.printf("[OK] Tara aplicada sobre lectura actual (offset=%.2f kg).\n", calibration.tareOffsetKg);

    BodyMetrics zeroM{};
    sendBlePayload(zeroM, true, calibration.isCalibrated, "tare_ok");
  } else if (cmd.startsWith("CAL:") || cmd.startsWith("cal:")) {
    float knownKg = cmd.substring(4).toFloat();
    float netRaw  = lastRawWeightKg - calibration.tareOffsetKg;
    if (knownKg <= 0.05f || netRaw <= 0.05f) {
      Serial.println("[ERR] Coloca un peso conocido (>0.05 kg) sobre la bascula antes de calibrar.");
      return;
    }
    calibration.gainFactor   = knownKg / netRaw;
    calibration.isCalibrated = true;
    saveScaleCalibration(calibration);
    Serial.printf("[OK] Factor de ajuste guardado: %.4f\n", calibration.gainFactor);

    BodyMetrics m = computeBodyMetrics(knownKg, userProfile);
    sendBlePayload(m, true, calibration.isCalibrated, "cal_ok");
  } else if (cmd.equalsIgnoreCase("RESET_CAL")) {
    calibration.tareOffsetKg = 0.0f;
    calibration.gainFactor   = 1.0f;
    calibration.isCalibrated = true;
    saveScaleCalibration(calibration);
    Serial.println("[OK] Calibracion restablecida a valores de fabrica (offset=0, factor=1.0).");
  } else if (cmd.startsWith("PROFILE:") || cmd.startsWith("profile:")) {
    String args = cmd.substring(8);
    int c1 = args.indexOf(',');
    int c2 = args.indexOf(',', c1 + 1);
    if (c1 > 0 && c2 > c1) {
      int age = args.substring(0, c1).toInt();
      int h   = args.substring(c1 + 1, c2).toInt();
      String sx = args.substring(c2 + 1);
      sx.trim();
      sx.toUpperCase();

      if (age >= 10 && age <= 110 && h >= 100 && h <= 230) {
        userProfile.age      = static_cast<uint8_t>(age);
        userProfile.heightCm = static_cast<uint16_t>(h);
        userProfile.sex      = (sx == "F") ? 1 : 0;
        saveUserProfile(userProfile);
        Serial.printf("[OK] Perfil actualizado: %u anos, %u cm, %s\n",
                      userProfile.age, userProfile.heightCm, (userProfile.sex == 0) ? "M" : "F");
        BodyMetrics m = computeBodyMetrics(lastAdjustedWeightKg, userProfile);
        sendBlePayload(m, false, calibration.isCalibrated, "profile_ok");
      }
    }
  } else if (cmd.startsWith("SIM:") || cmd.startsWith("sim:")) {
    float simKg = cmd.substring(4).toFloat();
    if (simKg > 0.0f) {
      lastRawWeightKg      = simKg;
      lastAdjustedWeightKg = simKg;
      BodyMetrics m = computeBodyMetrics(simKg, userProfile);
      sendBlePayload(m, true, calibration.isCalibrated, "sim", 600.0f, "sim");
    }
  } else if (cmd.equalsIgnoreCase("SCAN")) {
    runBleScan(15, -75);
  } else if (cmd.equalsIgnoreCase("SCAN_ALL")) {
    runBleScan(15, -110);
  } else if (cmd.startsWith("SCAN:") || cmd.startsWith("scan:")) {
    uint32_t secs = static_cast<uint32_t>(cmd.substring(5).toInt());
    runBleScan(secs > 0 ? secs : 15, -75);
  } else if (cmd.equalsIgnoreCase("STATUS") || cmd.equalsIgnoreCase("PING")) {
    Serial.printf("[STATUS] ClienteWeb=%s | Offset=%.2f kg | Factor=%.3f | Perfil=%u/%ucm/%s\n",
                  isBleClientConnected() ? "CONECTADO" : "ESPERANDO",
                  calibration.tareOffsetKg, calibration.gainFactor,
                  userProfile.age, userProfile.heightCm, (userProfile.sex == 0) ? "M" : "F");
    BodyMetrics m = computeBodyMetrics(lastAdjustedWeightKg, userProfile);
    sendBlePayload(m, false, calibration.isCalibrated, "status");
  } else {
    Serial.println("[HELP] Comandos: SCAN | SCAN:<s> | TARE | CAL:<kg> | RESET_CAL | PROFILE:<edad>,<cm>,<M|F> | SIM:<kg> | STATUS");
  }
}

static void processBleScaleBridge(uint32_t now) {
  BLEScan* pScan = BLEDevice::getScan();
  if (!pScan->isScanning() && (now - lastBleScanTriggerMs >= 200)) {
    lastBleScanTriggerMs = now;
    startBackgroundScaleScan();
  }

  BleScalePacket pkt{};
  if (!popPendingScalePacket(pkt)) {
    return;
  }

  float adjustedKg = applyScaleCalibration(pkt.weightKg, calibration);

  if (pkt.seq == lastScaleSeq && pkt.stable == bleScaleLocked &&
      adjustedKg == lastAdjustedWeightKg) {
    return;
  }
  lastScaleSeq         = pkt.seq;
  lastRawWeightKg      = pkt.weightKg;
  lastAdjustedWeightKg = adjustedKg;

  if (adjustedKg < ZERO_RESET_THRESHOLD) {
    if (bleScaleLocked || bleScalePresent) {
      bleScaleLocked  = false;
      bleScalePresent = false;
      BodyMetrics zeroM{};
      sendBlePayload(zeroM, false, calibration.isCalibrated, "zero", 0.0f, "ble_scale");
    }
    return;
  }

  bleScalePresent = true;

  if (pkt.stable && adjustedKg >= MIN_ACTIVE_WEIGHT_KG && !bleScaleLocked) {
    bleScaleLocked = true;
    BodyMetrics finalM = computeBodyMetrics(adjustedKg, userProfile);
    Serial.printf("[BASCULA BLE] Peso estable: %.2f kg | Impedancia: %.1f ohm\n",
                  adjustedKg, pkt.impedanceOhm);
    sendBlePayload(finalM, true, calibration.isCalibrated, "stable", pkt.impedanceOhm, "ble_scale");
    lastBleBridgeNotifyMs = now;
  } else if (!bleScaleLocked && (now - lastBleBridgeNotifyMs >= LIVE_NOTIFY_MS)) {
    BodyMetrics liveM = computeBodyMetrics(adjustedKg, userProfile);
    sendBlePayload(liveM, false, calibration.isCalibrated, "live", pkt.impedanceOhm, "ble_scale");
    lastBleBridgeNotifyMs = now;
  }
}

void setup() {
  Serial.begin(115200);
  delay(800);
  Serial.println("\n=== Bascula Digital Inteligente ESP32-S3 + BLE + IA ===");

  loadScalePreferences(calibration, userProfile);
  setupBleBridge();
  startBackgroundScaleScan();

  Serial.println("[BRIDGE] Escucha automatica activa para bascula BLE ONE PIXEL (0xC0).");
  Serial.println("[INFO] Comandos serie: SCAN | SCAN:<s> | TARE | CAL:<kg> | RESET_CAL | PROFILE:<edad>,<cm>,<M|F> | SIM:<kg> | STATUS");
}

void loop() {
  String bleCmd;
  if (popPendingBleCommand(bleCmd)) {
    handleCommand(bleCmd);
  }

  if (Serial.available()) {
    String serialCmd = Serial.readStringUntil('\n');
    handleCommand(serialCmd);
  }

  maintainBleServer();
  processBleScaleBridge(millis());
}
