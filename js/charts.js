const PALETTE = ['#2f6fed', '#e0702b', '#2a9d8f', '#c9456b', '#7b61ff', '#8a8f00', '#d4a017', '#1f8fa8', '#b5651d', '#5c5c5c'];
export function datasetColors(i) { return PALETTE[i % PALETTE.length]; }

// "2026년 4월 2주차" → "4월 2주" (연도가 바뀌는 첫 눈금에만 "2026년 4월 2주")
export function shortWeekLabel(label, prevLabel) {
  const m = /^(\d{4})년 (\d+)월 (\d+)주차$/.exec(label || '');
  if (!m) return label;
  const pm = /^(\d{4})년/.exec(prevLabel || '');
  const showYear = !pm || pm[1] !== m[1];
  return `${showYear ? m[1] + '년 ' : ''}${m[2]}월 ${m[3]}주`;
}

function cssVar(name, fallback) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

// 주기 경계(월 초기화)마다 세로 점선과 "M월" 표시
const cycleDivider = {
  id: 'cycleDivider',
  afterDatasetsDraw(chart, _args, opts) {
    const marks = opts?.marks;
    if (!marks?.length) return;
    const { ctx, chartArea: a, scales: { x } } = chart;
    ctx.save();
    ctx.strokeStyle = opts.color; ctx.fillStyle = opts.color;
    ctx.setLineDash([4, 4]); ctx.lineWidth = 1;
    ctx.font = '11px system-ui, sans-serif'; ctx.textBaseline = 'top';
    for (const m of marks) {
      const px = (x.getPixelForValue(m.index - 1) + x.getPixelForValue(m.index)) / 2;
      ctx.beginPath(); ctx.moveTo(px, a.top); ctx.lineTo(px, a.bottom); ctx.stroke();
      ctx.fillText(m.label, px + 4, a.top + 2);
    }
    ctx.restore();
  },
};

// cycles: [{ index, label }] — 주어지면 그 지점에서 선을 끊는다(값이 초기화되는 지표용).
export function renderLineChart(canvas, series, { unit, colorOf, cycles = [] }) {
  if (canvas._chart) canvas._chart.destroy();
  const nf = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 2 });
  const muted = cssVar('--muted', '#6b7280');
  const grid = cssVar('--border', '#e3e6ea');
  const surface = cssVar('--surface', '#ffffff');
  const breakAt = new Set(cycles.map((c) => c.index));
  canvas._chart = new window.Chart(canvas, {
    type: 'line',
    plugins: [cycleDivider],
    data: {
      labels: series.labels,
      datasets: series.datasets.map((d, i) => {
        const color = (colorOf && colorOf.get(d.companyId)) || datasetColors(i);
        // 앞뒤 어느 쪽과도 선으로 이어지지 않는 점은 보이도록 점을 찍는다
        const linked = (a, b) => a >= 0 && b < d.data.length && d.data[a] != null && d.data[b] != null && !breakAt.has(b);
        const radius = (c) => (d.data[c.dataIndex] != null && !linked(c.dataIndex - 1, c.dataIndex) && !linked(c.dataIndex, c.dataIndex + 1) ? 3 : 0);
        return {
          label: d.label, data: d.data, borderColor: color, backgroundColor: color,
          // monotone: 급등 직후 소폭 증가 구간에서 곡선이 실제 값 위로 솟았다 내려와 감소처럼 보이지 않도록(오버슈트 방지)
          spanGaps: false, cubicInterpolationMode: 'monotone', borderWidth: 2,
          segment: { borderColor: (c) => (breakAt.has(c.p1DataIndex) ? 'transparent' : undefined) },
          pointRadius: radius, pointHoverRadius: 4, pointHitRadius: 12, pointBorderColor: surface, pointBorderWidth: 2,
        };
      }),
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      layout: { padding: { top: 4, right: 8 } },
      plugins: {
        cycleDivider: { marks: cycles, color: muted },
        title: { display: false },
        legend: {
          position: 'top', align: 'end',
          labels: { usePointStyle: true, pointStyle: 'circle', boxWidth: 7, boxHeight: 7, padding: 14, color: muted, font: { size: 12 } },
        },
        tooltip: {
          backgroundColor: cssVar('--text', '#1c2024'), titleFont: { weight: '600' }, padding: 10, boxPadding: 4, usePointStyle: true,
          callbacks: {
            label: (c) => ` ${c.dataset.label}  ${c.parsed.y == null ? '-' : nf.format(c.parsed.y) + ' ' + unit}`,
            title: (items) => {
              if (!items.length) return '';
              const i = items[0].dataIndex;
              return series.resets?.[i] ? `${series.labels[i]} (월 초기화)` : `${series.labels[i]} (${series.weekStarts[i]}~)`;
            },
          },
        },
      },
      scales: {
        x: {
          grid: { display: false }, border: { color: grid },
          ticks: { color: muted, font: { size: 11 }, maxRotation: 0, autoSkip: true, autoSkipPadding: 16,
            callback: (v, i) => {
              if (series.resets?.[i]) return series.labels[i];
              let p = i - 1;
              while (p >= 0 && series.resets?.[p]) p--;
              return shortWeekLabel(series.labels[i], p >= 0 ? series.labels[p] : null);
            } },
        },
        y: {
          // 최댓값 위로 여유를 둬 가장 높은 선이 차트 천장(및 "M월" 표시)에 붙지 않도록
          beginAtZero: true, grace: '12%', border: { display: false },
          grid: { color: grid, drawTicks: false },
          ticks: { color: muted, font: { size: 11 }, padding: 8, maxTicksLimit: 6, callback: (v) => `${nf.format(v)} ${unit}` },
        },
      },
    },
  });
  return canvas._chart;
}
