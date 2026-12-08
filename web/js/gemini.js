/**
 * Módulo 3.2 — Cliente API de IA y Generador de Reportes (Juan David García)
 * Integración con Google Gemini API, detección de modelos y fallback automático.
 */
window.Bascula = window.Bascula || {};

(function (App) {
  let serverHasGeminiKey = false;

  App.checkServerStatus = async function () {
    try {
      const res = await fetch("/api/status");
      if (res.ok) {
        const info = await res.json();
        serverHasGeminiKey = Boolean(info.hasServerKey);
      }
    } catch {
      serverHasGeminiKey = false;
    }
  };

  async function callGeminiApi(prompt, model, apiKey) {
    const body = {
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.6,
        maxOutputTokens: 600
      }
    };

    if (!apiKey && serverHasGeminiKey) {
      const res = await fetch("/api/gemini", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model, prompt })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      return data.text;
    }

    if (!apiKey) {
      throw new Error("Falta la Gemini API Key. Configúrala en el botón '⚙️ IA / API Key'.");
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });

    const data = await res.json();
    if (!res.ok) {
      const msg = data?.error?.message || `Error HTTP ${res.status}`;
      throw new Error(msg);
    }

    const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join("\n") || "";
    if (!text) {
      throw new Error("Gemini no devolvió texto en la respuesta.");
    }
    return text.trim();
  }

  async function fetchCompatibleFlashModels(apiKey) {
    if (!apiKey) return [];
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`);
      const data = await res.json();
      if (!res.ok) return [];
      return (data.models || [])
        .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
        .map((m) => m.name.replace(/^models\//, ""))
        .filter((name) => name.includes("gemini") && name.includes("flash"));
    } catch {
      return [];
    }
  }

  async function callGeminiWithFallback(prompt, primaryModel, apiKey) {
    const candidates = [...new Set([
      primaryModel,
      "gemini-3.5-flash-lite",
      "gemini-3.6-flash"
    ])];

    let lastErr = null;
    for (const candidate of candidates) {
      try {
        const text = await callGeminiApi(prompt, candidate, apiKey);
        return { text, model: candidate };
      } catch (err) {
        lastErr = err;
        const msg = String(err.message || "").toLowerCase();
        const retryable = msg.includes("high demand") || msg.includes("overloaded") ||
                          msg.includes("unavailable") || msg.includes("503") ||
                          msg.includes("429") || msg.includes("not found") ||
                          msg.includes("no longer available");
        if (!retryable) {
          throw err;
        }
        App.els.aiOutput.textContent = `Modelo ${candidate} saturado o no disponible, probando respaldo...`;
      }
    }

    const discovered = await fetchCompatibleFlashModels(apiKey);
    for (const candidate of discovered) {
      if (candidates.includes(candidate)) continue;
      try {
        const text = await callGeminiApi(prompt, candidate, apiKey);
        return { text, model: candidate };
      } catch (err) {
        lastErr = err;
      }
    }

    throw lastErr || new Error("No hubo respuesta de ningún modelo Gemini.");
  }

  App.generateAiRecommendation = async function (measurementArg = null) {
    const { els, STORAGE_KEYS } = App;
    const history = App.getMeasurements();
    const m = measurementArg || App.state.currentMeasurement || history[history.length - 1];
    if (!m) {
      els.aiOutput.textContent = "Primero realiza o simula una medición para poder analizar tus métricas.";
      return;
    }

    const profile = App.getProfile();
    const apiKey = (localStorage.getItem(STORAGE_KEYS.GEMINI_KEY) || "").trim();
    let model = localStorage.getItem(STORAGE_KEYS.GEMINI_MODEL) || els.geminiModel.value || "gemini-3.8-flash";
    if (model === "gemini-2.5-flash" || model === "gemini-2.0-flash") {
      model = "gemini-3.8-flash";
      localStorage.setItem(STORAGE_KEYS.GEMINI_MODEL, model);
      els.geminiModel.value = model;
    }

    els.btnGenerateAi.disabled = true;
    els.aiOutput.textContent = `Analizando medición (${m.w.toFixed(2)} kg) con Gemini (${model})...`;
    els.aiLatencyBadge.classList.add("hidden");

    const t0 = performance.now();
    try {
      const prompt = App.buildAiPrompt(m, profile, history);
      const { text, model: usedModel } = await callGeminiWithFallback(prompt, model, apiKey);
      const latencySec = ((performance.now() - t0) / 1000).toFixed(2);

      els.aiOutput.textContent = text;
      els.aiLatencyBadge.textContent = `⚡ ${latencySec} s · ${usedModel}`;
      els.aiLatencyBadge.className = Number(latencySec) <= 5
        ? "badge badge-online"
        : "badge badge-warning";

      App.saveAiReport({
        weightKg: m.w,
        model: usedModel,
        latencySec,
        text
      });
      App.renderHistory();
    } catch (err) {
      els.aiOutput.textContent = `No se pudo generar la recomendación: ${err.message}`;
    } finally {
      els.btnGenerateAi.disabled = false;
    }
  };

  App.detectAvailableModels = async function () {
    const { els, STORAGE_KEYS } = App;
    const apiKey = els.geminiApiKey.value.trim() || (localStorage.getItem(STORAGE_KEYS.GEMINI_KEY) || "").trim();
    if (!apiKey) {
      els.modelDetectStatus.textContent = "Ingresa primero tu Gemini API Key para consultar modelos.";
      return;
    }

    els.modelDetectStatus.textContent = "Consultando modelos disponibles...";
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || `HTTP ${res.status}`);

      const models = (data.models || [])
        .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
        .map((m) => m.name.replace(/^models\//, ""))
        .filter((name) => name.includes("gemini"));

      if (models.length === 0) {
        els.modelDetectStatus.textContent = "No se encontraron modelos Gemini compatibles.";
        return;
      }

      els.geminiModel.innerHTML = models
        .map((name) => `<option value="${name}">${name}</option>`)
        .join("");
      const preferred = models.find((m) => m.includes("flash")) || models[0];
      els.geminiModel.value = preferred;
      els.modelDetectStatus.textContent = `Se detectaron ${models.length} modelos compatibles.`;
    } catch (err) {
      els.modelDetectStatus.textContent = `Error al detectar modelos: ${err.message}`;
    }
  };
})(window.Bascula);
