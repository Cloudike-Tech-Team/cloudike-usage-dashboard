import test from 'node:test';
import assert from 'node:assert/strict';
import { weeklyTraffic, detectAnomalies } from '../js/lib/anomalies.js';
import { addDays } from '../js/lib/week.js';

const row = (company_id, week_start, traffic_gb, usage_gb = null) => ({ company_id, week_start, traffic_gb, usage_gb });

// 주간 트래픽 값이 주어지도록 누적 행을 만든다. 11월 첫 수집 주(11/2, 금 11/6)부터 시작해 한 달 안에 머문다.
function trafficRows(company_id, weekly, start = '2026-11-02') {
  let cum = 0;
  return weekly.map((t, i) => {
    const w = addDays(start, 7 * i);
    if (Number(addDays(w, 4).slice(8)) <= 7) cum = 0; // 새 달 첫 수집 주에 초기화
    cum += t;
    return row(company_id, w, cum);
  });
}

test('weeklyTraffic: month-start week is its cumulative value, others are differences', () => {
  const m = weeklyTraffic([
    row(1, '2026-11-09', 250), row(1, '2026-11-02', 100), row(1, '2026-11-16', 200),
    row(1, '2026-11-30', 40), row(1, '2026-12-07', 90),
  ]);
  assert.equal(m.get('2026-11-02'), 100); // 금 11/6: 월 첫 수집
  assert.equal(m.get('2026-11-09'), 150);
  assert.equal(m.get('2026-11-16'), null); // 월 중간 누적 감소(데이터 수정) → 없음
  assert.equal(m.get('2026-11-30'), 40); // 금 12/4: 새 달
  assert.equal(m.get('2026-12-07'), 50);
});

test('weeklyTraffic: gap mid-month or null cumulative gives null; strings are numbers', () => {
  const m = weeklyTraffic([row(1, '2026-11-02', '100'), row(1, '2026-11-16', 300), row(1, '2026-11-23', null)]);
  assert.equal(m.get('2026-11-02'), 100);
  assert.equal(m.get('2026-11-16'), null); // 11/9 없음
  assert.equal(m.get('2026-11-23'), null);
});

test('detectAnomalies flags traffic 50%+ below the previous 4-week average', () => {
  const out = detectAnomalies(trafficRows(1, [100, 100, 100, 100, 40]));
  assert.deepEqual(out, [{ companyId: 1, weekStart: '2026-11-30', kind: 'traffic', current: 40, baseline: 100, change: -0.6 }]);
});

test('detectAnomalies: traffic exactly at 50% is flagged, above is not', () => {
  // 11/30 주는 새 달이라 누적=주간이 되도록 직접 만든다
  const base = trafficRows(1, [100, 100, 100, 100]);
  assert.equal(detectAnomalies([...base, row(1, '2026-11-30', 50)]).length, 1);
  assert.equal(detectAnomalies([...base, row(1, '2026-11-30', 60)]).length, 0);
});

test('detectAnomalies: no traffic verdict when any of the previous 4 weekly values is missing', () => {
  const rows = trafficRows(1, [100, 100, 100, 100, 40]);
  rows[1].traffic_gb = null; // 11/9 주간 값 없음, 11/16 도 앞 주 누적이 없어 없음
  assert.deepEqual(detectAnomalies(rows), []);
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
