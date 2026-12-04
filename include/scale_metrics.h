#pragma once

#include <Arduino.h>

// Parámetros base de medición y umbral
static const float MIN_ACTIVE_WEIGHT_KG = 1.50f;
static const float ZERO_RESET_THRESHOLD = 0.60f;

struct UserProfile {
  uint8_t  age;
  uint16_t heightCm;
  uint8_t  sex;  // 0 = Masculino, 1 = Femenino
};

struct ScaleCalibration {
  float tareOffsetKg;
  float gainFactor;
  bool  isCalibrated;
};

struct BodyMetrics {
  float weightKg;
  float bmi;
  float bodyFatPct;
  float waterPct;
  float musclePct;
};

// Persistencia en memoria NVS (Preferences)
void loadScalePreferences(ScaleCalibration& cal, UserProfile& profile);
void saveScaleCalibration(const ScaleCalibration& cal);
void saveUserProfile(const UserProfile& profile);

// Ajuste de peso (tara/factor por software) y estimación corporal
float applyScaleCalibration(float rawWeightKg, const ScaleCalibration& cal);
BodyMetrics computeBodyMetrics(float weightKg, const UserProfile& profile);
