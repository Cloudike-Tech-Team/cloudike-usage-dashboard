import { weekLabel, addDays } from './week.js';

const num = (v) => (v == null || v === '' ? null : Number(v));

export function filterByWeeks(rows, weeks) {
  if (!weeks || !rows.length) return rows;
  const latest = rows.reduce((m, r) => (r.week_start > m ? r.week_start : m), rows[0].week_start);
  const cutoff = addDays(latest, -7 * (weeks - 1));
  return rows.filter((r) => r.week_start >= cutoff);
}

export function buildSeries(rows, companies, metric) {
  const weekStarts = [...new Set(rows.map((r) => r.week_start))].sort();
  const labelFor = new Map();
  for (const r of rows) {
    if (!labelFor.has(r.week_start) && r.week_label) labelFor.set(r.week_start, r.week_label);
  }
  const labels = weekStarts.map((w) => labelFor.get(w) || weekLabel(w));
  const datasets = companies.map((c) => {
    const byWeek = new Map(rows.filter((r) => r.company_id === c.company_id).map((r) => [r.week_start, num(r[metric])]));
    return { companyId: c.company_id, label: c.name, data: weekStarts.map((w) => (byWeek.has(w) ? byWeek.get(w) : null)) };
  });
  return { weekStarts, labels, datasets };
}

export function latestRowsByCompany(rows) {
  const m = new Map();
  for (const r of rows) {
    const cur = m.get(r.company_id);
    if (!cur || r.week_start > cur.week_start) m.set(r.company_id, r);
  }
  return m;
}

// 월 단위로 초기화되는 지표(트래픽)의 주기 시작점. 수집일(그 주 금요일)이 새 달에 들어간 주를 반환한다.
export function cycleStarts(weekStarts) {
  const monthOf = (w) => addDays(w, 4).slice(0, 7);
  const out = [];
  for (let i = 1; i < weekStarts.length; i++) {
    const m = monthOf(weekStarts[i]);
    if (m !== monthOf(weekStarts[i - 1])) out.push({ index: i, label: `${Number(m.slice(5))}월` });
  }
  return out;
}

// 월 누적 지표(트래픽)는 매월 1일 0에서 시작하므로, 각 달의 첫 수집 주 앞에 "M월 1일 = 0" 지점을 끼워 넣어
// 선이 0에서 출발하게 한다. 반환하는 cycles의 index는 끼워 넣은 0 지점(그 앞에서 선을 끊는다).
export function withCycleZeros(series) {
  const friday = (w) => addDays(w, 4);
  const breaks = new Set(cycleStarts(series.weekStarts).map((c) => c.index));
  const weekStarts = [], labels = [], resets = [], cycles = [];
  const datasets = series.datasets.map((d) => ({ ...d, data: [] }));
  series.weekStarts.forEach((w, i) => {
    const fri = friday(w);
    if (breaks.has(i) || (i === 0 && Number(fri.slice(8)) <= 7)) {
      const month = Number(fri.slice(5, 7));
      if (breaks.has(i)) cycles.push({ index: weekStarts.length, label: `${month}월` });
      weekStarts.push(`${fri.slice(0, 8)}01`); labels.push(`${month}월 1일`); resets.push(true);
      datasets.forEach((d, k) => d.data.push(series.datasets[k].data[i] == null ? null : 0));
    }
    weekStarts.push(w); labels.push(series.labels[i]); resets.push(false);
    datasets.forEach((d, k) => d.data.push(series.datasets[k].data[i]));
  });
  return { series: { weekStarts, labels, datasets, resets }, cycles };
}
