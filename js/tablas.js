// busca tablas con bordes en una pagina escaneada y arma su cuadricula
// trabaja sobre los grises de la hoja, sin librerias y sin el dom
const Tablas = {
    LARGO_H: 60,
    LARGO_V: 30,
    TOL: 9,

    // marca los pixeles que parecen raya, mas oscuros que sus dos lados o en el filo de un relleno
    marcar(g, horizontal) {
        const { lum, width: w, height: h } = g;
        const m = new Uint8Array(w * h);
        const D = 5, paso = horizontal ? w : 1;
        for (let y = D; y < h - D; y++)
            for (let x = D; x < w - D; x++) {
                const p = y * w + x;
                const a = lum[p - D * paso], b = lum[p + D * paso], c = lum[p];
                // adentro de un relleno oscuro la raya contrasta menos
                const min = Math.min(a, b) < 130 ? 16 : 38;
                if (a - c > min && b - c > min) { m[p] = 1; continue; }
                const a2 = lum[p - 2 * paso], b2 = lum[p + 2 * paso];
                if (Math.abs(a2 - b2) > 45 && Math.abs(a - b) > 45) m[p] = 1;
            }
        return m;
    },

    // junta los pixeles seguidos en segmentos y une los que son la misma raya
    segmentos(m, w, h, horizontal) {
        const largo = horizontal ? w : h, filas = horizontal ? h : w;
        const min = horizontal ? this.LARGO_H : this.LARGO_V;
        const en = horizontal ? (f, k) => m[f * w + k] : (f, k) => m[k * w + f];
        const sueltos = [];
        for (let f = 1; f < filas - 1; f++) {
            let ini = -1, fin = -1, llenos = 0;
            for (let k = 0; k <= largo; k++) {
                const si = k < largo && (en(f, k) || en(f - 1, k) || en(f + 1, k));
                if (si) { if (ini < 0) { ini = k; llenos = 0; } fin = k; llenos++; }
                else if (ini >= 0 && (k - fin > 4 || k === largo)) {
                    // un renglon de letras tambien parece raya pero trae muchos huequitos
                    if (fin - ini >= min && llenos >= (fin - ini + 1) * 0.93) sueltos.push({ f, a: ini, b: fin });
                    ini = -1;
                }
            }
        }
        const juntos = [];
        sueltos.forEach(s => {
            const u = juntos.find(j => s.f - j.f1 <= 3 && s.a <= j.b + 12 && s.b >= j.a - 12);
            if (u) { u.f1 = s.f; u.a = Math.min(u.a, s.a); u.b = Math.max(u.b, s.b); u.suma += s.f; u.n++; }
            else juntos.push({ f0: s.f, f1: s.f, a: s.a, b: s.b, suma: s.f, n: 1 });
        });
        // una raya gruesa de verdad no pasa de unos puntos, lo demas es dibujo
        return juntos.filter(j => j.f1 - j.f0 <= 14).map(j => ({ f: j.suma / j.n, a: j.a, b: j.b }));
    },

    agrupar(vals) {
        const s = [...vals].sort((a, b) => a - b), out = [];
        s.forEach(v => {
            const u = out[out.length - 1];
            if (u && v - u[u.length - 1] <= this.TOL) u.push(v); else out.push([v]);
        });
        return out.map(u => u.reduce((a, b) => a + b, 0) / u.length);
    },

    // las tablas y las rayas que quedaron sueltas, como la de una firma o un subrayado
    buscarTodo(g) {
        const { width: w, height: h } = g;
        const H = this.segmentos(this.marcar(g, true), w, h, true);
        const V = this.segmentos(this.marcar(g, false), w, h, false);
        const T = this.TOL;
        // rayas que se tocan son de la misma tabla
        const padre = [...H, ...V].map((_, i) => i);
        const raiz = i => { while (padre[i] !== i) i = padre[i] = padre[padre[i]]; return i; };
        H.forEach((a, i) => V.forEach((b, j) => {
            if (b.f >= a.a - T && b.f <= a.b + T && a.f >= b.a - T && a.f <= b.b + T) padre[raiz(i)] = raiz(H.length + j);
        }));
        const grupos = {};
        H.forEach((s, i) => (grupos[raiz(i)] = grupos[raiz(i)] || { H: [], V: [] }).H.push(s));
        V.forEach((s, j) => (grupos[raiz(H.length + j)] = grupos[raiz(H.length + j)] || { H: [], V: [] }).V.push(s));
        const tablas = Object.values(grupos).map(gr => this.cuadricula(gr)).filter(Boolean).sort((a, b) => a.y - b.y);
        const libre = s => !tablas.some(t => (s.horizontal ? s.f : (s.a + s.b) / 2) > t.y - T && (s.horizontal ? s.f : (s.a + s.b) / 2) < t.y + t.h + T && (s.horizontal ? (s.a + s.b) / 2 : s.f) > t.x - T && (s.horizontal ? (s.a + s.b) / 2 : s.f) < t.x + t.w + T);
        const sueltas = [...H.filter(s => s.b - s.a > 80).map(s => ({ ...s, horizontal: true })), ...V.filter(s => s.b - s.a > 130).map(s => ({ ...s, horizontal: false }))].filter(libre);
        return { tablas, sueltas };
    },

    cuadricula({ H, V }) {
        if (H.length < 2 || V.length < 2) return null;
        const ys = this.agrupar(H.map(s => s.f)), xs = this.agrupar(V.map(s => s.f));
        const nf = ys.length - 1, nc = xs.length - 1;
        if (nf < 1 || nc < 1 || nf * nc < 2) return null;
        const cubre = (segs, f, a, b) => {
            let n = 0;
            const pasos = 12;
            for (let i = 0; i < pasos; i++) {
                const k = a + (b - a) * (i + 0.5) / pasos;
                if (segs.some(s => Math.abs(s.f - f) <= this.TOL && k >= s.a - 3 && k <= s.b + 3)) n++;
            }
            return n / pasos >= 0.6;
        };
        // donde falta la raya las celdas van combinadas
        const id = Array.from({ length: nf * nc }, (_, i) => i);
        const raiz = i => { while (id[i] !== i) i = id[i]; return i; };
        for (let f = 0; f < nf; f++)
            for (let c = 0; c < nc; c++) {
                const k = f * nc + c;
                if (c < nc - 1 && !cubre(V, xs[c + 1], ys[f], ys[f + 1])) id[raiz(k + 1)] = raiz(k);
                if (f < nf - 1 && !cubre(H, ys[f + 1], xs[c], xs[c + 1])) id[raiz(k + nc)] = raiz(k);
            }
        const cajas = {};
        for (let k = 0; k < nf * nc; k++) {
            const f = Math.floor(k / nc), c = k % nc, r = raiz(k);
            const b = cajas[r] = cajas[r] || { f0: f, f1: f, c0: c, c1: c, n: 0 };
            b.f0 = Math.min(b.f0, f); b.f1 = Math.max(b.f1, f); b.c0 = Math.min(b.c0, c); b.c1 = Math.max(b.c1, c); b.n++;
        }
        const celdas = Object.values(cajas);
        // si una combinada no es rectangulo la cuadricula no es confiable
        if (celdas.some(b => (b.f1 - b.f0 + 1) * (b.c1 - b.c0 + 1) !== b.n)) return null;
        if (celdas.length < 2) return null;
        // un sello encima del texto puede dejar cuadritos que no son tabla
        if (xs[nc] - xs[0] < 150 || ys[nf] - ys[0] < 34) return null;
        if (xs.some((x, i) => i && x - xs[i - 1] < 14) || ys.some((y, i) => i && y - ys[i - 1] < 14)) return null;
        celdas.forEach(b => {
            b.x = Math.round(xs[b.c0]); b.y = Math.round(ys[b.f0]);
            b.w = Math.round(xs[b.c1 + 1]) - b.x; b.h = Math.round(ys[b.f1 + 1]) - b.y;
        });
        celdas.sort((a, b) => a.f0 - b.f0 || a.c0 - b.c0);
        return { xs, ys, celdas, x: xs[0], y: ys[0], w: xs[nc] - xs[0], h: ys[nf] - ys[0] };
    },

    // donde hay tinta adentro de una celda, null si esta vacia
    tinta(g, c, fondo) {
        const base = (fondo[0] * 299 + fondo[1] * 587 + fondo[2] * 114) / 1000;
        let n = 0, x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
        for (let y = c.y + 7; y < c.y + c.h - 7; y++)
            for (let x = c.x + 7; x < c.x + c.w - 7; x++) {
                if (Math.abs(g.lum[y * g.width + x] - base) < 75) continue;
                n++;
                x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
            }
        return n < 8 ? null : { n, x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
    },

    // color de fondo de una celda, la moda de un muestreo adentro
    fondo(img, c) {
        const cuenta = new Map();
        for (let y = c.y + 6; y < c.y + c.h - 6; y += 2)
            for (let x = c.x + 6; x < c.x + c.w - 6; x += 2) {
                const p = (y * img.width + x) * 4;
                const k = (img.data[p] >> 4) << 8 | (img.data[p + 1] >> 4) << 4 | img.data[p + 2] >> 4;
                const u = cuenta.get(k) || [0, 0, 0, 0];
                u[0]++; u[1] += img.data[p]; u[2] += img.data[p + 1]; u[3] += img.data[p + 2];
                cuenta.set(k, u);
            }
        const m = [...cuenta.values()].sort((a, b) => b[0] - a[0])[0];
        return m ? [m[1] / m[0], m[2] / m[0], m[3] / m[0]].map(Math.round) : [255, 255, 255];
    },
};
if (typeof module !== 'undefined') module.exports = Tablas;
