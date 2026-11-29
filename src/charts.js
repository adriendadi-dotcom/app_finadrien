import { Chart, LineController, BarController, LineElement, PointElement, BarElement, LinearScale, CategoryScale,
  Filler, Tooltip, Legend } from 'chart.js';
import { eur, monthFR, dateFR, esc } from './ui.js';

Chart.register(LineController, BarController, LineElement, PointElement, BarElement, LinearScale, CategoryScale, Filler, Tooltip, Legend);
Chart.defaults.font.family = getComputedStyle(document.documentElement).getPropertyValue('--font') || 'system-ui';
Chart.defaults.color = '#5f6b7a';

const charts = new Map();
function mount(canvas, cfg) {
  charts.get(canvas.id)?.destroy();
  const c = new Chart(canvas, cfg);
  charts.set(canvas.id, c);
  return c;
}

const euroTick = v => eur(v).replace(' €', '') + ' €';

// Courbe d'évolution : trait plein + point = relevé saisi ; pointillé sans point = lissé (pas de saisie).
export function evolutionChart(canvas, series, { stacks = null } = {}) {
  const labels = series.points.map(p => monthFR(p.month));
  const kinds = series.points.map(p => p.kind);
  const dashed = ctx => (kinds[ctx.p1DataIndex] === 'interp' || kinds[ctx.p0DataIndex] === 'interp') ? [5, 4] : undefined;
  const datasets = [];
  if (stacks) {
    for (const s of stacks) datasets.push({
      label: s.label, data: s.data, backgroundColor: s.color + 'cc', borderColor: s.color, borderWidth: 1,
      fill: true, stack: 'a', pointRadius: 0, tension: 0.15, segment: { borderDash: dashed },
    });
  }
  datasets.push({
    label: 'Patrimoine net', data: series.points.map(p => p.net), borderColor: '#1b2a41', borderWidth: 2.5,
    backgroundColor: '#1b2a41', fill: false, tension: 0.15, stack: 'total',
    pointRadius: series.points.map(p => p.kind === 'actual' ? 3.5 : 0), pointHoverRadius: 5,
    segment: { borderDash: dashed, borderColor: ctx => dashed(ctx) ? '#8a96a8' : '#1b2a41' },
  });
  return mount(canvas, {
    type: 'line', data: { labels, datasets },
    options: {
      responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      scales: { y: { stacked: !!stacks, ticks: { callback: euroTick } }, x: { ticks: { maxRotation: 0, autoSkipPadding: 18 } } },
      plugins: {
        legend: { display: !!stacks, position: 'bottom', labels: { boxWidth: 12 } },
        tooltip: {
          callbacks: {
            title: items => {
              const p = series.points[items[0].dataIndex];
              return `${monthFR(p.month)} — ${p.kind === 'actual' ? 'relevé du ' + dateFR(p.date) : 'pas de relevé (valeur lissée)'}`;
            },
            label: it => `${it.dataset.label} : ${eur(it.parsed.y)}`,
            footer: items => { const c = series.points[items[0].dataIndex].comment; return c ? c.slice(0, 120) : ''; },
          },
        },
      },
    },
  });
}

export function allocChart(canvas, rows) {
  return mount(canvas, {
    type: 'bar',
    data: {
      labels: rows.map(r => r.label),
      datasets: [
        { label: 'Réel', data: rows.map(r => r.pct), backgroundColor: rows.map(r => r.color) },
        { label: 'Cible', data: rows.map(r => r.target), backgroundColor: '#d5dbe3' },
      ],
    },
    options: {
      indexAxis: 'y', responsive: true, maintainAspectRatio: false,
      scales: { x: { ticks: { callback: v => v + ' %' } } },
      plugins: { legend: { position: 'bottom' }, tooltip: { callbacks: { label: it => `${it.dataset.label} : ${it.parsed.x.toFixed(1)} %` } } },
    },
  });
}

export function perfChart(canvas, perf) {
  const s = perf.series;
  return mount(canvas, {
    type: 'line',
    data: {
      labels: s.map(p => dateFR(p.date)),
      datasets: [
        { label: 'Valeur', data: s.map(p => p.value), borderColor: '#1b2a41', backgroundColor: '#1b2a4122', fill: true, tension: 0.15, pointRadius: 2, yAxisID: 'y' },
        { label: 'Capital investi (valeur de départ + apports nets)', data: s.map(p => perf.startValue + p.flows), borderColor: '#e67e22', borderDash: [6, 4], pointRadius: 0, tension: 0, yAxisID: 'y' },
        { label: 'Indice de performance (base 100)', data: s.map(p => p.index), borderColor: '#27ae60', pointRadius: 0, tension: 0.15, yAxisID: 'y2' },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      scales: {
        y: { ticks: { callback: euroTick } },
        y2: { position: 'right', grid: { display: false }, ticks: { callback: v => v.toFixed(0) } },
        x: { ticks: { maxRotation: 0, autoSkipPadding: 18 } },
      },
      plugins: { legend: { position: 'bottom', labels: { boxWidth: 12 } },
        tooltip: { callbacks: { label: it => it.dataset.yAxisID === 'y2' ? `${it.dataset.label} : ${it.parsed.y.toFixed(1)}` : `${esc(it.dataset.label)} : ${eur(it.parsed.y)}` } } },
    },
  });
}
