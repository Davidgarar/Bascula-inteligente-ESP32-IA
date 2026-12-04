#include "scale_metrics.h"
#include <Preferences.h>
#include <math.h>

static Preferences prefs;

static float clampFloat(float val, float minVal, float maxVal) {
  if (val < minVal) return minVal;
  if (val > maxVal) return maxVal;
  return val;
}

void loadScalePreferences(ScaleCalibration& cal, UserProfile& profile) {
  prefs.begin("bascula", true);
  cal.tareOffsetKg = prefs.getFloat("tare_kg", 0.0f);
  cal.gainFactor   = prefs.getFloat("gain_factor", 1.0f);
  cal.isCalibrated = prefs.getBool("is_cal", true);
  profile.age      = prefs.getUChar("age", 25);
  profile.heightCm = prefs.getUShort("height_cm", 170);
  profile.sex      = prefs.getUChar("sex", 0);
  prefs.end();

  if (cal.gainFactor <= 0.1f || cal.gainFactor > 5.0f) {
    cal.gainFactor = 1.0f;
  }
}

void saveScaleCalibration(const ScaleCalibration& cal) {
  prefs.begin("bascula", false);
  prefs.putFloat("tare_kg", cal.tareOffsetKg);
  prefs.putFloat("gain_factor", cal.gainFactor);
  prefs.putBool("is_cal", cal.isCalibrated);
  prefs.end();
}

void saveUserProfile(const UserProfile& profile) {
  prefs.begin("bascula", false);
  prefs.putUChar("age", profile.age);
  prefs.putUShort("height_cm", profile.heightCm);
  prefs.putUChar("sex", profile.sex);
  prefs.end();
}

float applyScaleCalibration(float rawWeightKg, const ScaleCalibration& cal) {
  float adjusted = (rawWeightKg - cal.tareOffsetKg) * cal.gainFactor;
  if (fabsf(adjusted) < 0.05f || adjusted < 0.0f) {
    return 0.0f;
  }
  return adjusted;
}

BodyMetrics computeBodyMetrics(float weightKg, const UserProfile& profile) {
  BodyMetrics m{};
  m.weightKg = (weightKg < 0.0f) ? 0.0f : weightKg;

  if (m.weightKg < MIN_ACTIVE_WEIGHT_KG) {
    return m;
  }

  float heightM = static_cast<float>(profile.heightCm) / 100.0f;
  m.bmi = m.weightKg / (heightM * heightM);

  // Fórmula de Deurenberg para % de grasa corporal
  float sexFactor = (profile.sex == 0) ? 1.0f : 0.0f;
  float fat = (1.20f * m.bmi) + (0.23f * static_cast<float>(profile.age)) - (10.8f * sexFactor) - 5.4f;
  m.bodyFatPct = clampFloat(fat, 4.0f, 60.0f);

  // Fórmula de Watson para agua corporal total (TBW en litros -> %)
  float tbwLiters = 0.0f;
  if (profile.sex == 0) {
    tbwLiters = 2.447f - (0.09156f * static_cast<float>(profile.age)) +
                (0.1074f * static_cast<float>(profile.heightCm)) + (0.3362f * m.weightKg);
  } else {
    tbwLiters = -2.097f + (0.1069f * static_cast<float>(profile.heightCm)) + (0.2466f * m.weightKg);
  }
  float water = (tbwLiters / m.weightKg) * 100.0f;
  m.waterPct = clampFloat(water, 30.0f, 75.0f);

  // Estimación de masa muscular esquelética basada en masa libre de grasa
  float leanPct = 100.0f - m.bodyFatPct;
  m.musclePct = clampFloat(leanPct * 0.54f, 20.0f, 60.0f);

  return m;
}
