import test from 'node:test';
import assert from 'node:assert/strict';
import { filterByWeeks, buildSeries, latestRowsByCompany, cycleStarts, withCycleZeros } from '../js/lib/series.js';

const rows = [
  { company_id: 1, week_start: '2026-09-28', week_label: '2026년 10월 1주차', usage_gb: 100, traffic_gb: 5 },
  { company_id: 1, week_start: '2026-10-05', week_label: '2026년 10월 2주차', usage_gb: '110.5', traffic_gb: null },
  { company_id: 2, week_start: '2026-10-05', week_label: '2026년 10월 2주차', usage_gb: 50, traffic_gb: 1 },
  { company_id: 2, week_start: '2026-10-12', week_label: '', usage_gb: 55, traffic_gb: 2 },
];
const companies = [{ company_id: 1, name: '가나다' }, { company_id: 2, name: '라마바' }];

test('buildSeries unions weeks, fills gaps with null, coerces numbers, falls back label', () => {
  const s = buildSeries(rows, companies, 'usage_gb');
  assert.deepEqual(s.weekStarts, ['2026-09-28', '2026-10-05', '2026-10-12']);
  assert.deepEqual(s.labels, ['2026년 10월 1주차', '2026년 10월 2주차', '2026년 10월 3주차']);
  assert.deepEqual(s.datasets[0], { companyId: 1, label: '가나다', data: [100, 110.5, null] });
  assert.deepEqual(s.datasets[1], { companyId: 2, label: '라마바', data: [null, 50, 55] });
  const t = buildSeries(rows, companies, 'traffic_gb');
  assert.deepEqual(t.datasets[0].data, [5, null, null]);
});

test('filterByWeeks keeps the latest N weeks relative to the newest row', () => {
  assert.equal(filterByWeeks(rows, 2).length, 3);
  assert.deepEqual(filterByWeeks(rows, 1).map((r) => r.week_start), ['2026-10-12']);
  assert.equal(filterByWeeks(rows, null).length, 4);
  assert.deepEqual(filterByWeeks([], 12), []);
});

test('latestRowsByCompany picks the newest week per company', () => {
  const m = latestRowsByCompany(rows);
  assert.equal(m.get(1).week_start, '2026-10-05');
  assert.equal(m.get(2).week_start, '2026-10-12');
});

test('cycleStarts marks weeks whose Friday collection falls in a new month', () => {
  // 11/23(금 11/27) · 11/30(금 12/4: 새 달) · 12/7 · 12/28(금 1/1: 새 달)
  assert.deepEqual(cycleStarts(['2026-11-23', '2026-11-30', '2026-12-07', '2026-12-28']),
    [{ index: 1, label: '12월' }, { index: 3, label: '1월' }]);
  // 1일이 토요일이면 그 주 금요일은 지난달 → 다음 주부터 새 주기
  assert.deepEqual(cycleStarts(['2026-07-27', '2026-08-03']), [{ index: 1, label: '8월' }]);
  assert.deepEqual(cycleStarts([]), []);
  assert.deepEqual(cycleStarts(['2026-12-07']), []);
});

test('withCycleZeros inserts a month-start 0 point before each new month (and at a first-week start)', () => {
  // 11/2(금 11/6: 11월 첫 수집) · 11/9 · 11/30(금 12/4: 새 달)
  const s = { weekStarts: ['2026-11-02', '2026-11-09', '2026-11-30'], labels: ['a', 'b', 'c'],
    datasets: [{ companyId: 1, label: 'A', data: [1000, 1500, 300] }, { companyId: 2, label: 'B', data: [5, 8, null] }] };
  const { series, cycles } = withCycleZeros(s);
  assert.deepEqual(series.weekStarts, ['2026-11-01', '2026-11-02', '2026-11-09', '2026-12-01', '2026-11-30']);
  assert.deepEqual(series.labels, ['11월 1일', 'a', 'b', '12월 1일', 'c']);
  assert.deepEqual(series.resets, [true, false, false, true, false]);
  assert.deepEqual(series.datasets[0].data, [0, 1000, 1500, 0, 300]);
  assert.deepEqual(series.datasets[1].data, [0, 5, 8, null, null]);
  assert.deepEqual(cycles, [{ index: 3, label: '12월' }]);
  // 범위가 달 중간에서 시작하면 앞에 0을 넣지 않는다(그 달 1일이 범위 밖)
  assert.equal(withCycleZeros({ weekStarts: ['2026-11-16'], labels: ['x'], datasets: [] }).series.labels.length, 1);
});
