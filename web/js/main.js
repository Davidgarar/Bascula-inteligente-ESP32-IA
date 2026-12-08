/**
 * Orquestador principal de la Web App (Juan David García)
 * Enlaza referencias del DOM, inicializa módulos y eventos de usuario.
 */
window.Bascula = window.Bascula || {};

(function (App) {
  App.state = {
    currentMeasurement: null
  };

  App.els = {
    bleSupportAlert: document.getElementById("bleSupportAlert"),
    bleStatusBadge: document.getElementById("bleStatusBadge"),
    btnConnectBle: document.getElementById("btnConnectBle"),
    btnDisconnectBle: document.getElementById("btnDisconnectBle"),
    btnDemoMeasure: document.getElementById("btnDemoMeasure"),
    btnOpenSettings: document.getElementById("btnOpenSettings"),
    stabilityBadge: document.getElementById("stabilityBadge"),
    weightValue: document.getElementById("weightValue"),
    bmiValue: document.getElementById("bmiValue"),
    bmiCategory: document.getElementById("bmiCategory"),
    fatValue: document.getElementById("fatValue"),
    waterValue: document.getElementById("waterValue"),
    muscleValue: document.getElementById("muscleValue"),
    btnTare: document.getElementById("btnTare"),
    calKnownWeight: document.getElementById("calKnownWeight"),
    btnCalibrate: document.getElementById("btnCalibrate"),
    scaleStatusText: document.getElementById("scaleStatusText"),
    profileForm: document.getElementById("profileForm"),
    userName: document.getElementById("userName"),
    userAge: document.getElementById("userAge"),
    userHeight: document.getElementById("userHeight"),
    userSex: document.getElementById("userSex"),
    userGoal: document.getElementById("userGoal"),
    userActivity: document.getElementById("userActivity"),
    autoAiToggle: document.getElementById("autoAiToggle"),
    btnGenerateAi: document.getElementById("btnGenerateAi"),
    aiLatencyBadge: document.getElementById("aiLatencyBadge"),
    aiOutput: document.getElementById("aiOutput"),
    aiMetaInfo: document.getElementById("aiMetaInfo"),
    measurementsTableBody: document.getElementById("measurementsTableBody"),
    historyCountBadge: document.getElementById("historyCountBadge"),
    aiHistoryList: document.getElementById("aiHistoryList"),
    aiHistoryCountBadge: document.getElementById("aiHistoryCountBadge"),
    btnExportCsv: document.getElementById("btnExportCsv"),
    btnClearHistory: document.getElementById("btnClearHistory"),
    settingsModal: document.getElementById("settingsModal"),
    btnCloseSettings: document.getElementById("btnCloseSettings"),
    geminiApiKey: document.getElementById("geminiApiKey"),
    geminiModel: document.getElementById("geminiModel"),
    btnDetectModels: document.getElementById("btnDetectModels"),
    modelDetectStatus: document.getElementById("modelDetectStatus"),
    btnSaveSettings: document.getElementById("btnSaveSettings")
  };

  function initSettingsUi() {
    const { els, STORAGE_KEYS } = App;
    els.geminiApiKey.value = localStorage.getItem(STORAGE_KEYS.GEMINI_KEY) || "";
    let savedModel = localStorage.getItem(STORAGE_KEYS.GEMINI_MODEL);
    if (savedModel === "gemini-2.5-flash" || savedModel === "gemini-2.0-flash") {
      savedModel = "gemini-3.8-flash";
      localStorage.setItem(STORAGE_KEYS.GEMINI_MODEL, savedModel);
    }
    if (savedModel) {
      if (![...els.geminiModel.options].some((o) => o.value === savedModel)) {
        const opt = document.createElement("option");
        opt.value = savedModel;
        opt.textContent = savedModel;
        els.geminiModel.appendChild(opt);
      }
      els.geminiModel.value = savedModel;
    }
  }

  function bindEvents() {
    const { els, STORAGE_KEYS } = App;

    els.btnConnectBle.addEventListener("click", App.connectBle);
    els.btnDisconnectBle.addEventListener("click", App.disconnectBle);
    els.btnDemoMeasure.addEventListener("click", App.simulateLocalMeasurement);

    els.btnTare.addEventListener("click", async () => {
      await App.sendBleCommand("TARE");
    });

    els.btnCalibrate.addEventListener("click", async () => {
      const kg = parseFloat(els.calKnownWeight.value);
      if (!kg || kg <= 0.05) {
        els.scaleStatusText.textContent = "Ingresa un peso conocido mayor a 0.05 kg (ej. 5.0) antes de calibrar.";
        return;
      }
      await App.sendBleCommand(`CAL:${kg}`);
    });

    els.profileForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      App.saveProfileFromForm();
      await App.syncProfileToEsp32();
      els.scaleStatusText.textContent =
        "Perfil guardado" + (App.isBleCommandReady() ? " y sincronizado con el ESP32." : ".");
    });

    els.btnGenerateAi.addEventListener("click", () => App.generateAiRecommendation());
    els.btnExportCsv.addEventListener("click", App.exportMeasurementsCsv);

    els.btnClearHistory.addEventListener("click", () => {
      if (!confirm("¿Seguro que deseas borrar todo el historial de mediciones y recomendaciones?")) return;
      App.clearAllHistory();
      App.renderHistory();
      App.renderChart();
    });

    els.btnOpenSettings.addEventListener("click", () => els.settingsModal.classList.remove("hidden"));
    els.btnCloseSettings.addEventListener("click", () => els.settingsModal.classList.add("hidden"));
    els.btnDetectModels.addEventListener("click", App.detectAvailableModels);
    els.btnSaveSettings.addEventListener("click", () => {
      localStorage.setItem(STORAGE_KEYS.GEMINI_KEY, els.geminiApiKey.value.trim());
      localStorage.setItem(STORAGE_KEYS.GEMINI_MODEL, els.geminiModel.value);
      els.settingsModal.classList.add("hidden");
    });
  }

  function init() {
    if (!navigator.bluetooth) {
      App.els.bleSupportAlert.classList.remove("hidden");
    }

    App.loadSavedProfile();
    initSettingsUi();
    App.checkServerStatus();
    App.renderHistory();
    App.renderChart();
    bindEvents();
  }

  init();
})(window.Bascula);
