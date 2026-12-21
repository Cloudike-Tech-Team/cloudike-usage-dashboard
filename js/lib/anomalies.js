// 특이사항 판정: 주마다 트래픽·사용량이 급격히 줄어든 기업을 찾는다(증가는 보지 않는다).
import { addDays } from './week.js';

export const THRESHOLD = 0.5; // 기준보다 50% 이상 낮으면 급감
export const LOOKBACK = 4; // 트래픽 기준: 직전 4주 주간 트래픽 평균

export const MIN_DAYS = 3; // 월 첫 수집 주가 1일부터 이보다 짧으면(예: 1일 금요일 09:00 수집) 판단에서 뺀다
export const MIN_BASELINE = 3; // 직전 4주 중 값이 있는 주가 이만큼은 있어야 평균을 낸다

const DAY_MS = 86400000;
const KST_MS = 9 * 3600000;
const num = (v) => (v == null || v === '' ? null : Number(v));
// 수집 시각: collected_at, 없으면 그 주 금요일 09:00 KST(자동수집 시각)
const collectedMs = (r) => (r.collected_at ? Date.parse(r.collected_at) : Date.parse(`${addDays(r.week_start, 4)}T09:00:00+09:00`));
const kstDate = (ms) => new Date(ms + KST_MS).toISOString().slice(0, 10);

// 트래픽은 매월 1일 초기화되는 월 누적값이라 "7일 환산 주간 트래픽"(하루 평균 × 7)으로 바꿔 비교한다.
// - 수집일(KST)이 1~7일이면 그 달 첫 수집: 누적 ÷ (1일 00:00부터 수집 시각까지 일수). MIN_DAYS 미만이면 null.
// - 아니면 바로 앞 주 행과의 누적 차이 ÷ 두 수집 시각 사이 일수. 앞 주가 없거나 누적이 줄었으면(데이터 수정) null.
export function weeklyTraffic(companyRows) {
  const byWeek = new Map(companyRows.map((r) => [r.week_start, r]));
  const out = new Map();
  for (const [w, r] of byWeek) {
    const c = num(r.traffic_gb);
    let v = null;
    if (c != null) {
      const t = collectedMs(r);
      const d = kstDate(t);
      if (Number(d.slice(8)) <= 7) {
        const days = (t - Date.parse(`${d.slice(0, 8)}01T00:00:00+09:00`)) / DAY_MS;
        if (days >= MIN_DAYS) v = (c / days) * 7;
      } else {
        const pr = byWeek.get(addDays(w, -7));
        const p = pr ? num(pr.traffic_gb) : null;
        const days = pr ? (t - collectedMs(pr)) / DAY_MS : 0;
        if (p != null && c - p >= 0 && days > 0) v = ((c - p) / days) * 7;
      }
    }
    out.set(w, v);
  }
  return out;
}

const finding = (companyId, weekStart, kind, current, baseline) =>
  ({ companyId, weekStart, kind, current, baseline, change: current / baseline - 1 });

export function detectAnomalies(rows) {
  const byCompany = new Map();
  for (const r of rows) {
    if (!byCompany.has(r.company_id)) byCompany.set(r.company_id, []);
    byCompany.get(r.company_id).push(r);
  }
  const out = [];
  for (const [companyId, list] of byCompany) {
    const traffic = weeklyTraffic(list);
    const usage = new Map(list.map((r) => [r.week_start, num(r.usage_gb)]));
    for (const w of usage.keys()) {
      const t = traffic.get(w);
      if (t != null) {
        const prev = Array.from({ length: LOOKBACK }, (_, i) => traffic.get(addDays(w, -7 * (i + 1)))).filter((v) => v != null);
        if (prev.length >= MIN_BASELINE) {
          const avg = prev.reduce((a, b) => a + b, 0) / prev.length;
          if (avg > 0 && t <= avg * THRESHOLD) out.push(finding(companyId, w, 'traffic', t, avg));
        }
      }
      const u = usage.get(w);
      const p = usage.get(addDays(w, -7));
      if (u != null && p != null && p > 0 && u <= p * THRESHOLD) out.push(finding(companyId, w, 'usage', u, p));
    }
  }
  const kindOrder = { traffic: 0, usage: 1 };
  return out.sort((a, b) => (a.weekStart < b.weekStart ? 1 : a.weekStart > b.weekStart ? -1 : 0)
    || a.companyId - b.companyId || kindOrder[a.kind] - kindOrder[b.kind]);
}
