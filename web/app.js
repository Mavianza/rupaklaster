"use strict";
(() => {
    'use strict';
    const el = (id) => document.getElementById(id);
    const input = el('csv');
    const kInput = el('k');
    const scale = el('scale');
    const group = el('group');
    const fileInput = el('file');
    const canvas = el('canvas');
    const download = el('download');
    const key = 'rupaklaster.dataset.v1';
    const sample = [
        'id,x,y',
        'A01,2,14', 'A02,3,18', 'A03,2.5,20', 'A04,4,22', 'A05,4.1,16', 'A06,3.4,19',
        'B01,13,53', 'B02,12.5,56', 'B03,14,61', 'B04,15,58', 'B05,13.8,50', 'B06,12,60',
        'C01,25,21', 'C02,24,25', 'C03,27,29', 'C04,28,24', 'C05,25.5,32', 'C06,26,27',
    ].join('\n');
    let result = null;
    let busy = false;
    let revision = 0;
    function node(tag, text = '', className = '') {
        const item = document.createElement(tag);
        item.textContent = text;
        if (className)
            item.className = className;
        return item;
    }
    function status(text, kind = 'neutral') {
        const box = el('status');
        box.textContent = text;
        box.dataset.kind = kind;
    }
    function controls() {
        el('open-file').disabled = busy;
        el('example').disabled = busy;
        el('solve').disabled = busy;
        download.disabled = busy || !result;
        group.disabled = !result;
    }
    function invalidate() {
        revision++;
        result = null;
        el('empty').hidden = false;
        el('results').hidden = true;
        controls();
    }
    function row(values) {
        const item = node('tr');
        item.append(...values.map(value => {
            const cell = node('td', typeof value === 'number' ? ClusterPlot.number(value) : value);
            if (typeof value === 'number')
                cell.title = String(value);
            return cell;
        }));
        return item;
    }
    function redraw() {
        if (!result)
            return;
        const offset = ClusterPlot.draw(canvas, result, Number(group.value));
        el('axis-note').textContent = offset;
        el('axis-note').hidden = !offset;
    }
    function showAssignments() {
        if (!result)
            return;
        const chosen = Number(group.value);
        el('assignments').replaceChildren(...result.points
            .filter(p => !chosen || p.group === chosen)
            .map(p => row([p.id, p.x, p.y, 'C' + p.group, p.distance])));
        redraw();
    }
    function render(data) {
        el('empty').hidden = true;
        el('results').hidden = false;
        el('total').textContent = String(data.points.length);
        el('rounds').textContent = String(data.history.length);
        el('inertia').textContent = ClusterPlot.number(data.inertia);
        el('summary').textContent = (data.converged ? 'Konvergen' : 'Batas iterasi · hasil sementara') +
            ' · ' + (data.standardized ? 'Z-score' : 'Skala asli');
        el('summary').dataset.converged = String(data.converged);
        el('constants').hidden = !data.constants.length;
        el('constants').textContent = 'Fitur konstan ' + data.constants.join(' dan ') + ' memiliki selisih jarak nol.';
        el('legend').replaceChildren(...data.centers.map(center => {
            const key = node('span', '', 'legend-item');
            const swatch = node('span', '', 'swatch');
            swatch.style.backgroundColor = ClusterPlot.colors[center.group - 1];
            swatch.setAttribute('aria-hidden', 'true');
            key.append(swatch, node('span', 'C' + center.group + ' · ' + center.count));
            return key;
        }));
        el('centers').replaceChildren(...data.centers.map(c => row([
            'C' + c.group, c.count, c.x, c.y, c.initial,
        ])));
        el('history').replaceChildren(...data.history.map(i => row([
            i.number, i.inertia, i.moves, i.repairs,
        ])));
        const options = [new Option('Semua klaster', '0'), ...data.centers.map(c => new Option('C' + c.group, String(c.group)))];
        group.replaceChildren(...options);
        group.value = '0';
        showAssignments();
        controls();
    }
    function calculate(persist = true) {
        try {
            const data = RupaKlaster.parseCSV(input.value);
            const next = RupaKlaster.cluster(data, Number(kInput.value), scale.value === 'standard');
            result = next;
            render(next);
            const message = next.converged ? 'Pengelompokan selesai.' : 'Batas iterasi tercapai. Hasil sementara ditampilkan.';
            if (persist) {
                try {
                    localStorage.setItem(key, JSON.stringify({ csv: input.value, k: kInput.value, scale: scale.value }));
                    status(message + ' Dataset dan pengaturan tersimpan di browser.');
                }
                catch {
                    status(message + ' Penyimpanan lokal tidak tersedia.');
                }
            }
            else
                status('Dataset dan pengaturan terakhir dipulihkan. ' + message);
            return true;
        }
        catch (error) {
            invalidate();
            status(error.message, 'error');
            return false;
        }
    }
    el('model').addEventListener('submit', event => {
        event.preventDefault();
        if (!busy)
            calculate();
    });
    [input, kInput, scale].forEach(control => control.addEventListener('input', () => {
        invalidate();
        status('Perubahan belum dihitung. Jalankan K-means untuk melihat hasil baru.');
    }));
    el('example').addEventListener('click', () => {
        input.value = sample;
        kInput.value = '3';
        scale.value = 'standard';
        calculate();
    });
    el('open-file').addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', async () => {
        const file = fileInput.files?.[0];
        fileInput.value = '';
        if (!file || busy)
            return;
        const before = revision;
        busy = true;
        controls();
        try {
            if (file.size > RupaKlaster.maxBytes)
                throw new Error('CSV maksimal 256 KiB.');
            const candidate = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
            const points = RupaKlaster.parseCSV(candidate);
            if (revision !== before)
                throw new Error('Form telah berubah. Pilih berkas lagi untuk memuatnya.');
            input.value = candidate;
            invalidate();
            status(points.length + ' baris CSV dibaca. Pilih pengaturan dan jalankan K-means.');
        }
        catch (error) {
            status('Impor gagal. ' + (error instanceof TypeError ? 'Gunakan CSV berformat UTF-8.' : error.message), 'error');
        }
        finally {
            busy = false;
            controls();
        }
    });
    group.addEventListener('change', showAssignments);
    download.addEventListener('click', () => {
        if (!result)
            return;
        const blob = new Blob([RupaKlaster.exportCSV(result)], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = node('a');
        link.href = url;
        link.download = 'rupaklaster-hasil.csv';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
    });
    new ResizeObserver(redraw).observe(canvas);
    controls();
    try {
        const stored = localStorage.getItem(key);
        if (stored) {
            const model = JSON.parse(stored);
            if (typeof model.csv !== 'string' || !['standard', 'raw'].includes(model.scale) ||
                typeof model.k !== 'string')
                throw new Error();
            input.value = model.csv;
            kInput.value = model.k;
            scale.value = model.scale;
            calculate(false);
        }
    }
    catch {
        status('Dataset terakhir tidak dapat dipulihkan. Muat contoh atau CSV untuk memulai.');
    }
})();
