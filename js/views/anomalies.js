import { el, toast, mapDbError, option } from '../ui.js';
import { detectAnomalies, LOOKBACK, THRESHOLD } from '../lib/anomalies.js';
import { formatGb } from '../lib/units.js';
import { weekLabel, weekRangeText, addDays } from '../lib/week.js';
import { datasetColors } from '../charts.js';

const PERIODS = [[12, '최근 12주'], [26, '최근 26주'], [52, '최근 52주'], [0, '전체']];
const KIND = { traffic: '트래픽 급감', usage: '사용량 급감' };
const state = { weeks: 26 };
const pct = (x) => `${Math.round(x * 100)}%`;

export async function mount(root, ctx) {
  const companies = await ctx.companies();
  const nameOf = new Map(companies.map((c) => [c.company_id, c.name]));
  const colorOf = new Map(companies.map((c, i) => [c.company_id, datasetColors(i)]));
  let loaded = false, latest = '', findings = [], labelOf = new Map();

  const periodSel = el('select', { onChange: (e) => { state.weeks = Number(e.target.value); render(); } },
    ...PERIODS.map(([w, t]) => option(String(w), t, w === state.weeks)));
  const list = el('div', { class: 'anomaly-list' }, el('p', { class: 'muted', text: '불러오는 중…' }));
  root.replaceChildren(
    el('div', { class: 'page-head' },
      el('div', {},
        el('h2', { text: '특이사항' }),
        el('p', { class: 'hint', text: `트래픽: 그 주 사용분(7일 환산)이 직전 ${LOOKBACK}주 평균보다 ${pct(THRESHOLD)} 이상 낮음 · 사용량: 지난주보다 ${pct(THRESHOLD)} 이상 감소` })),
      el('label', { class: 'period' }, '기간', periodSel)),
    list,
  );

  const { data, error } = await ctx.db.listWeekly();
  if (error) { list.replaceChildren(el('p', { class: 'muted', text: '데이터를 불러오지 못했습니다' })); return toast(mapDbError(error), 'error'); }
  const rows = data || [];
  labelOf = new Map(rows.filter((r) => r.week_label).map((r) => [r.week_start, r.week_label]));
  latest = rows.reduce((m, r) => (r.week_start > m ? r.week_start : m), '');
  findings = detectAnomalies(rows); // 기간 밖 이전 주도 기준으로 쓰도록 전체 데이터로 판정
  loaded = true;

  function render() {
    if (!loaded) return; // 불러오기 전·실패 후 기간 변경은 무시(불러오면 그때 그린다)
    const cutoff = state.weeks && latest ? addDays(latest, -7 * (state.weeks - 1)) : '';
    const shown = findings.filter((f) => f.weekStart >= cutoff);
    if (!shown.length) return list.replaceChildren(el('p', { class: 'muted', text: '이 기간에 특이사항이 없습니다' }));
    const groups = new Map();
    for (const f of shown) {
      if (!groups.has(f.weekStart)) groups.set(f.weekStart, []);
      groups.get(f.weekStart).push(f);
    }
    list.replaceChildren(...[...groups].map(([w, items]) => el('section', { class: 'anomaly-week' },
      el('h3', {},
        `${labelOf.get(w) || weekLabel(w)} (${weekRangeText(w)})`,
        w === latest ? el('span', { class: 'badge warn', text: '최신' }) : null),
      ...items.map(itemRow))));
  }

  function itemRow(f) {
    const traffic = f.kind === 'traffic';
    const base = traffic ? `직전 ${LOOKBACK}주 평균` : '지난주';
    return el('div', { class: `anomaly-row ${f.kind}` },
      el('span', { class: 'who' },
        el('span', { class: 'dot', style: `--c:${colorOf.get(f.companyId) || 'var(--muted)'}` }),
        nameOf.get(f.companyId) || `#${f.companyId}`),
      el('span', { class: `badge ${traffic ? 'bad' : 'usage'}`, text: KIND[f.kind] }),
      el('span', { class: 'nums', text: `이번 주 ${formatGb(f.current)} / ${base} ${formatGb(f.baseline)}${traffic ? ' (7일 환산)' : ''}` }),
      el('b', { class: 'change', text: `${Math.round(f.change * 100)}%` }));
  }

  render();
}
