#pragma once

#include <Arduino.h>
#include "scale_metrics.h"

// Configuración BLE GATT hacia la Web App
#define BLE_DEVICE_NAME   "Bascula-ESP32-IA"
#define SERVICE_UUID      "4fafc201-1fb5-459e-8fcc-c5c9c331914b"
#define CHAR_MEAS_UUID    "beb5483e-36e1-4688-b7f5-ea07361b26a8"
#define CHAR_CTRL_UUID    "beb5483f-36e1-4688-b7f5-ea07361b26a8"

struct BleScalePacket {
  bool    pending;
  float   weightKg;
  float   impedanceOhm;
  bool    stable;
  uint8_t seq;
};

void setupBleBridge();
void maintainBleServer();
void startBackgroundScaleScan();
void runBleScan(uint32_t seconds, int minRssi = -75);

bool popPendingBleCommand(String& outCmd);
bool popPendingScalePacket(BleScalePacket& outPkt);
bool isBleClientConnected();

void sendBlePayload(const BodyMetrics& m, bool stable, bool isCalibrated,
                    const char* eventTag = "meas", float impedanceOhm = 0.0f,
                    const char* srcTag = "ble_scale");
