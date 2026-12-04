/* Dependency-free responsive SVG charts (viewBox scales to container). */
const Charts = {
  area(labels, vals, { color = '#8a4b1e', h = 200, unit = '' } = {}) {
    const W = 520, p = 28, min = Math.min(...vals) * .85, max = Math.max(...vals) * 1.05;
    const x = (i) => p + i * (W - p * 2) / (vals.length - 1);
    const y = (v) => h - 24 - (v - min) / (max - min || 1) * (h - 48);
    const pts = vals.map((v, i) => [x(i), y(v)]);
    const d = pts.map((q, i) => (i ? 'L' : 'M') + q[0] + ' ' + q[1]).join(' ');
    const id = 'g' + Math.random().toString(36).slice(2, 7);
    return `<svg viewBox="0 0 ${W} ${h}"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${color}" stop-opacity=".35"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
      ${[0, 1, 2, 3].map((i) => `<line x1="${p}" x2="${W - p}" y1="${24 + i * (h - 48) / 3}" y2="${24 + i * (h - 48) / 3}" stroke="var(--line)"/>`).join('')}
      <path d="${d} L${x(vals.length - 1)} ${h - 24} L${p} ${h - 24}Z" fill="url(#${id})"/>
      <path d="${d}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round"/>
      ${pts.map((q, i) => `<circle cx="${q[0]}" cy="${q[1]}" r="3.5" fill="#fff" stroke="${color}" stroke-width="2"><title>${labels[i]}: ${vals[i]}${unit}</title></circle>`).join('')}
      ${labels.map((l, i) => `<text x="${x(i)}" y="${h - 6}" font-size="11" text-anchor="middle" fill="var(--muted)">${l}</text>`).join('')}</svg>`;
  },
  bars(labels, vals, { color = '#8a4b1e', h = 200, unit = '' } = {}) {
    const W = 520, p = 28, max = Math.max(...vals) * 1.15, bw = (W - p * 2) / vals.length;
    return `<svg viewBox="0 0 ${W} ${h}">${[0, 1, 2, 3].map((i) => `<line x1="${p}" x2="${W - p}" y1="${16 + i * (h - 40) / 3}" y2="${16 + i * (h - 40) / 3}" stroke="var(--line)"/>`).join('')}
      ${vals.map((v, i) => { const bh = v / max * (h - 40); return `<rect x="${p + i * bw + bw * .22}" y="${h - 24 - bh}" width="${bw * .56}" height="${bh}" rx="6" fill="${Array.isArray(color) ? color[i % color.length] : color}"><title>${labels[i]}: ${v}${unit}</title></rect>
      <text x="${p + i * bw + bw / 2}" y="${h - 28 - bh}" font-size="11" text-anchor="middle" fill="var(--text)">${v}</text>
      <text x="${p + i * bw + bw / 2}" y="${h - 6}" font-size="11" text-anchor="middle" fill="var(--muted)">${labels[i]}</text>`; }).join('')}</svg>`;
  },
  stacked(labels, series, colors, { h = 220 } = {}) { // series: [[..],[..]]
    const W = 520, p = 28, n = labels.length, bw = (W - p * 2) / n;
    const tot = labels.map((_, i) => series.reduce((a, s) => a + s[i], 0)), max = Math.max(...tot) * 1.1;
    return `<svg viewBox="0 0 ${W} ${h}">${labels.map((l, i) => { let acc = 0;
      return series.map((s, k) => { const bh = s[i] / max * (h - 40); acc += bh;
        return `<rect x="${p + i * bw + bw * .2}" y="${h - 24 - acc}" width="${bw * .6}" height="${bh}" fill="${colors[k]}" rx="3"><title>${l}: ${s[i]}</title></rect>`; }).join('')
      + `<text x="${p + i * bw + bw / 2}" y="${h - 6}" font-size="11" text-anchor="middle" fill="var(--muted)">${l}</text>`; }).join('')}</svg>`;
  },
  donut(parts, { size = 180, center = '' } = {}) { // parts:[{label,value,color}]
    const tot = parts.reduce((a, b) => a + b.value, 0) || 1, r = 60, c = 2 * Math.PI * r; let off = 0;
    return `<svg viewBox="0 0 180 180" style="max-width:${size}px;margin:auto"><g transform="rotate(-90 90 90)">
      ${parts.map((p) => { const len = p.value / tot * c, s = `<circle cx="90" cy="90" r="${r}" fill="none" stroke="${p.color}" stroke-width="22" stroke-dasharray="${len} ${c - len}" stroke-dashoffset="${-off}"><title>${p.label}: ${p.value}</title></circle>`; off += len; return s; }).join('')}</g>
      <text x="90" y="96" text-anchor="middle" font-size="20" font-weight="700" fill="var(--text)">${center}</text></svg>`;
  },
  radar(labels, sets, { size = 300 } = {}) { // sets:[{vals(0-100),color}]
    const c = 150, R = 95, n = labels.length, ang = (i) => -Math.PI / 2 + i * 2 * Math.PI / n;
    const pt = (i, v) => [c + Math.cos(ang(i)) * R * v / 100, c + Math.sin(ang(i)) * R * v / 100];
    return `<svg viewBox="0 0 300 300" style="max-width:${size}px;margin:auto">
      ${[25, 50, 75, 100].map((l) => `<polygon points="${labels.map((_, i) => pt(i, l).join(',')).join(' ')}" fill="none" stroke="var(--line)"/>`).join('')}
      ${labels.map((_, i) => `<line x1="${c}" y1="${c}" x2="${pt(i, 100)[0]}" y2="${pt(i, 100)[1]}" stroke="var(--line)"/>`).join('')}
      ${sets.map((s) => `<polygon points="${s.vals.map((v, i) => pt(i, v).join(',')).join(' ')}" fill="${s.color}" fill-opacity=".22" stroke="${s.color}" stroke-width="2"/>`).join('')}
      ${labels.map((l, i) => { const [x, y] = pt(i, 122); return `<text x="${x}" y="${y}" font-size="10.5" text-anchor="middle" dominant-baseline="middle" fill="var(--muted)">${l}</text>`; }).join('')}</svg>`;
  },
};
