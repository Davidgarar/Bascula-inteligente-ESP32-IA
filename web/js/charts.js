/**
 * Módulo 4.2 — Interfaz Gráfica de Tendencias y Registros (Sebastián Zácipa)
 * Renderizado de métricas en vivo, tablas de historial y gráfica Chart.js.
 */
window.Bascula = window.Bascula || {};

(function (App) {
  let trendChart = null;

  App.formatDateTime = function (iso) {
    const d = new Date(iso);
    return d.toLocaleString("es-CO", {
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit"
    });
  };

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  App.renderLiveMetrics = function (data) {
    const { els } = App;
    const w = Number(data.w || 0);
    els.weightValue.textContent = w.toFixed(2);
    els.bmiValue.textContent = data.bmi > 0 ? Number(data.bmi).toFixed(2) : "--";
    els.bmiCategory.textContent = App.classifyBmi(data.bmi);
    els.fatValue.textContent = data.fat > 0 ? `${Number(data.fat).toFixed(1)} %` : "-- %";
    els.waterValue.textContent = data.water > 0 ? `${Number(data.water).toFixed(1)} %` : "-- %";
    els.muscleValue.textContent = data.muscle > 0 ? `${Number(data.muscle).toFixed(1)} %` : "-- %";

    if (data.stable) {
      els.stabilityBadge.className = "badge badge-online";
      els.stabilityBadge.textContent = "Medición Estable ✓";
    } else if (w >= 1.5) {
      els.stabilityBadge.className = "badge badge-warning";
      els.stabilityBadge.textContent = "Estabilizando...";
    } else {
      els.stabilityBadge.className = "badge badge-neutral";
      els.stabilityBadge.textContent = "En cero / Esperando";
    }
  };

  App.renderHistory = function () {
    const { els } = App;
    const history = App.getMeasurements();
    els.historyCountBadge.textContent = `${history.length} registro${history.length === 1 ? "" : "s"}`;

    if (history.length === 0) {
      els.measurementsTableBody.innerHTML =
        `<tr><td colspan="6" class="empty-cell">Sin mediciones registradas aún.</td></tr>`;
    } else {
      const rows = [...history]
        .reverse()
        .map((m) => `
          <tr>
            <td>${App.formatDateTime(m.timestamp)}</td>
            <td><strong>${m.w.toFixed(2)} kg</strong></td>
            <td>${m.bmi.toFixed(1)}</td>
            <td>${m.fat.toFixed(1)}%</td>
            <td>${m.water.toFixed(1)}%</td>
            <td>${escapeHtml(m.source)}</td>
          </tr>
        `)
        .join("");
      els.measurementsTableBody.innerHTML = rows;
      App.state.currentMeasurement = history[history.length - 1];
    }

    const aiHistory = App.getAiHistory();
    els.aiHistoryCountBadge.textContent = `${aiHistory.length} reporte${aiHistory.length === 1 ? "" : "s"}`;

    if (aiHistory.length === 0) {
      els.aiHistoryList.innerHTML = `<p class="empty-cell">Sin reportes de IA guardados aún.</p>`;
    } else {
      els.aiHistoryList.innerHTML = [...aiHistory]
        .reverse()
        .map((item) => `
          <div class="ai-history-item">
            <header>
              <span>${App.formatDateTime(item.timestamp)} · ${item.weightKg.toFixed(2)} kg</span>
              <span>${escapeHtml(item.model)} (${item.latencySec}s)</span>
            </header>
            <p>${escapeHtml(item.text)}</p>
          </div>
        `)
        .join("");
    }
  };

  App.renderChart = function () {
    const canvas = document.getElementById("trendChart");
    if (!window.Chart || !canvas) return;

    const history = App.getMeasurements().slice(-20);
    const labels = history.map((m) => App.formatDateTime(m.timestamp));

    if (trendChart) {
      trendChart.destroy();
    }

    trendChart = new Chart(canvas, {
      type: "line",
      data: {
        labels,
        datasets: [
          {
            label: "Peso (kg)",
            data: history.map((m) => m.w),
            borderColor: "#38bdf8",
            backgroundColor: "rgba(56, 189, 248, 0.15)",
            tension: 0.25
          },
          {
            label: "% Grasa",
            data: history.map((m) => m.fat),
            borderColor: "#f59e0b",
            backgroundColor: "rgba(245, 158, 11, 0.12)",
            tension: 0.25
          },
          {
            label: "% Agua",
            data: history.map((m) => m.water),
            borderColor: "#22c55e",
            backgroundColor: "rgba(34, 197, 94, 0.12)",
            tension: 0.25
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { labels: { color: "#e2e8f0" } }
        },
        scales: {
          x: { ticks: { color: "#94a3b8" }, grid: { color: "rgba(148,163,184,0.12)" } },
          y: { ticks: { color: "#94a3b8" }, grid: { color: "rgba(148,163,184,0.12)" } }
        }
      }
    });
  };
})(window.Bascula);
