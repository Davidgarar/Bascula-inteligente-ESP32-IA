/**
 * Módulo 4.1 — Base de Datos Local de Mediciones (Juan José Hincapié)
 * Persistencia en localStorage, exportación a CSV y limpieza de registros.
 */
window.Bascula = window.Bascula || {};

(function (App) {
  App.STORAGE_KEYS = {
    PROFILE: "bascula_profile_v1",
    MEASUREMENTS: "bascula_measurements_v1",
    AI_HISTORY: "bascula_ai_history_v1",
    GEMINI_KEY: "bascula_gemini_key_v1",
    GEMINI_MODEL: "bascula_gemini_model_v1",
    AUTO_AI: "bascula_auto_ai_v1"
  };

  App.loadJson = function (key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  };

  App.saveJson = function (key, val) {
    localStorage.setItem(key, JSON.stringify(val));
  };

  App.getMeasurements = function () {
    return App.loadJson(App.STORAGE_KEYS.MEASUREMENTS, []);
  };

  App.saveMeasurementEntry = function (data, sourceLabel) {
    const entry = {
      id: Date.now(),
      timestamp: new Date().toISOString(),
      w: Number(data.w),
      bmi: Number(data.bmi),
      fat: Number(data.fat),
      water: Number(data.water),
      muscle: Number(data.muscle),
      source: sourceLabel
    };
    const history = App.getMeasurements();
    history.push(entry);
    App.saveJson(App.STORAGE_KEYS.MEASUREMENTS, history);
    App.state.currentMeasurement = entry;
    return entry;
  };

  App.getAiHistory = function () {
    return App.loadJson(App.STORAGE_KEYS.AI_HISTORY, []);
  };

  App.saveAiReport = function (report) {
    const aiHistory = App.getAiHistory();
    aiHistory.push({
      id: Date.now(),
      timestamp: new Date().toISOString(),
      ...report
    });
    App.saveJson(App.STORAGE_KEYS.AI_HISTORY, aiHistory);
  };

  App.exportMeasurementsCsv = function () {
    const history = App.getMeasurements();
    if (history.length === 0) return;

    const header = "fecha,peso_kg,imc,grasa_pct,agua_pct,musculo_pct,origen\n";
    const lines = history
      .map((m) => `${m.timestamp},${m.w},${m.bmi},${m.fat},${m.water},${m.muscle},"${m.source}"`)
      .join("\n");

    const blob = new Blob([header + lines], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "historial_bascula.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  App.clearAllHistory = function () {
    localStorage.removeItem(App.STORAGE_KEYS.MEASUREMENTS);
    localStorage.removeItem(App.STORAGE_KEYS.AI_HISTORY);
    App.state.currentMeasurement = null;
  };
})(window.Bascula);
