const sourceNames = ['brightsky', 'meteoblue', 'openweathermap', 'bergfex', 'wetterzentrale', 'wunderground'];

const sourceLabels = {
  brightsky: 'BrightSky',
  meteoblue: 'Meteoblue',
  openweathermap: 'OpenWeatherMap',
  bergfex: 'Bergfex',
  wetterzentrale: 'Wetterzentrale',
  wunderground: 'Wunderground',
  polymarket: 'Polymarket',
};

let currentState = null;
let intervals = {};
let logChart = null;
let logDay = 'today';     // 'today' | 'tomorrow'

const LOG_COLORS = {
  brightsky:      { border: '#3b82f6', bg: 'rgba(59,130,246,0.08)' },
  meteoblue:      { border: '#10b981', bg: 'rgba(16,185,129,0.08)' },
  openweathermap: { border: '#f59e0b', bg: 'rgba(245,158,11,0.08)' },
  bergfex:        { border: '#ef4444', bg: 'rgba(239,68,68,0.08)'  },
  wetterzentrale: { border: '#8b5cf6', bg: 'rgba(139,92,246,0.08)' },
  wunderground:   { border: '#06b6d4', bg: 'rgba(6,182,212,0.08)'  },
};

function getTodayStr() {
  return new Date().toISOString().substring(0, 10);
}

function getTomorrowStr() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toISOString().substring(0, 10);
}

const GERMAN_MONTHS = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni',
  'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
];

function formatDate(dateStr) {
  if (!dateStr) return '--';
  const [y, m, d] = dateStr.split('-').map(Number);
  return `${d}. ${GERMAN_MONTHS[m - 1]} ${y}`;
}

function formatTime(isoStr) {
  if (!isoStr) return '--';
  const d = new Date(isoStr);
  return d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function renderCard(dayKey, prefix) {
  const data = currentState?.computed?.[dayKey];
  if (!data) return;

  document.getElementById(`date-${prefix}`).textContent = `(${formatDate(dayKey)})`;

  if (data.mean !== null) {
    document.getElementById(`temp-${prefix}`).textContent = data.mean.toFixed(1);
  } else {
    document.getElementById(`temp-${prefix}`).textContent = '--';
  }

  // Confidence interval bar
  if (data.ci95 && data.samples.length > 0) {
    const allVals = [...data.samples, data.ci95.low, data.ci95.high];
    const min = Math.min(...allVals) - 1;
    const max = Math.max(...allVals) + 1;
    const range = max - min;

    const barContainer = document.getElementById(`ci-bar-${prefix}`);
    const leftPct = ((data.ci95.low - min) / range) * 100;
    const widthPct = ((data.ci95.high - data.ci95.low) / range) * 100;
    barContainer.style.left = `${leftPct}%`;
    barContainer.style.width = `${widthPct}%`;

    // Dots for each source
    const dotsContainer = document.getElementById(`ci-dots-${prefix}`);
    dotsContainer.innerHTML = '';
    for (const detail of data.sourceDetails) {
      if (detail.status !== 'ok' || detail.maxTemp === null) continue;
      const pos = ((detail.maxTemp - min) / range) * 100;
      const dot = document.createElement('div');
      dot.className = 'ci-dot';
      dot.style.left = `${pos}%`;
      dot.dataset.label = `${sourceLabels[detail.name] || detail.name}: ${detail.maxTemp.toFixed(1)}°C`;
      dotsContainer.appendChild(dot);
    }

    document.getElementById(`ci-range-${prefix}`).textContent =
      `${data.ci95.low.toFixed(1)}°C — ${data.ci95.high.toFixed(1)}°C (95% Konfidenzintervall)`;
  } else {
    document.getElementById(`ci-range-${prefix}`).textContent = 'Nicht genug Daten';
    document.getElementById(`ci-bar-${prefix}`).style.width = '0';
    document.getElementById(`ci-dots-${prefix}`).innerHTML = '';
  }

  // Confidence label
  const labelEl = document.getElementById(`confidence-${prefix}`);
  labelEl.className = `confidence-label ${data.confidence}`;
  const labels = { high: 'Hohe Konfidenz', moderate: 'Mittlere Konfidenz', low: 'Niedrige Konfidenz', none: 'Keine Daten' };
  labelEl.textContent = labels[data.confidence] || data.confidence;

  // Statement
  const stmtEl = document.getElementById(`statement-${prefix}`);
  if (data.mean !== null && data.ci95) {
    const dayLabel = prefix === 'today' ? 'heute' : 'morgen';
    if (data.confidence === 'high') {
      stmtEl.textContent = `Mit hoher Wahrscheinlichkeit liegt die Maximaltemperatur ${dayLabel} bei ${data.mean.toFixed(1)}°C (zwischen ${data.ci95.low.toFixed(1)}°C und ${data.ci95.high.toFixed(1)}°C).`;
    } else if (data.confidence === 'moderate') {
      stmtEl.textContent = `Die Maximaltemperatur ${dayLabel} liegt voraussichtlich bei ${data.mean.toFixed(1)}°C (${data.ci95.low.toFixed(1)}°C — ${data.ci95.high.toFixed(1)}°C). Mittlere Konfidenz.`;
    } else {
      stmtEl.textContent = `Vorläufige Schätzung: ${data.mean.toFixed(1)}°C. Wenige Quellen verfügbar.`;
    }
  } else {
    stmtEl.textContent = '';
  }
}

function renderSources() {
  const tbody = document.getElementById('sources-body');
  const today = getTodayStr();
  const tomorrow = getTomorrowStr();

  tbody.innerHTML = '';
  for (const name of sourceNames) {
    const src = currentState?.sources?.[name];
    const tr = document.createElement('tr');

    const statusClass = src ? src.status : 'pending';
    const statusText = src ? (src.status === 'ok' ? 'OK' : src.error || 'Fehler') : 'Ausstehend';

    const todayTemp = src?.status === 'ok' && src.forecasts?.[today]?.maxTemp != null
      ? src.forecasts[today].maxTemp.toFixed(1) + '°C'
      : '--';
    const tomorrowTemp = src?.status === 'ok' && src.forecasts?.[tomorrow]?.maxTemp != null
      ? src.forecasts[tomorrow].maxTemp.toFixed(1) + '°C'
      : '--';

    const intervalVal = intervals[name] || '';

    tr.innerHTML = `
      <td><strong>${sourceLabels[name]}</strong></td>
      <td>${todayTemp}</td>
      <td>${tomorrowTemp}</td>
      <td><span class="status-dot ${statusClass}"></span>${statusText}</td>
      <td>${formatTime(src?.fetchedAt)}</td>
      <td><input class="interval-input" type="number" min="1000" step="1000"
           value="${intervalVal}" data-source="${name}"
           onchange="updateInterval(this)"></td>
      <td><button class="btn-refresh" onclick="refreshSource('${name}')">Refresh</button></td>
    `;
    tbody.appendChild(tr);
  }
}

function renderPolymarket() {
  const polyData = currentState?.sources?.polymarket;
  if (!polyData || polyData.status !== 'ok') return;

  const today = getTodayStr();
  const tomorrow = getTomorrowStr();

  renderPolyTable(polyData.forecasts[today], 'today');
  renderPolyTable(polyData.forecasts[tomorrow], 'tomorrow');
}

function renderPolyTable(data, prefix) {
  const tbody = document.getElementById(`poly-body-${prefix}`);
  const dateEl = document.getElementById(`poly-date-${prefix}`);
  const volumeEl = document.getElementById(`poly-volume-${prefix}`);

  if (!data || !data.outcomes) {
    tbody.innerHTML = '<tr><td colspan="4">Keine Daten</td></tr>';
    return;
  }

  dateEl.textContent = `(${formatDate(data.date)})`;
  volumeEl.textContent = data.totalVolume
    ? `Volumen: $${parseFloat(data.totalVolume).toLocaleString('en-US', { maximumFractionDigits: 0 })}`
    : '';

  tbody.innerHTML = '';
  const maxYes = Math.max(...data.outcomes.map(o => o.yes));

  for (const o of data.outcomes) {
    const tr = document.createElement('tr');
    const isHighlight = o.yes === maxYes;
    if (isHighlight) tr.className = 'poly-row-highlight';

    const yesPct = (o.yes * 100).toFixed(1);
    const noPct = (o.no * 100).toFixed(1);
    const barWidth = Math.max(o.yes / maxYes * 100, 2);

    tr.innerHTML = `
      <td>${o.label}</td>
      <td class="poly-yes">${yesPct}%</td>
      <td class="poly-no">${noPct}%</td>
      <td><div class="poly-bar-bg"><div class="poly-bar-fill ${isHighlight ? 'green' : 'blue'}" style="width: ${barWidth}%"></div></div></td>
    `;
    tbody.appendChild(tr);
  }
}

// ── Log Chart ──────────────────────────────────────────────────────────────

function switchLogDay(day) {
  logDay = day;
  document.getElementById('btn-log-today').classList.toggle('active', day === 'today');
  document.getElementById('btn-log-tomorrow').classList.toggle('active', day === 'tomorrow');
  renderLogChart();
}

function renderLogChart() {
  if (!currentState?.log) return;

  // dateStr = which forecast day's data to show (today or tomorrow)
  const dateStr = logDay === 'today' ? getTodayStr() : getTomorrowStr();
  const dayLog = currentState.log[dateStr] || {};

  const isDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const gridColor = isDark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.07)';
  const textColor = isDark ? '#94a3b8' : '#6b7280';

  // Fixed 24h X-axis: one label every 15 minutes = 97 points (00:00 .. 24:00)
  const todayDate = getTodayStr(); // always use today's calendar date for X-axis
  const fixedLabels = [];
  const fixedTimestamps = []; // ms timestamps for matching data points
  for (let m = 0; m <= 24 * 60; m += 15) {
    const hh = Math.floor(m / 60).toString().padStart(2, '0');
    const mm = (m % 60).toString().padStart(2, '0');
    fixedLabels.push(`${hh}:${mm}`);
    // Create a reference timestamp for this slot (today's date + this time)
    fixedTimestamps.push(new Date(`${todayDate}T${hh}:${mm}:00`).getTime());
  }

  // Helper: find the closest fixed slot index for a given timestamp (only today's data)
  function slotIndex(isoStr) {
    const d = new Date(isoStr);
    // Only include data points from today's calendar date
    const dateOnly = d.toISOString().substring(0, 10);
    if (dateOnly !== todayDate) return -1;
    const minuteOfDay = d.getHours() * 60 + d.getMinutes();
    return Math.round(minuteOfDay / 15); // snap to nearest 15-min slot
  }

  const datasets = Object.entries(dayLog).map(([srcName, entries]) => {
    const color = LOG_COLORS[srcName] || { border: '#aaa', bg: 'rgba(170,170,170,0.1)' };
    const data = new Array(fixedLabels.length).fill(null);

    for (const e of entries) {
      const idx = slotIndex(e.fetchedAt);
      if (idx >= 0 && idx < data.length) {
        data[idx] = e.maxTemp; // last value wins if multiple in same slot
      }
    }

    return {
      label: sourceLabels[srcName] || srcName,
      data,
      borderColor: color.border,
      backgroundColor: color.bg,
      borderWidth: 2,
      pointRadius: 3,
      pointHoverRadius: 5,
      tension: 0.2,
      spanGaps: true,
      fill: false,
    };
  });

  // Compute Y-axis bounds: min - 1°C, max + 1°C
  const allValues = datasets.flatMap(ds => ds.data.filter(v => v !== null));
  const yMin = allValues.length > 0 ? Math.floor(Math.min(...allValues)) - 1 : undefined;
  const yMax = allValues.length > 0 ? Math.ceil(Math.max(...allValues)) + 1 : undefined;

  const ctx = document.getElementById('logChart').getContext('2d');

  if (logChart) { logChart.destroy(); logChart = null; }

  logChart = new Chart(ctx, {
    type: 'line',
    data: { labels: fixedLabels, datasets },
    options: {
      responsive: true,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          position: 'top',
          labels: { color: textColor, boxWidth: 12, padding: 16, font: { size: 12 } },
        },
        tooltip: {
          callbacks: {
            label: ctx => ctx.parsed.y !== null
              ? `${ctx.dataset.label}: ${ctx.parsed.y.toFixed(1)}°C`
              : null,
            title: items => items[0]?.label ?? '',
          },
        },
      },
      scales: {
        x: {
          ticks: {
            color: textColor,
            maxRotation: 0,
            autoSkip: true,
            maxTicksLimit: 24,
          },
          grid: { color: gridColor },
          title: { display: true, text: 'Uhrzeit', color: textColor, font: { size: 11 } },
        },
        y: {
          suggestedMin: yMin,
          suggestedMax: yMax,
          ticks: { color: textColor, callback: v => `${v}°C` },
          grid: { color: gridColor },
          title: { display: true, text: 'Prognose Max-Temp (°C)', color: textColor, font: { size: 11 } },
        },
      },
    },
  });
}

function render() {
  if (!currentState) return;

  document.getElementById('last-updated').textContent = formatTime(currentState.lastUpdated);

  const today = getTodayStr();
  const tomorrow = getTomorrowStr();

  renderCard(today, 'today');
  renderCard(tomorrow, 'tomorrow');
  renderSources();
  renderPolymarket();

  // Only re-render the chart when log data actually changed
  const newLogJson = JSON.stringify(currentState.log || {});
  if (newLogJson !== render._lastLogJson) {
    render._lastLogJson = newLogJson;
    renderLogChart();
  }
}

async function updateInterval(input) {
  const source = input.dataset.source;
  const ms = parseInt(input.value, 10);
  if (!ms || ms < 1000) return;

  try {
    await fetch('/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source, pollIntervalMs: ms }),
    });
    intervals[source] = ms;
  } catch (e) {
    console.error('Failed to update interval:', e);
  }
}

async function refreshSource(name) {
  try {
    await fetch(`/api/sources/${name}/refresh`, { method: 'POST' });
  } catch (e) {
    console.error('Failed to refresh:', e);
  }
}

// Load intervals
async function loadIntervals() {
  try {
    const res = await fetch('/api/intervals');
    intervals = await res.json();
  } catch (e) {
    console.error('Failed to load intervals:', e);
  }
}

// SSE connection with reconnect
function connectSSE() {
  const es = new EventSource('/api/events');

  es.onmessage = (event) => {
    try {
      currentState = JSON.parse(event.data);
      render();
    } catch (e) {
      console.error('Failed to parse SSE data:', e);
    }
  };

  es.onerror = () => {
    es.close();
    setTimeout(connectSSE, 3000);
  };
}

// Init
loadIntervals().then(() => {
  connectSSE();
});
