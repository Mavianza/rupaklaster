"use strict";
var RupaKlaster;
(function (RupaKlaster) {
    RupaKlaster.maxSamples = 300;
    RupaKlaster.maxBytes = 256 * 1024;
    const compareIds = (a, b) => a.id < b.id ? -1 : Number(a.id > b.id);
    function csvRows(input) {
        if (new TextEncoder().encode(input).length > RupaKlaster.maxBytes)
            throw new Error('CSV maksimal 256 KiB.');
        const content = input.replace(/^\uFEFF/, '');
        const rows = [];
        let cells = [];
        let value = '';
        let quoted = false;
        let sealed = false;
        function cell() {
            cells.push(value);
            value = '';
            sealed = false;
        }
        function row() {
            cell();
            if (cells.length !== 1 || cells[0].trim())
                rows.push(cells);
            cells = [];
            if (rows.length > RupaKlaster.maxSamples + 1)
                throw new Error('Gunakan maksimal 300 baris data.');
        }
        for (let i = 0; i < content.length; i++) {
            const char = content[i];
            if (quoted) {
                if (char === '"' && content[i + 1] === '"') {
                    value += '"';
                    i++;
                }
                else if (char === '"') {
                    quoted = false;
                    sealed = true;
                }
                else
                    value += char;
            }
            else if (char === ',')
                cell();
            else if (char === '\n' || char === '\r') {
                if (char === '\r' && content[i + 1] === '\n')
                    i++;
                row();
            }
            else {
                if (sealed)
                    throw new Error('Karakter setelah kutip penutup CSV tidak valid.');
                if (char === '"') {
                    if (value)
                        throw new Error('Kutip CSV harus mengawali sebuah kolom.');
                    quoted = true;
                }
                else
                    value += char;
            }
        }
        if (quoted)
            throw new Error('Kutip CSV belum ditutup.');
        if (cells.length || value || sealed)
            row();
        return rows;
    }
    function numeric(raw, row) {
        const input = raw.trim();
        if (input.length > 32 || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(input)) {
            throw new Error('Baris data ' + row + ' membutuhkan dua angka dengan titik sebagai desimal.');
        }
        const value = Number(input);
        const magnitude = Math.abs(value);
        const mantissa = input.split(/[eE]/)[0];
        const underflow = value === 0 && /[1-9]/.test(mantissa);
        if (!Number.isFinite(value) || magnitude > 1e9 || (magnitude > 0 && magnitude < 1e-9) || underflow) {
            throw new Error('Nilai pada baris data ' + row + ' berada di luar rentang angka yang didukung.');
        }
        return value === 0 ? 0 : value;
    }
    function parseCSV(input) {
        const rows = csvRows(input);
        const header = rows.shift();
        if (!header || header.map(s => s.trim().toLowerCase()).join(',') !== 'id,x,y' || header.length !== 3) {
            throw new Error('Gunakan tiga kolom dengan header id,x,y.');
        }
        if (!rows.length)
            throw new Error('CSV perlu memuat setidaknya satu baris data.');
        const used = new Set();
        return rows.map((parts, index) => {
            const row = index + 1;
            if (parts.length !== 3)
                throw new Error('Baris data ' + row + ' harus memiliki tiga kolom.');
            const id = parts[0].trim().normalize('NFC');
            if (!id || id.length > 60 || /[\p{Cc}\p{Cf}]/u.test(id))
                throw new Error('ID pada baris data ' + row + ' kosong atau tidak valid.');
            if (used.has(id))
                throw new Error('ID ganda pada baris data ' + row + '.');
            used.add(id);
            return { id, x: numeric(parts[1], row), y: numeric(parts[2], row) };
        }).sort(compareIds);
    }
    RupaKlaster.parseCSV = parseCSV;
    function average(values) {
        return values.reduce((sum, n) => sum + n, 0) / values.length;
    }
    function axis(values) {
        const constant = values.every(value => value === values[0]);
        const mean = constant ? values[0] : average(values);
        const sd = constant ? 1 : Math.sqrt(average(values.map(value => (value - mean) ** 2)));
        return { values: values.map(value => constant ? 0 : (value - mean) / sd), constant };
    }
    const squared = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
    const keyOf = (p) => p.x + '|' + p.y;
    function initialize(points, k) {
        const seeds = [0];
        const chosen = new Set([keyOf(points[0])]);
        while (seeds.length < k) {
            let pick = -1, furthest = -1;
            points.forEach((point, index) => {
                if (chosen.has(keyOf(point)))
                    return;
                const distance = Math.min(...seeds.map(i => squared(point, points[i])));
                if (distance > furthest) {
                    pick = index;
                    furthest = distance;
                }
            });
            if (pick < 0)
                throw new Error('Jumlah titik berbeda lebih kecil daripada k.');
            seeds.push(pick);
            chosen.add(keyOf(points[pick]));
        }
        return seeds;
    }
    function nearest(point, centers, previous) {
        let best = 0, distance = squared(point, centers[0]);
        for (let i = 1; i < centers.length; i++) {
            const candidate = squared(point, centers[i]);
            if (candidate < distance || (candidate === distance && i === previous)) {
                distance = candidate;
                best = i;
            }
        }
        return best;
    }
    function repairEmpty(points, centers, groups) {
        const counts = centers.map((_, i) => groups.filter(group => group === i).length);
        let repairs = 0;
        for (let empty = 0; empty < counts.length; empty++) {
            if (counts[empty])
                continue;
            let donor = -1, worst = -1;
            points.forEach((point, i) => {
                if (counts[groups[i]] <= 1)
                    return;
                const distance = squared(point, centers[groups[i]]);
                if (distance > worst) {
                    worst = distance;
                    donor = i;
                }
            });
            if (donor < 0)
                throw new Error('Tidak tersedia titik untuk klaster kosong.');
            counts[groups[donor]]--;
            groups[donor] = empty;
            counts[empty]++;
            repairs++;
        }
        return repairs;
    }
    RupaKlaster.repairEmpty = repairEmpty;
    function calculateCenters(points, groups, k) {
        const sums = Array.from({ length: k }, () => ({ anchor: null, dx: 0, dy: 0, count: 0 }));
        points.forEach((point, i) => {
            const entry = sums[groups[i]];
            entry.anchor ??= point;
            entry.dx += point.x - entry.anchor.x;
            entry.dy += point.y - entry.anchor.y;
            entry.count++;
        });
        return sums.map(({ anchor, dx, dy, count }) => {
            if (!anchor || !count)
                throw new Error('Centroid tidak memiliki anggota.');
            return { x: anchor.x + dx / count, y: anchor.y + dy / count, count };
        });
    }
    function cluster(samples, k, standardized, limit = 120) {
        const sorted = [...samples].sort(compareIds);
        if (!sorted.length || !Number.isInteger(k) || k < 1 || k > 8 || k > sorted.length) {
            throw new Error('Pilih k antara 1 dan 8, serta tidak melebihi jumlah data.');
        }
        if (!Number.isInteger(limit) || limit < 1 || limit > 120)
            throw new Error('Batas iterasi tidak valid.');
        const x = axis(sorted.map(p => p.x)), y = axis(sorted.map(p => p.y));
        const constants = [...(x.constant ? ['x'] : []), ...(y.constant ? ['y'] : [])];
        const points = standardized ? sorted.map((_, i) => ({ x: x.values[i], y: y.values[i] })) : sorted;
        if (new Set(points.map(keyOf)).size < k)
            throw new Error('Jumlah titik berbeda setelah penskalaan lebih kecil daripada k.');
        const seeds = initialize(points, k);
        let centers = seeds.map(i => points[i]);
        let previous = points.map(() => -1);
        let converged = false;
        const history = [];
        for (let number = 1; number <= limit; number++) {
            const groups = points.map((point, i) => nearest(point, centers, previous[i]));
            const repairs = repairEmpty(points, centers, groups);
            centers = calculateCenters(points, groups, k);
            const inertia = points.reduce((sum, point, i) => sum + squared(point, centers[groups[i]]), 0);
            const moves = groups.filter((group, i) => group !== previous[i]).length;
            history.push({ number, inertia, moves, repairs });
            previous = groups;
            if (moves === 0) {
                converged = true;
                break;
            }
        }
        return {
            points: sorted.map((point, i) => ({
                ...point, group: previous[i] + 1, distance: Math.sqrt(squared(points[i], centers[previous[i]])),
            })),
            centers: calculateCenters(sorted, previous, k).map((center, i) => ({ ...center, group: i + 1, initial: sorted[seeds[i]].id })),
            history, converged, standardized, inertia: history[history.length - 1].inertia, constants,
        };
    }
    RupaKlaster.cluster = cluster;
    function exportCSV(result) {
        const cell = (raw) => {
            const value = String(raw);
            const safe = typeof raw === 'string' && /^[\s\uFEFF]*[=+\-@]/u.test(value) ? "'" + value : value;
            return '"' + safe.replaceAll('"', '""') + '"';
        };
        const rows = [
            ['id', 'x', 'y', 'klaster', 'jarak', 'skala', 'status'],
            ...result.points.map(p => [
                p.id, p.x, p.y, p.group, p.distance, result.standardized ? 'z-score' : 'asli', result.converged ? 'konvergen' : 'batas_iterasi',
            ]),
        ];
        return '\uFEFF' + rows.map(row => row.map(cell).join(',')).join('\r\n') + '\r\n';
    }
    RupaKlaster.exportCSV = exportCSV;
})(RupaKlaster || (RupaKlaster = {}));
if (typeof module === 'object')
    module.exports = RupaKlaster;
