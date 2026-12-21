// 특이사항 판정: 주마다 트래픽·사용량이 급격히 줄어든 기업을 찾는다(증가는 보지 않는다).
import { addDays } from './week.js';

export const THRESHOLD = 0.5; // 기준보다 50% 이상 낮으면 급감
export const LOOKBACK = 4; // 트래픽 기준: 직전 4주 주간 트래픽 평균

const num = (v) => (v == null || v === '' ? null : Number(v));

// 트래픽은 매월 1일 초기화되는 월 누적값이라 주간 값으로 바꿔 비교한다.
// 그 주 수집일(금요일)이 1~7일이면 그 달 첫 수집 → 누적값 그대로, 아니면 바로 앞 주 누적과의 차이.
// 앞 주가 없거나 누적이 줄었으면(데이터 수정) 알 수 없음(null).
export function weeklyTraffic(companyRows) {
  const cum = new Map(companyRows.map((r) => [r.week_start, num(r.traffic_gb)]));
  const out = new Map();
  for (const [w, c] of cum) {
    let v = null;
    if (c != null) {
      if (Number(addDays(w, 4).slice(8)) <= 7) v = c;
      else {
        const p = cum.get(addDays(w, -7));
        if (p != null && c - p >= 0) v = c - p;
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
        const prev = Array.from({ length: LOOKBACK }, (_, i) => traffic.get(addDays(w, -7 * (i + 1))));
        if (prev.every((v) => v != null)) {
          const avg = prev.reduce((a, b) => a + b, 0) / LOOKBACK;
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
