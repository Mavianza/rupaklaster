const assert = require('node:assert/strict');
const { test } = require('node:test');
const { parseCSV, cluster, repairEmpty, exportCSV } = require('../web/core.js');

const simple = 'id,x,y\na,0,0\nb,2,0\nc,10,10\nd,12,10\n';
const approx = (actual, expected) => assert.ok(Math.abs(actual - expected) <= 1e-10 * Math.max(1, Math.abs(expected)), actual + ' != ' + expected);

test('parse BOM, CRLF, quoted IDs, decimal and exponent', () => {
  const data = parseCSV('\uFEFFID,x,y\r\n"r,2",2.5,-1e2\r\n"a""1",.5,4.\r\n');
  assert.deepEqual(data, [{ id: 'a"1', x: .5, y: 4 }, { id: 'r,2', x: 2.5, y: -100 }]);
});

test('invalid CSV is rejected before clustering', () => {
  const bad = [
    '', 'id,x,y\n', 'name,x,y\na,1,2', 'id,x,y,z\na,1,2,9', 'id,x,y\n,2,3',
    'id,x,y\na,2,3\na,4,5', 'id,x,y\né,2,3\ne\u0301,4,5', 'id,x,y\n"a\nb",1,2',
    'id,x,y\n"a"oops,1,2', 'id,x,y\n"a,1,2', 'id,x,y\na,b,2', 'id,x,y\na,,1',
    'id,x,y\na,NaN,1', 'id,x,y\na,Infinity,1', 'id,x,y\na,1e-999,1',
    'id,x,y\na,1e10,1', 'id,x,y\na,1e-10,1', 'id,x,y\na,0x10,1',
    'id,x,y\na,1,3,4', 'id,x,y\n' + 'x'.repeat(262144) + ',1,2',
    'id,x,y\n' + Array.from({ length: 301 }, (_, i) => 'r' + i + ',1,2').join('\n'),
  ];
  for (const csv of bad) assert.throws(() => parseCSV(csv), Error);
  assert.equal(parseCSV('id,x,y\n' + Array.from({ length: 300 }, (_, i) => 'r' + i + ',1,2').join('\n')).length, 300);
});

test('known two-cluster solution, centroids, memberships and inertia', () => {
  const r = cluster(parseCSV(simple), 2, false);
  assert.equal(r.converged, true);
  assert.deepEqual(r.centers, [
    { x: 1, y: 0, count: 2, group: 1, initial: 'a' },
    { x: 11, y: 10, count: 2, group: 2, initial: 'd' },
  ]);
  assert.deepEqual(r.points.map(p => [p.id, p.group, p.distance]), [
    ['a', 1, 1], ['b', 1, 1], ['c', 2, 1], ['d', 2, 1],
  ]);
  assert.equal(r.inertia, 4);
  assert.equal(r.history.at(-1).moves, 0);
  assert.equal(r.history.at(-1).inertia, r.inertia);
});

test('deterministic seeds, ties and all results under row reordering', () => {
  const rows = ['a,0,0', 'b,0,2', 'c,2,0', 'd,2,2', 'e,1,1', 'f,1,1'];
  for (const standardized of [false, true]) {
    const a = parseCSV('id,x,y\n' + rows.join('\n'));
    const b = parseCSV('id,x,y\n' + [rows[5], rows[2], rows[1], rows[4], rows[0], rows[3]].join('\n'));
    const result = cluster(a, 3, standardized);
    assert.deepEqual(cluster(b, 3, standardized), result);
    assert.deepEqual(cluster([...a].reverse(), 3, standardized), result);
    assert.equal(exportCSV(cluster(b, 3, standardized)), exportCSV(result));
    assert.equal(result.centers[0].initial, 'a');
    assert.ok(result.centers.every(c => c.count > 0));
  }
});

test('one constant feature under Z-score has zero contribution', () => {
  const data = parseCSV('id,x,y\na,0,0.1\nb,2,0.1\nc,4,0.1');
  const raw = cluster(data, 1, false), std = cluster(data, 1, true);
  assert.equal(raw.inertia, 8);
  approx(std.inertia, 3);
  assert.equal(std.centers[0].y, .1);
  assert.deepEqual(std.constants, ['y']);
  assert.ok(std.points.every(p => Number.isFinite(p.distance)));
});

test('all duplicate coordinates are valid for k=1, never for k=2', () => {
  const rows = parseCSV('id,x,y\na,0.1,-0.2\nb,0.1,-0.2\nc,0.1,-0.2');
  for (const standardized of [true, false]) {
    const r = cluster(rows, 1, standardized);
    assert.equal(r.centers[0].count, 3);
    assert.equal(r.centers[0].x, .1);
    assert.equal(r.centers[0].y, -.2);
    assert.equal(r.inertia, 0);
    assert.deepEqual(r.constants, ['x', 'y']);
    assert.ok(r.converged);
    assert.throws(() => cluster(rows, 2, standardized), /titik berbeda/);
  }
});

test('invalid k or iteration limit does not produce an output', () => {
  const data = parseCSV(simple);
  for (const k of [-1, 0, 2.5, 5, 9, NaN, Infinity]) assert.throws(() => cluster(data, k, false), /Pilih k/);
  for (const limit of [0, -1, 121, 2.1]) assert.throws(() => cluster(data, 2, true, limit), /Batas iterasi/);
  assert.throws(() => cluster([], 1, false), /Pilih k/);
});

test('empty clusters are repaired deterministically without emptying donors', () => {
  const points = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: -4, y: 0 }, { x: 0, y: 1 }];
  const groups = [0, 0, 0, 0];
  const centers = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }];
  assert.equal(repairEmpty(points, centers, groups), 2);
  assert.deepEqual(groups, [0, 1, 2, 0]);
  const data = parseCSV('id,x,y\na,0,0\nb,0,0\nc,2,2\nd,2,2\ne,4,4');
  const r = cluster(data, 3, true);
  assert.deepEqual(r.centers.map(c => c.count).sort(), [1, 2, 2]);
  approx(r.inertia, 0);
});

test('iteration cap is propagated to result and CSV', () => {
  const r = cluster(parseCSV(simple), 2, false, 1);
  assert.equal(r.converged, false);
  assert.equal(r.history.length, 1);
  assert.ok(r.centers.every(c => c.count > 0));
  assert.match(exportCSV(r), /"batas_iterasi"/);
});

test('bounded inputs near numeric extremes stay finite', () => {
  const data = parseCSV('id,x,y\na,999999999.99,0.000000001\nb,1000000000,-0.000000001\nc,-1000000000,1000000000');
  for (const standardized of [true, false]) {
    const r = cluster(data, 2, standardized);
    assert.ok(Number.isFinite(r.inertia));
    assert.ok(r.converged);
    assert.ok(r.points.every(p => Number.isFinite(p.distance)));
    assert.ok(r.centers.every(c => Number.isFinite(c.x) && Number.isFinite(c.y)));
  }
});

test('multiple numeric datasets preserve centroid means, distances and total counts', () => {
  let state = 19;
  const draw = () => ((state = (Math.imul(1664525, state) + 1013904223) >>> 0) % 101) - 50;
  for (let round = 0; round < 15; round++) {
    const data = Array.from({ length: 30 }, (_, i) => ({ id: String(i).padStart(3, '0'), x: draw(), y: draw() }));
    const k = round % 8 + 1;
    const r = cluster(data, k, false);
    assert.deepEqual(cluster([...data].reverse(), k, false), r);
    assert.equal(r.centers.reduce((sum, c) => sum + c.count, 0), data.length);
    approx(r.inertia, r.points.reduce((sum, p) => sum + p.distance ** 2, 0));
    for (const c of r.centers) {
      const members = r.points.filter(p => p.group === c.group);
      assert.ok(members.length > 0);
      assert.equal(c.count, members.length);
      approx(c.x, members.reduce((sum, p) => sum + p.x, 0) / members.length);
      approx(c.y, members.reduce((sum, p) => sum + p.y, 0) / members.length);
      for (const p of members) {
        approx(p.distance, Math.hypot(p.x - c.x, p.y - c.y));
        if (r.converged) approx(p.distance, Math.min(...r.centers.map(center => Math.hypot(p.x - center.x, p.y - center.y))));
      }
    }
  }
});

test('CSV quotes IDs and prefixes formula-like IDs; numeric values stay numeric', () => {
  const r = cluster(parseCSV('id,x,y\n"=SUM(1,2)",-2,3\n"A""4",1,2\n@A,0,0\n+B,1,1\n-C,2,2'), 2, true);
  const csv = exportCSV(r);
  assert.equal(csv[0], '\uFEFF');
  assert.match(csv, /"'=SUM\(1,2\)","-2","3"/);
  assert.match(csv, /"A""4"/);
  for (const s of ["'@A", "'+B", "'-C"]) assert.ok(csv.includes('"' + s + '"'));
  assert.match(csv, /"z-score","konvergen"/);
});
