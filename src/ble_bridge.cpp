#include "ble_bridge.h"
#include <BLEAdvertisedDevice.h>
#include <BLEDevice.h>
#include <BLEScan.h>
#include <BLEServer.h>
#include <BLEUtils.h>

static BLEServer*         pServer      = nullptr;
static BLECharacteristic* pMeasChar    = nullptr;
static BLECharacteristic* pCtrlChar    = nullptr;
static bool               deviceConnected    = false;
static bool               oldDeviceConnected = false;

static String       pendingBleCommand = "";
static portMUX_TYPE cmdMux            = portMUX_INITIALIZER_UNLOCKED;

static BleScalePacket pendingScalePkt{false, 0.0f, 0.0f, false, 0};
static portMUX_TYPE   scalePktMux     = portMUX_INITIALIZER_UNLOCKED;

static int  scanMinRssi      = -75;
static bool verboseScanPrint = false;

static String bytesToHex(const String& data) {
  String out;
  out.reserve(data.length() * 3);
  for (size_t i = 0; i < data.length(); i++) {
    char buf[4];
    snprintf(buf, sizeof(buf), "%02X ", static_cast<uint8_t>(data[i]));
    out += buf;
  }
  out.trim();
  return out;
}

static bool tryDecodeOnePixelScale(const String& mfg, BleScalePacket& outPkt) {
  // Estructura de trama BLE de báscula ONE PIXEL:
  // [0]=0xC0, [1]=seq, [2..3]=peso*100 (BE), [4..5]=impedancia*10 (BE),
  // [6..7]=0x0A 0x01, [8]=flags (bit0 = estable), [9..14]=MAC
  if (mfg.length() < 15) return false;
  const uint8_t* b = reinterpret_cast<const uint8_t*>(mfg.c_str());
  if (b[0] != 0xC0 || b[6] != 0x0A || b[7] != 0x01) {
    return false;
  }

  uint16_t rawWeight = (static_cast<uint16_t>(b[2]) << 8) | static_cast<uint16_t>(b[3]);
  uint16_t rawImp    = (static_cast<uint16_t>(b[4]) << 8) | static_cast<uint16_t>(b[5]);

  outPkt.pending      = true;
  outPkt.seq          = b[1];
  outPkt.weightKg     = static_cast<float>(rawWeight) / 100.0f;
  outPkt.impedanceOhm = static_cast<float>(rawImp) / 10.0f;
  outPkt.stable       = (b[8] & 0x01) != 0;
  return true;
}

class ScaleServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer* server) override {
    deviceConnected = true;
    Serial.println("[BLE] Cliente web conectado.");
  }

  void onDisconnect(BLEServer* server) override {
    deviceConnected = false;
    Serial.println("[BLE] Cliente web desconectado.");
  }
};

class ControlCharCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic* pCharacteristic) override {
    String rxValue = pCharacteristic->getValue().c_str();
    rxValue.trim();
    if (rxValue.length() > 0) {
      portENTER_CRITICAL(&cmdMux);
      pendingBleCommand = rxValue;
      portEXIT_CRITICAL(&cmdMux);
    }
  }
};

class ScaleScannerCallbacks : public BLEAdvertisedDeviceCallbacks {
  void onResult(BLEAdvertisedDevice dev) override {
    if (dev.haveManufacturerData()) {
      BleScalePacket pkt{};
      if (tryDecodeOnePixelScale(dev.getManufacturerData(), pkt)) {
        portENTER_CRITICAL(&scalePktMux);
        pendingScalePkt = pkt;
        portEXIT_CRITICAL(&scalePktMux);
      }
    }

    if (!verboseScanPrint || dev.getRSSI() < scanMinRssi) {
      return;
    }
    if (!dev.haveName() && !dev.haveManufacturerData() &&
        !dev.haveServiceData() && !dev.haveServiceUUID()) {
      return;
    }

    Serial.print("[SCAN] MAC=");
    Serial.print(dev.getAddress().toString().c_str());
    Serial.print(" RSSI=");
    Serial.print(dev.getRSSI());

    if (dev.haveName()) {
      Serial.print(" Name=\"");
      Serial.print(dev.getName());
      Serial.print("\"");
    }
    if (dev.haveServiceUUID()) {
      Serial.print(" Svc=");
      for (int i = 0; i < dev.getServiceUUIDCount(); i++) {
        if (i > 0) Serial.print(",");
        Serial.print(dev.getServiceUUID(i).toString().c_str());
      }
    }
    if (dev.haveServiceData()) {
      int idx = dev.getServiceDataCount() - 1;
      Serial.print(" SvcData(");
      Serial.print(dev.getServiceDataUUID(idx).toString().c_str());
      Serial.print(")=[");
      Serial.print(bytesToHex(dev.getServiceData(idx)));
      Serial.print("]");
    }
    if (dev.haveManufacturerData()) {
      Serial.print(" Mfg=[");
      Serial.print(bytesToHex(dev.getManufacturerData()));
      Serial.print("]");
    }
    Serial.println();
  }
};

static ScaleScannerCallbacks scaleScannerCb;

static void onBackgroundScanDone(BLEScanResults results) {
  // Callback no bloqueante requerido para reiniciar ventanas de escaneo
}

void setupBleBridge() {
  BLEDevice::init(BLE_DEVICE_NAME);
  BLEDevice::setMTU(185);

  pServer = BLEDevice::createServer();
  pServer->setCallbacks(new ScaleServerCallbacks());

  BLEService* pService = pServer->createService(SERVICE_UUID);

  pMeasChar = pService->createCharacteristic(
      CHAR_MEAS_UUID,
      BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY);

  pCtrlChar = pService->createCharacteristic(
      CHAR_CTRL_UUID,
      BLECharacteristic::PROPERTY_WRITE | BLECharacteristic::PROPERTY_WRITE_NR);
  pCtrlChar->setCallbacks(new ControlCharCallbacks());

  pService->start();

  BLEAdvertising* pAdvertising = BLEDevice::getAdvertising();
  pAdvertising->addServiceUUID(SERVICE_UUID);
  pAdvertising->setScanResponse(true);
  pAdvertising->setMinPreferred(0x06);
  pAdvertising->setMaxPreferred(0x12);
  BLEDevice::startAdvertising();

  Serial.println("[BLE] Servidor GATT activo: " BLE_DEVICE_NAME);
}

void maintainBleServer() {
  if (!deviceConnected && oldDeviceConnected) {
    delay(200);
    pServer->startAdvertising();
    Serial.println("[BLE] Reiniciando advertising...");
    oldDeviceConnected = deviceConnected;
  }
  if (deviceConnected && !oldDeviceConnected) {
    oldDeviceConnected = deviceConnected;
  }
}

void startBackgroundScaleScan() {
  BLEScan* pScan = BLEDevice::getScan();
  if (pScan->isScanning()) return;
  verboseScanPrint = false;
  pScan->setAdvertisedDeviceCallbacks(&scaleScannerCb, true, true);
  pScan->setActiveScan(false);
  pScan->setInterval(160);
  pScan->setWindow(80);
  pScan->start(4, onBackgroundScanDone, false);
}

void runBleScan(uint32_t seconds, int minRssi) {
  if (seconds < 3) seconds = 3;
  if (seconds > 60) seconds = 60;
  scanMinRssi = minRssi;

  BLEScan* pScan = BLEDevice::getScan();
  if (pScan->isScanning()) {
    pScan->stop();
  }

  Serial.printf("[SCAN] Escaneando dispositivos cercanos (RSSI >= %d) durante %lu s... Subete a la bascula!\n",
                scanMinRssi, static_cast<unsigned long>(seconds));

  if (!deviceConnected) {
    BLEDevice::getAdvertising()->stop();
  }

  verboseScanPrint = true;
  pScan->setAdvertisedDeviceCallbacks(&scaleScannerCb, true, true);
  pScan->setActiveScan(true);
  pScan->setInterval(100);
  pScan->setWindow(99);
  pScan->start(seconds, false);
  pScan->clearResults();
  verboseScanPrint = false;

  Serial.println("[SCAN] Escaneo finalizado.");
  if (!deviceConnected) {
    BLEDevice::startAdvertising();
  }
}

bool popPendingBleCommand(String& outCmd) {
  portENTER_CRITICAL(&cmdMux);
  if (pendingBleCommand.length() == 0) {
    portEXIT_CRITICAL(&cmdMux);
    return false;
  }
  outCmd = pendingBleCommand;
  pendingBleCommand = "";
  portEXIT_CRITICAL(&cmdMux);
  return true;
}

bool popPendingScalePacket(BleScalePacket& outPkt) {
  portENTER_CRITICAL(&scalePktMux);
  if (!pendingScalePkt.pending) {
    portEXIT_CRITICAL(&scalePktMux);
    return false;
  }
  outPkt = pendingScalePkt;
  pendingScalePkt.pending = false;
  portEXIT_CRITICAL(&scalePktMux);
  return true;
}

bool isBleClientConnected() {
  return deviceConnected;
}

void sendBlePayload(const BodyMetrics& m, bool stable, bool isCalibrated,
                    const char* eventTag, float impedanceOhm, const char* srcTag) {
  char payload[210];
  snprintf(payload, sizeof(payload),
           "{\"w\":%.2f,\"fat\":%.1f,\"water\":%.1f,\"muscle\":%.1f,\"bmi\":%.2f,"
           "\"imp\":%.1f,\"stable\":%s,\"cal\":%s,\"src\":\"%s\",\"ev\":\"%s\"}",
           m.weightKg, m.bodyFatPct, m.waterPct, m.musclePct, m.bmi,
           impedanceOhm,
           stable ? "true" : "false",
           isCalibrated ? "true" : "false",
           srcTag,
           eventTag);

  if (pMeasChar != nullptr) {
    pMeasChar->setValue(reinterpret_cast<uint8_t*>(payload), strlen(payload));
    if (deviceConnected) {
      pMeasChar->notify();
    }
  }

  Serial.print("[BLE TX] ");
  Serial.println(payload);
}
