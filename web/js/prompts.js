/**
 * Módulo 3.1 — Gestor de Perfil y Prompts de Salud (Juan David García)
 * Manejo de perfil del usuario, estimación local y construcción de prompts IA.
 */
window.Bascula = window.Bascula || {};

(function (App) {
  function clamp(val, min, max) {
    return Math.min(max, Math.max(min, val));
  }

  App.classifyBmi = function (bmi) {
    if (!bmi || bmi <= 0) return "--";
    if (bmi < 18.5) return "Bajo peso";
    if (bmi < 25) return "Peso saludable";
    if (bmi < 30) return "Sobrepeso";
    return "Obesidad";
  };

  App.getProfile = function () {
    const { els } = App;
    return {
      name: els.userName.value.trim() || "Usuario",
      age: Number(els.userAge.value) || 25,
      heightCm: Number(els.userHeight.value) || 170,
      sex: els.userSex.value === "F" ? "F" : "M",
      goal: els.userGoal.value,
      activity: els.userActivity.value
    };
  };

  App.loadSavedProfile = function () {
    const { els } = App;
    const saved = App.loadJson(App.STORAGE_KEYS.PROFILE, null);
    if (saved) {
      els.userName.value = saved.name || "David";
      els.userAge.value = saved.age || 25;
      els.userHeight.value = saved.heightCm || 170;
      els.userSex.value = saved.sex || "M";
      els.userGoal.value = saved.goal || "Mantenimiento y bienestar";
      els.userActivity.value = saved.activity || "Moderado (2-3 días/sem)";
    }

    const savedAutoAi = localStorage.getItem(App.STORAGE_KEYS.AUTO_AI);
    if (savedAutoAi !== null) {
      els.autoAiToggle.checked = savedAutoAi === "true";
    }
  };

  App.saveProfileFromForm = function () {
    const profile = App.getProfile();
    App.saveJson(App.STORAGE_KEYS.PROFILE, profile);
    localStorage.setItem(App.STORAGE_KEYS.AUTO_AI, String(App.els.autoAiToggle.checked));
    return profile;
  };

  App.computeBodyMetricsLocal = function (weightKg, profile) {
    if (weightKg < 1.5) {
      return { w: weightKg, bmi: 0, fat: 0, water: 0, muscle: 0 };
    }
    const hM = profile.heightCm / 100;
    const bmi = weightKg / (hM * hM);
    const sexFactor = profile.sex === "M" ? 1 : 0;
    const fat = clamp((1.2 * bmi) + (0.23 * profile.age) - (10.8 * sexFactor) - 5.4, 4, 60);

    const tbwLiters = profile.sex === "M"
      ? 2.447 - (0.09156 * profile.age) + (0.1074 * profile.heightCm) + (0.3362 * weightKg)
      : -2.097 + (0.1069 * profile.heightCm) + (0.2466 * weightKg);
    const water = clamp((tbwLiters / weightKg) * 100, 30, 75);
    const muscle = clamp((100 - fat) * 0.54, 20, 60);

    return {
      w: Number(weightKg.toFixed(2)),
      bmi: Number(bmi.toFixed(2)),
      fat: Number(fat.toFixed(1)),
      water: Number(water.toFixed(1)),
      muscle: Number(muscle.toFixed(1))
    };
  };

  App.buildAiPrompt = function (measurement, profile, history) {
    const prev = history.length >= 2 ? history[history.length - 2] : null;
    const trendLine = prev
      ? `Medición anterior: ${prev.w.toFixed(2)} kg (${prev.fat.toFixed(1)}% grasa, ${prev.water.toFixed(1)}% agua) el ${App.formatDateTime(prev.timestamp)}. Diferencia de peso: ${(measurement.w - prev.w).toFixed(2)} kg.`
      : "Esta es la primera medición registrada.";

    return `Actúa como un asistente empático y claro de bienestar, hidratación y hábitos saludables (no médico).
Analiza los datos de esta báscula inteligente y responde en español en máximo 220 palabras, usando 4 secciones cortas con viñetas:
1) Lectura rápida de tus métricas
2) Hidratación recomendada hoy (litros y vasos aproximados)
3) Nutrición práctica según el objetivo
4) Hábito accionable para hoy

Perfil del usuario:
- Nombre: ${profile.name}
- Edad: ${profile.age} años | Sexo: ${profile.sex === "M" ? "Masculino" : "Femenino"} | Estatura: ${profile.heightCm} cm
- Nivel de actividad: ${profile.activity}
- Objetivo: ${profile.goal}

Medición actual:
- Peso: ${measurement.w.toFixed(2)} kg
- IMC: ${measurement.bmi.toFixed(2)} (${App.classifyBmi(measurement.bmi)})
- % Grasa corporal estimada: ${measurement.fat.toFixed(1)}%
- % Agua corporal estimada: ${measurement.water.toFixed(1)}%
- % Masa muscular estimada: ${measurement.muscle.toFixed(1)}%
- ${trendLine}

Nota: recuerda brevemente al final que son estimaciones orientativas y no reemplazan valoración médica profesional.`;
  };
})(window.Bascula);
