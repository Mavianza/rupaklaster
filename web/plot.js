"use strict";
var ClusterPlot;
(function (ClusterPlot) {
    ClusterPlot.colors = ['#1d798d', '#a24d31', '#6750a3', '#537629', '#ab3f78', '#28629b', '#715c1e', '#546274'];
    ClusterPlot.fmt = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 });
    function number(value) {
        const magnitude = Math.abs(value);
        return magnitude >= 1e6 || (magnitude > 0 && magnitude < .001) ? value.toExponential(2).replace('.', ',') : ClusterPlot.fmt.format(value);
    }
    ClusterPlot.number = number;
    function extent(values) {
        const min = Math.min(...values), max = Math.max(...values);
        const pad = min === max ? Math.max(1, Math.abs(min) * .05) : Math.max((max - min) * .14, Math.max(Math.abs(min), Math.abs(max)) * Number.EPSILON * 2);
        return [min - pad, max + pad];
    }
    function overlaps(a, b) {
        return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    }
    function tickLabel(value, step) {
        if (value === 0)
            return '0';
        const places = Math.max(0, Math.ceil(-Math.log10(step)) + 1);
        return places > 6 || Math.abs(value) >= 1e6
            ? value.toExponential(3).replace('.', ',')
            : new Intl.NumberFormat('id-ID', { maximumFractionDigits: places }).format(value);
    }
    function axisOffset(min, max, values) {
        return max - min < Math.max(Math.abs(min), Math.abs(max)) * .025 ? Math.min(...values) : 0;
    }
    function draw(canvas, result, focused) {
        const w = canvas.clientWidth, h = canvas.clientHeight;
        if (w < 120 || h < 100)
            return '';
        const dpi = Math.min(devicePixelRatio || 1, 2);
        canvas.width = Math.round(w * dpi);
        canvas.height = Math.round(h * dpi);
        const ctx = canvas.getContext('2d');
        if (!ctx)
            return 'Grafik tidak tersedia di browser ini. Gunakan tabel di bawah.';
        ctx.scale(dpi, dpi);
        ctx.fillStyle = '#fffefa';
        ctx.fillRect(0, 0, w, h);
        const left = 65, right = w - 22, top = 17, bottom = h - 40;
        const vx = result.points.map(p => p.x), vy = result.points.map(p => p.y);
        const [minX, maxX] = extent(vx), [minY, maxY] = extent(vy);
        const offsetX = axisOffset(minX, maxX, vx), offsetY = axisOffset(minY, maxY, vy);
        const px = (value) => left + (value - minX) / (maxX - minX) * (right - left);
        const py = (value) => bottom - (value - minY) / (maxY - minY) * (bottom - top);
        const steps = w < 410 ? 3 : 5;
        ctx.font = '11px system-ui, sans-serif';
        ctx.textBaseline = 'middle';
        for (let i = 0; i <= steps; i++) {
            const ratio = i / steps;
            const x = left + ratio * (right - left), y = bottom - ratio * (bottom - top);
            ctx.strokeStyle = i ? '#e2e2e5' : '#a7aab8';
            ctx.beginPath();
            ctx.moveTo(x, top);
            ctx.lineTo(x, bottom);
            ctx.moveTo(left, y);
            ctx.lineTo(right, y);
            ctx.stroke();
            ctx.fillStyle = '#4f5269';
            const xTick = tickLabel(minX + ratio * (maxX - minX) - offsetX, (maxX - minX) / steps);
            const yTick = tickLabel(minY + ratio * (maxY - minY) - offsetY, (maxY - minY) / steps);
            ctx.textAlign = 'center';
            ctx.fillText(xTick, x, bottom + 13, Math.min(78, (right - left) / steps - 3));
            ctx.textAlign = 'right';
            ctx.fillText(yTick, left - 7, y, left - 13);
        }
        ctx.textAlign = 'center';
        ctx.fillText('x', right + 9, bottom);
        ctx.fillText('y', left - 4, 7);
        const visible = (group) => !focused || group === focused;
        const occupied = [];
        for (const point of result.points) {
            ctx.globalAlpha = visible(point.group) ? .9 : .16;
            ctx.fillStyle = ClusterPlot.colors[point.group - 1];
            const x = px(point.x), y = py(point.y);
            occupied.push({ left: x - 6, top: y - 6, right: x + 6, bottom: y + 6 });
            ctx.beginPath();
            ctx.arc(x, y, 4.8, 0, 2 * Math.PI);
            ctx.fill();
        }
        for (const center of result.centers) {
            const x = px(center.x), y = py(center.y);
            ctx.globalAlpha = visible(center.group) ? 1 : .2;
            ctx.beginPath();
            ctx.arc(x, y, 9, 0, 2 * Math.PI);
            ctx.fillStyle = '#fffefa';
            ctx.fill();
            ctx.lineWidth = 2.4;
            ctx.strokeStyle = ClusterPlot.colors[center.group - 1];
            ctx.stroke();
            occupied.push({ left: x - 11, top: y - 11, right: x + 11, bottom: y + 11 });
        }
        for (const center of result.centers) {
            const x = px(center.x), y = py(center.y), label = 'C' + center.group;
            ctx.font = 'bold 12px system-ui, sans-serif';
            const width = Math.ceil(ctx.measureText(label).width) + 8, height = 18;
            const candidates = [];
            for (const gap of [13, 25, 40]) {
                for (const [dx, dy] of [[gap, -height - 3], [-gap - width, -height - 3], [gap, 3], [-gap - width, 3], [-width / 2, -gap - height], [-width / 2, gap]]) {
                    const box = { left: x + dx, top: y + dy, right: x + dx + width, bottom: y + dy + height };
                    if (box.left < left || box.right > right || box.top < top || box.bottom > bottom)
                        continue;
                    candidates.push({ box, penalty: (gap - 13) / 27 + 10 * occupied.filter(b => overlaps(b, box)).length });
                }
            }
            const picked = candidates.sort((a, b) => a.penalty - b.penalty)[0]?.box;
            if (!picked)
                continue;
            occupied.push(picked);
            ctx.globalAlpha = visible(center.group) ? 1 : .3;
            ctx.strokeStyle = ClusterPlot.colors[center.group - 1];
            ctx.lineWidth = 1;
            ctx.beginPath();
            const targetX = Math.max(picked.left, Math.min(picked.right, x));
            const targetY = Math.max(picked.top, Math.min(picked.bottom, y));
            const angle = Math.atan2(targetY - y, targetX - x);
            ctx.moveTo(x + Math.cos(angle) * 10, y + Math.sin(angle) * 10);
            ctx.lineTo(targetX, targetY);
            ctx.stroke();
            ctx.fillStyle = '#fffefa';
            ctx.fillRect(picked.left, picked.top, width, height);
            ctx.strokeRect(picked.left + .5, picked.top + .5, width - 1, height - 1);
            ctx.textAlign = 'center';
            ctx.fillStyle = ClusterPlot.colors[center.group - 1];
            ctx.fillText(label, picked.left + width / 2, picked.top + height / 2);
        }
        ctx.globalAlpha = 1;
        const offsets = [...(offsetX ? ['x: tambah ' + String(offsetX)] : []), ...(offsetY ? ['y: tambah ' + String(offsetY)] : [])];
        return offsets.length ? 'Sumbu menampilkan selisih dari acuan (' + offsets.join('; ') + '). Tabel tetap memuat nilai asli.' : '';
    }
    ClusterPlot.draw = draw;
})(ClusterPlot || (ClusterPlot = {}));
