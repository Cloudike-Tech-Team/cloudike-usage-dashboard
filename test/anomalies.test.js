import test from 'node:test';
import assert from 'node:assert/strict';
import { weeklyTraffic, detectAnomalies } from '../js/lib/anomalies.js';
import { addDays } from '../js/lib/week.js';

const DAY = 86400000;
const row = (company_id, week_start, traffic_gb, usage_gb = null, collected_at = null) => ({ company_id, week_start, traffic_gb, usage_gb, collected_at });
const fri9 = (w) => Date.parse(`${addDays(w, 4)}T09:00:00+09:00`); // 기본 수집 시각: 그 주 금요일 09:00 KST
const r2 = (x) => Math.round(x * 100) / 100;
const rounded = (fs) => fs.map((f) => ({ ...f, current: r2(f.current), baseline: r2(f.baseline), change: r2(f.change) }));

// 7일 환산 주간 트래픽이 주어진 값이 되도록 누적 행을 만든다(월 첫 수집 주는 1일부터 수집 시각까지의 일수로 환산).
function trafficRows(company_id, weekly, start = '2026-11-02') {
  let cum = 0;
  return weekly.map((t, i) => {
    const w = addDays(start, 7 * i);
    const fri = addDays(w, 4);
    if (Number(fri.slice(8)) <= 7) {
      cum = 0;
      cum += (t * (fri9(w) - Date.parse(`${fri.slice(0, 8)}01T00:00:00+09:00`)) / DAY) / 7;
    } else cum += t;
    return row(company_id, w, cum);
  });
}

test('weeklyTraffic: 7-day equivalent; month-start week is scaled by days since the 1st', () => {
  const m = weeklyTraffic([
    row(1, '2026-11-09', 250, null, '2026-11-13T00:00:00+09:00'), row(1, '2026-11-02', 100, null, '2026-11-06T00:00:00+09:00'),
    row(1, '2026-11-16', 200, null, '2026-11-20T00:00:00+09:00'),
    row(1, '2026-11-30', 60, null, '2026-12-04T00:00:00+09:00'), row(1, '2026-12-07', 90, null, '2026-12-11T00:00:00+09:00'),
  ]);
  assert.equal(m.get('2026-11-02'), 140); // 11/1~11/6 = 5일에 100 → 7일 140
  assert.equal(m.get('2026-11-09'), 150);
  assert.equal(m.get('2026-11-16'), null); // 월 중간 누적 감소(데이터 수정) → 없음
  assert.equal(m.get('2026-11-30'), 140); // 12/1~12/4 = 3일에 60 → 7일 140
  assert.equal(m.get('2026-12-07'), 30);
});

test('weeklyTraffic: month-start week shorter than 3 days is excluded', () => {
  // 2027-01-01(금) 09:00 수집 → 1월분 9시간뿐
  const m = weeklyTraffic([row(1, '2026-12-28', 4)]);
  assert.equal(m.get('2026-12-28'), null);
});

test('weeklyTraffic: gap mid-month or null cumulative gives null; strings are numbers', () => {
  const m = weeklyTraffic([row(1, '2026-11-09', '100'), row(1, '2026-11-23', 300), row(1, '2026-11-30', null)]);
  assert.equal(m.get('2026-11-09'), null); // 11/2 없음, 월 첫 주 아님
  assert.equal(m.get('2026-11-23'), null); // 11/16 없음
  assert.equal(m.get('2026-11-30'), null);
  assert.equal(r2(weeklyTraffic([row(1, '2026-11-02', '43')]).get('2026-11-02')), 56); // 5.375일에 43 → 7일 56
});

test('weeklyTraffic: a late (Thu 12/31) record of the previous month is not treated as month start', () => {
  const m = weeklyTraffic([
    row(1, '2026-12-21', 600, null, '2026-12-25T09:00:00+09:00'),
    row(1, '2026-12-28', 800, null, '2026-12-31T09:00:00+09:00'), // 금 1/1 휴일이라 목요일에 기록, 아직 12월 누적
  ]);
  assert.equal(m.get('2026-12-28'), 1400 / 6); // 6일에 200 → 7일 환산
});

test('detectAnomalies: steady daily traffic across month boundaries is never flagged', () => {
  // 하루 10GB 일정. 금요일이 1일인 2027-01-01 포함
  const rows = [];
  for (let w = '2026-10-05'; w <= '2027-03-29'; w = addDays(w, 7)) {
    const t = fri9(w);
    const d = new Date(t + 9 * 3600000).toISOString(); // KST 날짜
    const monthStart = Date.parse(`${d.slice(0, 8)}01T00:00:00+09:00`);
    rows.push(row(1, w, ((t - monthStart) / DAY) * 10));
  }
  assert.deepEqual(detectAnomalies(rows), []);
});

test('detectAnomalies flags traffic 50%+ below the previous 4-week average', () => {
  const out = rounded(detectAnomalies(trafficRows(1, [100, 100, 100, 100, 40])));
  assert.deepEqual(out, [{ companyId: 1, weekStart: '2026-11-30', kind: 'traffic', current: 40, baseline: 100, change: -0.6 }]);
});

test('detectAnomalies: traffic exactly at 50% is flagged, above is not', () => {
  assert.equal(detectAnomalies(trafficRows(1, [100, 100, 100, 100, 50])).length, 1);
  assert.equal(detectAnomalies(trafficRows(1, [100, 100, 100, 100, 60])).length, 0);
});

test('detectAnomalies: traffic baseline needs at least 3 of the previous 4 weeks', () => {
  const one = trafficRows(1, [100, 100, 100, 100, 40]);
  one[1].traffic_gb = null; // 11/9 없음 → 11/16 도 없음 → 2주만 남음
  assert.deepEqual(detectAnomalies(one), []);
  const short = trafficRows(1, [100, 100, 100, 100, 40]);
  short[3].traffic_gb = 0; // 11/23 누적 감소 → 그 주만 없음 → 3주 평균 100
  assert.equal(detectAnomalies(short).length, 1);
});

test('detectAnomalies: no traffic verdict when the average is 0', () => {
  assert.deepEqual(detectAnomalies(trafficRows(1, [0, 0, 0, 0, 0])), []);
});

test('detectAnomalies flags usage 50%+ below last week only', () => {
  const u = (w, v) => row(2, w, null, v);
  assert.deepEqual(detectAnomalies([u('2026-11-02', 1000), u('2026-11-09', 400)]),
    [{ companyId: 2, weekStart: '2026-11-09', kind: 'usage', current: 400, baseline: 1000, change: -0.6 }]);
  assert.deepEqual(detectAnomalies([u('2026-11-02', 1000), u('2026-11-09', 600)]), []);
  assert.deepEqual(detectAnomalies([u('2026-11-02', 0), u('2026-11-09', 0)]), []);
  assert.deepEqual(detectAnomalies([u('2026-11-02', 1000), u('2026-11-16', 100)]), []); // 지난주 행 없음
  assert.deepEqual(detectAnomalies([u('2026-11-02', 100), u('2026-11-09', 1000)]), []); // 증가
  assert.deepEqual(detectAnomalies([u('2026-11-02', 1000), u('2026-11-09', null)]), []);
});

test('detectAnomalies sorts newest week first, then company id, traffic before usage', () => {
  const a = trafficRows(3, [100, 100, 100, 100, 10]); // 11/30 트래픽 급감
  a[3].usage_gb = 1000; a[4].usage_gb = 100; // 11/30 사용량 급감
  const b = [row(1, '2026-11-23', null, 500), row(1, '2026-11-30', null, 100)]; // 11/30 사용량
  const c = [row(2, '2026-11-02', null, 500), row(2, '2026-11-09', null, 100)]; // 11/9 사용량
  const out = detectAnomalies([...c, ...a, ...b]).map((x) => `${x.weekStart} ${x.companyId} ${x.kind}`);
  assert.deepEqual(out, ['2026-11-30 1 usage', '2026-11-30 3 traffic', '2026-11-30 3 usage', '2026-11-09 2 usage']);
});
