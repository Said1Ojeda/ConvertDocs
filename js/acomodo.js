// convierte las letras y rayas sueltas de una hoja en renglones, parrafos, tablas y columnas
// recibe lo que sale de lector.js y lo mismo sirve para word y para excel
// no usa el dom para poder probarlo fuera del navegador
const Acomodo = {
    TOL: 2.4,

    mediana(v) {
        if (!v.length) return 0;
        const s = [...v].sort((a, b) => a - b);
        return s[s.length >> 1];
    },

    // la que mas se repite, pesando cada valor
    moda(pares) {
        const m = new Map();
        pares.forEach(([v, n]) => m.set(v, (m.get(v) || 0) + n));
        return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    },

    dentro(cx, cy, r, holgura = 0) {
        return cx >= r.x - holgura && cx <= r.x + r.w + holgura && cy >= r.y - holgura && cy <= r.y + r.h + holgura;
    },

    // prepara la hoja, separa lo que es tabla de lo que es texto suelto e imagenes
    preparar(lec) {
        const hoja = { ancho: lec.ancho, alto: lec.alto, giro: lec.giro || 0 };
        const area = lec.ancho * lec.alto;
        let trazos = lec.trazos.slice();
        let rellenos = lec.rellenos.filter(r => !(r.w * r.h > area * 0.9 && Math.min(...r.color) > 250));
        const { dibujos, fondos, vinetas } = this.juntarDibujos(lec, trazos, rellenos);
        trazos = trazos.filter(t => !t.usado);
        rellenos = rellenos.filter(r => !r.usado);

        const letras = lec.letras.filter(l => !l.usada).concat(vinetas);
        Fuentes.ligaduras(letras);
        Fuentes.ajustar(letras);
        const derechas = letras.filter(l => Math.abs(l.ang) < 3);
        const giradas = letras.filter(l => Math.abs(l.ang) >= 3 && !l.espacio);

        let tablas = this.cuadriculas(trazos, rellenos, derechas, area, hoja);
        tablas = this.anidar(tablas);
        // cada letra sabe en que celda esta para no juntar celdas vecinas
        tablas.forEach((t, k) => { t.id = k; });
        const lugar = this.indiceCeldas(tablas);
        derechas.forEach(l => { l.celda = lugar((l.x + l.x1) / 2, l.y - l.tam * 0.3); });
        giradas.forEach(l => { l.celda = lugar((l.x + l.x1) / 2, (l.y + l.y1) / 2); });
        this.subrayar(derechas, trazos);

        const segs = this.renglones(derechas);
        const porCelda = new Map();
        const sueltos = [];
        segs.forEach(s => {
            if (!s.celda) { sueltos.push(s); return; }
            if (!porCelda.has(s.celda)) porCelda.set(s.celda, []);
            porCelda.get(s.celda).push(s);
        });
        tablas.forEach(t => t.celdas.forEach(c => { c.segs = porCelda.get(c) || []; }));
        this.textoGirado(giradas, tablas, dibujos, hoja);

        // las tablas donde faltan rayas se terminan de partir viendo el texto
        const adentro = tablas.filter(t => t.anidada);
        adentro.forEach(t => { this.completar(t); (t.anidada.tablas = t.anidada.tablas || []).push(t); });
        tablas = tablas.filter(t => !t.anidada).flatMap(t => this.completar(t));
        const resto = this.tablasConRayas(sueltos, trazos, tablas);
        tablas = this.pegarTablas(tablas.concat(resto.tablas));

        // una caja que rodea casi toda la hoja o que trae otra tabla adentro es adorno
        const marcos = [];
        tablas = tablas.filter(t => {
            if (!t.esMarco) return true;
            marcos.push(t);
            t.celdas.forEach(c => resto.sueltos.push(...c.segs));
            return false;
        });

        const { imagenes, flotantes } = this.ubicarImagenes(lec.imagenes, dibujos, fondos, tablas, resto.sueltos, hoja);
        const adornos = this.adornos(trazos, rellenos, marcos, tablas);
        return { ...hoja, segs: resto.sueltos, tablas, imagenes, flotantes, adornos };
    },

    // junta los trazos con curvas que forman un mismo dibujo, como un logo o una grafica
    juntarDibujos(lec, trazos, rellenos) {
        const area = lec.ancho * lec.alto;
        const vinetas = [], fondos = [];
        let sueltos = [];
        lec.dibujos.forEach(d => {
            // un circulito al lado del texto es una vineta
            if (d.w < 8 && d.h < 8 && Math.abs(d.w - d.h) < 1.5 && d.w > 1.2) {
                const v = lec.letras.find(l => !l.espacio && l.x > d.x + d.w && l.x - d.x - d.w < 30 && d.y + d.h / 2 < l.y && d.y + d.h / 2 > l.y - l.tam * 0.8);
                const antes = lec.letras.some(l => !l.espacio && l.x1 <= d.x + 1 && d.x - l.x1 < 30 && Math.abs(l.y - (v ? v.y : -99)) < 2);
                if (v && !antes) {
                    vinetas.push({ ...v, t: d.trazo && !d.relleno ? '\u25CB' : '\u2022', x: d.x, x1: d.x + d.w, color: d.color, gruesa: false, espacio: false, sep: 0, vineta: true });
                    return;
                }
            }
            sueltos.push(d);
        });
        if (!sueltos.length) return { dibujos: [], fondos, vinetas };

        const cajas = sueltos.map(d => ({ x: d.x, y: d.y, x1: d.x + d.w, y1: d.y + d.h, n: 1, orden: d.orden, piezas: [d] }));
        const juntar = (lista, sep) => {
            for (let cambio = true; cambio;) {
                cambio = false;
                lista.sort((a, b) => a.y - b.y);
                for (let i = 0; i < lista.length; i++)
                    for (let j = i + 1; j < lista.length && lista[j].y <= lista[i].y1 + sep; j++) {
                        const a = lista[i], b = lista[j];
                        if (b.x > a.x1 + sep || a.x > b.x1 + sep) continue;
                        a.x = Math.min(a.x, b.x); a.y = Math.min(a.y, b.y); a.x1 = Math.max(a.x1, b.x1); a.y1 = Math.max(a.y1, b.y1);
                        a.n += b.n; a.orden = Math.min(a.orden, b.orden); a.piezas.push(...b.piezas);
                        lista.splice(j, 1); cambio = true; j--;
                    }
            }
            return lista;
        };
        const grupos = juntar(cajas, 4);
        const dibujos = [];
        grupos.forEach(g => {
            const r = { x: g.x, y: g.y, w: g.x1 - g.x, h: g.y1 - g.y, orden: g.orden };
            let adentro;
            // una caja con esquinas redondas y texto adentro, el texto se queda como texto
            // una grafica llega hasta el marco que la rodea
            const letrasEn = () => lec.letras.filter(l => !l.espacio && this.dentro((l.x + l.x1) / 2, l.y - l.tam * 0.3, r));
            adentro = letrasEn();
            const caja = g.n <= 4 && adentro.length > 12 && r.w > 60 && adentro.length / g.n > 6;
            if (!caja && (g.n >= 8 || r.w > 60 && r.h > 40)) { this.crecer(r, trazos, rellenos, area); adentro = letrasEn(); }
            if (caja || r.w * r.h > area * 0.7) { fondos.push({ ...r, esFondo: true, color: (g.piezas.find(d => d.relleno) || {}).color }); return; }
            // las rayas y cuadros que estan adentro son parte del mismo dibujo
            if (g.n >= 3) {
                const m = 3;
                trazos.forEach(t => {
                    const c = t.horizontal ? { x: t.a, y: t.f, x1: t.b, y1: t.f } : { x: t.f, y: t.a, x1: t.f, y1: t.b };
                    if (c.x >= r.x - m && c.y >= r.y - m && c.x1 <= r.x + r.w + m && c.y1 <= r.y + r.h + m) t.usado = true;
                });
                rellenos.forEach(q => { if (q.x >= r.x - m && q.y >= r.y - m && q.x + q.w <= r.x + r.w + m && q.y + q.h <= r.y + r.h + m) q.usado = true; });
            }
            if (adentro.length) {
                adentro.forEach(l => { l.usada = true; });
                r.conTexto = true;
            }
            if (r.w < 2 || r.h < 2) return;
            dibujos.push(r);
        });
        // al crecer pueden quedar encimados
        for (let i = 0; i < dibujos.length; i++) for (let j = dibujos.length - 1; j > i; j--) {
            const a = dibujos[i], b = dibujos[j];
            if (b.x > a.x + a.w || a.x > b.x + b.w || b.y > a.y + a.h || a.y > b.y + b.h) continue;
            const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
            Object.assign(a, { w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y, x, y, conTexto: a.conTexto || b.conTexto });
            dibujos.splice(j, 1);
        }
        return { dibujos, fondos, vinetas };
    },

    crecer(r, trazos, rellenos, area) {
        const m = 2;
        const piezas = [
            ...trazos.map(t => (t.horizontal ? { x: t.a, y: t.f, x1: t.b, y1: t.f } : { x: t.f, y: t.a, x1: t.f, y1: t.b })),
            ...rellenos.filter(q => q.w * q.h < area * 0.6).map(q => ({ x: q.x, y: q.y, x1: q.x + q.w, y1: q.y + q.h })),
        ];
        for (let vuelta = 0; vuelta < 6; vuelta++) {
            const antes = r.w * r.h;
            piezas.forEach(p => {
                if (p.x > r.x + r.w + m || p.x1 < r.x - m || p.y > r.y + r.h + m || p.y1 < r.y - m) return;
                const x = Math.min(r.x, p.x), y = Math.min(r.y, p.y), w = Math.max(r.x + r.w, p.x1) - x, h = Math.max(r.y + r.h, p.y1) - y;
                if (w * h > area * 0.6) return;
                Object.assign(r, { x, y, w, h });
            });
            if (r.w * r.h <= antes + 1) break;
        }
        // el marco de afuera no toca el dibujo pero lo rodea de cerca
        const largas = trazos.filter(t => t.b - t.a > 40);
        const lado = (h, f0, f1, a, b) => largas.filter(t => t.horizontal === h && t.f >= f0 && t.f <= f1 && t.a <= a + 3 && t.b >= b - 3);
        const ar = lado(true, r.y - 90, r.y, r.x, r.x + r.w), ab = lado(true, r.y + r.h, r.y + r.h + 90, r.x, r.x + r.w);
        const iz = lado(false, r.x - 90, r.x, r.y, r.y + r.h), de = lado(false, r.x + r.w, r.x + r.w + 90, r.y, r.y + r.h);
        if (ar.length && ab.length && iz.length && de.length) {
            const y = Math.max(...ar.map(t => t.f)), y1 = Math.min(...ab.map(t => t.f)), x = Math.max(...iz.map(t => t.f)), x1 = Math.min(...de.map(t => t.f));
            if ((x1 - x) * (y1 - y) < area * 0.6 && r.w * r.h > (x1 - x) * (y1 - y) * 0.25) Object.assign(r, { x: x - 1, y: y - 1, w: x1 - x + 2, h: y1 - y + 2 });
        }
    },

    // une pedazos de la misma raya, cada pedazo guarda su color y su grueso
    unirRayas(lista) {
        const s = lista.slice().sort((a, b) => a.f - b.f || a.a - b.a);
        const out = [];
        s.forEach(t => {
            for (let i = out.length - 1; i >= 0 && t.f - out[i].f <= 1.3; i--) {
                const u = out[i];
                if (t.a <= u.b + this.TOL && t.b >= u.a - this.TOL) {
                    u.a = Math.min(u.a, t.a); u.b = Math.max(u.b, t.b); u.piezas.push(t);
                    return;
                }
            }
            out.push({ f: t.f, a: t.a, b: t.b, piezas: [t] });
        });
        return out;
    },

    agrupar(vals, tol) {
        const s = [...vals].sort((a, b) => a - b), out = [];
        s.forEach(v => {
            const u = out[out.length - 1];
            if (u && v - u[u.length - 1] <= tol && v - u[0] <= tol * 1.6) u.push(v); else out.push([v]);
        });
        return out.map(u => u.reduce((a, b) => a + b, 0) / u.length);
    },

    // busca las cuadriculas que forman las rayas y los fondos de color
    cuadriculas(trazos, rellenos, letras, area, hoja) {
        const H = trazos.filter(t => t.horizontal && t.b - t.a > 3).map(t => ({ ...t, tinta: t.invisible ? null : t, de: t }));
        const V = trazos.filter(t => !t.horizontal && t.b - t.a > 3).map(t => ({ ...t, tinta: t.invisible ? null : t, de: t }));
        const conTexto = rellenos.filter(r => r.w > 8 && r.h > 6 && r.w * r.h < area * 0.6);
        // un fondo que no llega hasta la raya por poquito es de esa misma celda
        const pegar = (lista, f, a, b) => {
            let m = f, d = 7;
            lista.forEach(t => { if (t.de && t.a < b && t.b > a && Math.abs(t.f - f) < d) { d = Math.abs(t.f - f); m = t.f; } });
            return m;
        };
        conTexto.map(r => {
            const x = pegar(V, r.x, r.y, r.y + r.h), x1 = pegar(V, r.x + r.w, r.y, r.y + r.h), y = pegar(H, r.y, r.x, r.x + r.w), y1 = pegar(H, r.y + r.h, r.x, r.x + r.w);
            return x1 - x > 4 && y1 - y > 4 ? { r, x, y, w: x1 - x, h: y1 - y } : { r, ...r };
        }).forEach(q => {
            const r = q.r;
            H.push({ f: q.y, a: q.x, b: q.x + q.w, relleno: r }, { f: q.y + q.h, a: q.x, b: q.x + q.w, relleno: r });
            V.push({ f: q.x, a: q.y, b: q.y + q.h, relleno: r }, { f: q.x + q.w, a: q.y, b: q.y + q.h, relleno: r });
        });
        if (H.length + V.length > 12000) return [];
        const uh = this.unirRayas(H), uv = this.unirRayas(V);
        const T = this.TOL;
        const padre = [...uh, ...uv].map((_, i) => i);
        const raiz = i => { while (padre[i] !== i) i = padre[i] = padre[padre[i]]; return i; };
        const vOrden = uv.map((v, j) => ({ v, j })).sort((a, b) => a.v.f - b.v.f);
        uh.forEach((h, i) => {
            for (const { v, j } of vOrden) {
                if (v.f < h.a - T) continue;
                if (v.f > h.b + T) break;
                if (h.f >= v.a - T && h.f <= v.b + T) padre[raiz(uh.length + j)] = raiz(i);
            }
        });
        const grupos = new Map();
        const meter = (i, s, k) => {
            const r = raiz(i);
            if (!grupos.has(r)) grupos.set(r, { H: [], V: [] });
            grupos.get(r)[k].push(s);
        };
        uh.forEach((s, i) => meter(i, s, 'H'));
        uv.forEach((s, j) => meter(uh.length + j, s, 'V'));
        const visibles = letras.filter(l => !l.espacio);
        return [...grupos.values()].map(g => this.cuadricula(g, rellenos, visibles, area, hoja)).filter(Boolean).sort((a, b) => a.y - b.y || a.x - b.x);
    },

    cuadricula({ H, V }, rellenos, letras, area, hoja) {
        if (H.length < 2 || V.length < 2) return null;
        let xs = this.agrupar(V.map(s => s.f), 2.6), ys = this.agrupar(H.map(s => s.f), 2.6);
        // tablas abiertas, las rayas de lado a lado siguen despues de la ultima vertical
        const x0 = Math.min(...H.map(s => s.a)), x1 = Math.max(...H.map(s => s.b));
        const y0 = Math.min(...V.map(s => s.a)), y1 = Math.max(...V.map(s => s.b));
        if (xs[0] - x0 > 8) xs.unshift(x0);
        if (x1 - xs[xs.length - 1] > 8) xs.push(x1);
        if (ys[0] - y0 > 6) ys.unshift(y0);
        if (y1 - ys[ys.length - 1] > 6) ys.push(y1);
        const nf = ys.length - 1, nc = xs.length - 1;
        if (nf < 1 || nc < 1) return null;
        const caja = { x: xs[0], y: ys[0], w: xs[nc] - xs[0], h: ys[nf] - ys[0] };
        const texto = letras.filter(l => this.dentro((l.x + l.x1) / 2, l.y - l.tam * 0.3, caja));
        if (texto.length < 1 || caja.w < 20 || caja.h < 7) return null;
        if (nf * nc > 20000) return null;

        const cubre = (lista, f, a, b) => {
            let largo = 0, mejor = null;
            for (const s of lista) {
                if (Math.abs(s.f - f) > 3.2 || s.b < a || s.a > b) continue;
                for (const p of s.piezas) {
                    const c = Math.min(p.b, b) - Math.max(p.a, a);
                    if (c <= 0) continue;
                    largo += c;
                    if (p.tinta && c > (b - a) * 0.3 && (!mejor || p.tinta.grueso > mejor.grueso)) mejor = p.tinta;
                }
            }
            return largo >= (b - a) * 0.6 ? { tinta: mejor } : null;
        };
        // borde[f][c] de cada lado del cuadrito
        const bv = [], bh = [];
        for (let c = 0; c <= nc; c++) { bv.push([]); for (let f = 0; f < nf; f++) bv[c].push(cubre(V, xs[c], ys[f], ys[f + 1])); }
        for (let f = 0; f <= nf; f++) { bh.push([]); for (let c = 0; c < nc; c++) bh[f].push(cubre(H, ys[f], xs[c], xs[c + 1])); }

        const dueno = Array.from({ length: nf }, () => new Array(nc).fill(null));
        const celdas = [];
        for (let f = 0; f < nf; f++)
            for (let c = 0; c < nc; c++) {
                if (dueno[f][c]) continue;
                let c1 = c, f1 = f;
                while (c1 < nc - 1 && !dueno[f][c1 + 1] && !bv[c1 + 1][f]) c1++;
                const baja = () => {
                    if (f1 >= nf - 1) return false;
                    for (let k = c; k <= c1; k++) if (bh[f1 + 1][k] || dueno[f1 + 1][k]) return false;
                    for (let k = c + 1; k <= c1; k++) if (bv[k][f1 + 1]) return false;
                    return true;
                };
                while (baja()) f1++;
                const celda = { f0: f, f1, c0: c, c1 };
                for (let a = f; a <= f1; a++) for (let b = c; b <= c1; b++) dueno[a][b] = celda;
                celdas.push(celda);
            }
        const t = { ...caja, xs, ys, celdas };
        this.bordear(t, bv, bh);
        this.colorear(t, rellenos);
        const conAlgo = celdas.filter(c => texto.some(l => this.dentro((l.x + l.x1) / 2, l.y - l.tam * 0.3, c))).length;
        // una grafica trae rayas pero casi nada de texto en los cuadros
        if (celdas.length > 12 && conAlgo < celdas.length * 0.06) return null;
        // un numero de pagina en su cuadrito con una raya larga al lado no es tabla
        if (celdas.length > 1 && conAlgo < 2 && celdas.some(c => c.w * c.h > caja.w * caja.h * 0.7 && !texto.some(l => this.dentro((l.x + l.x1) / 2, l.y - l.tam * 0.3, c)))) return null;
        // rayas de adorno que cruzan la hoja de lado a lado
        const orilla = Math.min(caja.x, caja.y) < 8 || caja.x + caja.w > hoja.ancho - 8 || caja.y + caja.h > hoja.alto - 8;
        if (celdas.length <= 8 && celdas.some(c => c.w * c.h > area * (orilla ? 0.3 : 0.6))) t.esMarco = true;
        if (celdas.length === 1) {
            const c = celdas[0];
            if (caja.w * caja.h > area * 0.5) t.esMarco = true;
            // un cuadrito de color detras de un pedazo de renglon es resaltado
            else if (!Object.values(c.bordes).some(Boolean) && caja.h < Math.max(...texto.map(l => l.tam)) * 1.75 && caja.w < 0.6 * Math.sqrt(area)) {
                texto.forEach(l => { l.resalta = c.fondo; });
                (c.rellenos || []).forEach(r => { r.usado = true; });
                return null;
            }
        }
        [...H, ...V].forEach(s => s.piezas.forEach(p => { if (p.de && !t.esMarco) p.de.usado = true; }));
        if (!t.esMarco) (t.rellenos || []).forEach(r => { r.usado = true; });
        return t;
    },

    // una caja de color metida en una celda es el fondo de la celda y una tabla metida va adentro
    anidar(tablas) {
        const orden = tablas.filter(t => !t.esMarco).sort((a, b) => a.w * a.h - b.w * b.h);
        const fuera = new Set();
        orden.forEach((t, i) => {
            const T = orden.slice(i + 1).find(q => q.w * q.h > t.w * t.h * 1.05 && t.x >= q.x - 2 && t.y >= q.y - 2 && t.x + t.w <= q.x + q.w + 2 && t.y + t.h <= q.y + q.h + 2);
            if (!T) return;
            const c = T.celdas.find(q => this.dentro(t.x + t.w / 2, t.y + t.h / 2, q));
            const cabe = c && t.x >= c.x - 3 && t.y >= c.y - 3 && t.x + t.w <= c.x + c.w + 3 && t.y + t.h <= c.y + c.h + 3;
            if (t.celdas.length === 1) {
                if (c && t.celdas[0].fondo && t.w * t.h > c.w * c.h * 0.3) c.fondo = t.celdas[0].fondo;
                fuera.add(t);
            } else if (cabe) t.anidada = c;
        });
        return tablas.filter(t => !fuera.has(t));
    },

    bordear(t, bv, bh) {
        const { xs, ys } = t;
        const fuerte = (lista) => {
            const con = lista.filter(b => b && b.tinta);
            if (con.length < lista.length * 0.5) return null;
            const g = con.map(b => b.tinta).sort((a, b) => b.grueso - a.grueso)[0];
            return { grueso: g.grueso, color: g.color, guiones: g.guiones };
        };
        t.celdas.forEach(c => {
            Object.assign(c, { x: xs[c.c0], y: ys[c.f0], w: xs[c.c1 + 1] - xs[c.c0], h: ys[c.f1 + 1] - ys[c.f0] });
            const col = (k, a, b) => bv[k].slice(a, b + 1), fil = (k, a, b) => bh[k].slice(a, b + 1);
            c.bordes = {
                arriba: fuerte(fil(c.f0, c.c0, c.c1)), abajo: fuerte(fil(c.f1 + 1, c.c0, c.c1)),
                izq: fuerte(col(c.c0, c.f0, c.f1)), der: fuerte(col(c.c1 + 1, c.f0, c.f1)),
            };
        });
    },

    colorear(t, rellenos) {
        const cerca = rellenos.filter(r => r.x < t.x + t.w && r.x + r.w > t.x && r.y < t.y + t.h && r.y + r.h > t.y);
        t.rellenos = [];
        t.celdas.forEach(c => {
            let mejor = null;
            cerca.forEach(r => {
                const w = Math.min(r.x + r.w, c.x + c.w) - Math.max(r.x, c.x), h = Math.min(r.y + r.h, c.y + c.h) - Math.max(r.y, c.y);
                if (w > 0 && h > 0 && w * h > c.w * c.h * 0.55 && (!mejor || r.orden > mejor.orden)) mejor = r;
            });
            c.fondo = mejor && Math.min(...mejor.color) < 253 ? mejor.color : null;
            if (mejor) t.rellenos.push(mejor);
            c.rellenos = mejor ? [mejor] : [];
        });
    },

    // busca rapido en que celda cae un punto
    indiceCeldas(tablas) {
        const mapas = tablas.map(t => {
            const m = Array.from({ length: t.ys.length - 1 }, () => new Array(t.xs.length - 1));
            t.celdas.forEach(c => { for (let f = c.f0; f <= c.f1; f++) for (let k = c.c0; k <= c.c1; k++) m[f][k] = c; });
            return m;
        });
        // si una tabla esta adentro de otra gana la chica
        const orden = tablas.map((t, i) => i).sort((a, b) => tablas[a].w * tablas[a].h - tablas[b].w * tablas[b].h);
        const donde = (v, x) => { let a = 0, b = v.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (v[m] <= x) a = m; else b = m; } return a; };
        return (x, y) => {
            for (const i of orden) {
                const t = tablas[i];
                if (t.esMarco || !this.dentro(x, y, t, 0.5)) continue;
                return mapas[i][donde(t.ys, y)][donde(t.xs, x)];
            }
            return null;
        };
    },

    // una raya pegadita debajo del renglon es subrayado y a media letra es tachado
    subrayar(letras, trazos) {
        const H = trazos.filter(t => t.horizontal && !t.usado && t.grueso < 2.6).sort((a, b) => a.f - b.f);
        if (!H.length) return;
        const visibles = letras.filter(l => !l.espacio);
        H.forEach(t => {
            const tocan = letras.filter(l => (l.x + l.x1) / 2 > t.a - 0.5 && (l.x + l.x1) / 2 < t.b + 0.5 && t.f > l.y - l.tam * 0.5 && t.f < l.y + l.tam * 0.32);
            const vis = tocan.filter(l => !l.espacio);
            if (!vis.length) return;
            const largo = vis.reduce((s, l) => s + l.x1 - l.x, 0);
            if (largo < (t.b - t.a) * 0.55) return;
            const y = this.mediana(vis.map(l => (t.f - l.y) / l.tam));
            const tipo = y > 0.01 ? 'sub' : y < -0.15 ? 'tacha' : null;
            if (!tipo) return;
            tocan.forEach(l => { l[tipo] = true; });
            t.usado = true;
        });
        return visibles;
    },

    estilo(l) {
        const f = l.fijo || Fuentes.traducir(l.fuente);
        const tam = Math.round((l.tamBase || l.tam) * 2) / 2 || 1;
        const p = f.parecida;
        return {
            // word solo maneja medios puntos, lo que sobra o falta se compensa entre letra y letra
            aire: Math.round(((p ? p.aire * tam : 0) + (l.alza ? 0 : (Math.round(l.tam * 10) / 10 - tam) * 0.5)) * 20) / 20 || 0, escala: l.estira && Math.abs(l.estira - 1) > 0.03 ? Math.round(l.estira * 100) : 100,
            fuente: p ? p.familia : f.familia, negrita: f.negrita || l.gruesa, cursiva: f.cursiva, tam, color: l.color, sub: !!l.sub, tacha: !!l.tacha,
            resalta: l.resalta || null, alza: l.alza || 0,
        };
    },

    mismo(a, b) {
        return a.fuente === b.fuente && a.negrita === b.negrita && a.cursiva === b.cursiva && a.tam === b.tam && a.sub === b.sub && a.tacha === b.tacha
            && a.alza === b.alza && (a.aire || 0) === (b.aire || 0) && (a.escala || 100) === (b.escala || 100) && String(a.color) === String(b.color) && String(a.resalta) === String(b.resalta);
    },

    // letras a pedazos de renglon, se corta donde hay un hueco grande o cambia de celda
    renglones(letras) {
        const orden = letras.slice().sort((a, b) => a.y - b.y || a.x - b.x);
        const filas = [];
        orden.forEach(l => {
            const f = filas[filas.length - 1];
            if (f && l.y - f.ult <= Math.max(0.6, Math.min(l.tam, 14) * 0.08) && l.y - f.ini <= Math.max(1.2, l.tam * 0.15)) { f.ls.push(l); f.ult = l.y; }
            else filas.push({ ini: l.y, ult: l.y, ls: [l] });
        });
        this.numeritos(filas);
        // cada letra visible, para saber si algo cruza un pasillo
        const segs = [], cortes = [], dudas = [], pasan = letras.filter(l => !l.espacio).map(l => ({ y: l.y, a: l.x, b: l.x1 }));
        filas.forEach(f => {
            if (!f.ls.length) return;
            f.ls.sort((a, b) => a.x - b.x || a.orden - b.orden);
            // los huecos normales de este renglon, en texto justificado son mas anchos
            const huecos = [];
            let ant = null, n = 0;
            const pares = [];
            f.ls.forEach(l => {
                if (l.espacio) { n += 1; return; }
                if (ant) {
                    const hueco = l.x - ant.x1 - ant.sep * 0.9;
                    pares.push({ l, ant, hueco, n });
                    if (hueco > l.tam * 0.12 && hueco < l.tam * 2 && ant.celda === l.celda) huecos.push(hueco);
                } else pares.push({ l, ant: null });
                ant = l; n = 0;
            });
            if (!pares.length) return;
            const normal = this.mediana(huecos);
            // titulos con las letras separadas
            const juntos = pares.filter(p => p.ant && !p.n && p.hueco < p.l.tam * 0.8).map(p => p.hueco / p.l.tam);
            const aire = juntos.length > 5 ? Math.max(0, this.mediana(juntos)) : 0;
            let s = null;
            pares.forEach(({ l, ant, hueco, n }) => {
                const t = Math.max(l.tam, ant ? ant.tam : 0);
                const tope = !ant ? 0 : n === 0 ? t * (0.95 + aire) : n === 1 ? Math.max(t * 1.3, normal * 2.4) : Math.max(t * 1.15, normal * 2.4);
                const corta = !ant || ant.celda !== l.celda || hueco > tope || hueco < -t * 1.5 || ant.vineta;
                if (corta) { s = { ls: [], celda: l.celda || null }; segs.push(s); if (ant && hueco > 0) cortes.push({ a: ant.x1, b: l.x, y: l.y }); }
                else if (n > 0 && hueco > -t * 0.1 || hueco > t * (0.17 + aire)) s.ls.push({ esp: true, l: ant, ancho: hueco / Math.max(1, n), n: Math.min(60, Math.max(1, n)) });
                if (!corta && hueco > Math.max(t * 0.5, normal * 1.6)) dudas.push({ a: ant.x1, b: l.x, y: l.y, t, s, k: s.ls.length });
                s.ls.push({ l });
            });
        });
        // un hueco dudoso que cae justo en el pasillo de otros renglones es cambio de columna
        const todos = cortes.concat(dudas);
        dudas.reverse().forEach(d => {
            const x = (d.a + d.b) / 2;
            const iguales = todos.filter(c => c !== d && Math.abs(c.y - d.y) < d.t * 9 && c.y !== d.y && c.a < x && c.b > x);
            if (iguales.filter(c => !c.s).length < 4) return;
            // y casi ningun renglon de por ahi lo cruza con letras
            const cruzan = pasan.filter(p => Math.abs(p.y - d.y) < d.t * 9 && p.a < x - 1 && p.b > x + 1 && p.y !== d.y).length;
            if (cruzan > iguales.length * 0.15) return;
            const n = { ls: d.s.ls.splice(d.k), celda: d.s.celda };
            if (d.s.ls.length && d.s.ls[d.s.ls.length - 1].esp) d.s.ls.pop();
            while (n.ls.length && n.ls[0].esp) n.ls.shift();
            if (n.ls.length) segs.push(n);
        });
        return segs.map(s => this.segmento(this.puntos(s))).filter(Boolean);
    },

    // las filas de puntitos de los indices se cambian por una tabulacion con puntos
    puntos(s) {
        const ls = s.ls;
        const out = [];
        for (let i = 0; i < ls.length; i++) {
            let j = i, n = 0;
            while (j < ls.length && (ls[j].esp || /^[.\u2026\u00B7]+$/.test(ls[j].l.t))) { if (!ls[j].esp) n += ls[j].l.t === '\u2026' ? 3 : 1; j++; }
            if (n < 5) { out.push(ls[i]); continue; }
            const visibles = ls.slice(i, j).filter(p => !p.esp), z = visibles[visibles.length - 1].l;
            if (out.length && out[out.length - 1].esp) out.pop();
            out.push({ l: { ...visibles[0].l, t: '\t', x1: z.x1 }, guia: true });
            (s.guias = s.guias || []).push({ x0: visibles[0].l.x, x1: z.x1, fin: j >= ls.length });
            i = j - 1;
        }
        s.ls = out;
        return s;
    },

    segmento(s) {
        const vis = s.ls.filter(p => !p.esp).map(p => p.l);
        if (!vis.length) return null;
        const tam = this.moda(vis.map(l => [Math.round((l.tamBase || l.tam) * 2) / 2, l.x1 - l.x + 0.1]));
        const runs = [], palabras = [];
        const espacios = [];
        s.ls.forEach(p => {
            const est = this.estilo(p.l);
            const t = p.esp ? ' '.repeat(p.n) : Fuentes.limpiar(p.l.t);
            if (p.esp) { espacios.push(p.ancho); palabras.push(null); }
            else {
                const u = palabras[palabras.length - 1];
                if (u) { u.x1 = p.l.x1; u.t += t; } else palabras.push({ x: p.l.x, x1: p.l.x1, t });
            }
            const r = runs[runs.length - 1];
            if (r && (p.esp || this.mismo(r, est))) r.texto += t;
            else runs.push({ ...est, texto: t });
        });
        // titulos con las letras separadas a proposito
        const juntas = [];
        for (let i = 1; i < s.ls.length; i++) if (!s.ls[i].esp && !s.ls[i - 1].esp && !s.ls[i].guia && !s.ls[i - 1].guia) juntas.push(s.ls[i].l.x - s.ls[i - 1].l.x1);
        const suelta = juntas.length > 3 ? this.mediana(juntas) : 0;
        if (suelta > tam * 0.03) runs.forEach(r => { r.aire = Math.round((r.aire + suelta) * 20) / 20; });
        const base = this.moda(vis.map(l => [Math.round(l.y * 10) / 10, l.x1 - l.x + 0.1]));
        return {
            guias: s.guias, real: this.mediana(vis.filter(l => !l.alza).map(l => l.tam)) || tam, x0: vis[0].x, x1: Math.max(...vis.map(l => l.x1)), base, tam, runs, celda: s.celda,
            palabras: palabras.filter(Boolean), espacio: this.mediana(espacios) || tam * 0.26, vineta: vis.length === 1 && vis[0].vineta,
            get texto() { return this.runs.map(r => r.texto).join(''); },
        };
    },

    // los numeritos de las notas y los exponentes se bajan al renglon que les toca
    numeritos(filas) {
        filas.forEach((f, i) => {
            const vis = f.ls.filter(l => !l.espacio);
            if (!vis.length) return;
            const tam = this.mediana(vis.map(l => l.tam));
            const cerca = [];
            for (const d of [-1, 1]) for (let k = i + d; k >= 0 && k < filas.length && Math.abs(filas[k].ini - f.ini) < 20; k += d) cerca.push(filas[k]);
            // pedazos seguidos de este renglon chiquito
            const grupos = [];
            f.ls.slice().sort((a, b) => a.x - b.x).forEach(l => {
                const g = grupos[grupos.length - 1];
                if (g && l.x - g[g.length - 1].x1 < l.tam * 0.5) g.push(l); else grupos.push([l]);
            });
            grupos.forEach(g => {
                const g0 = g[0], g1 = g[g.length - 1];
                if (g.every(l => l.espacio) || g1.x1 - g0.x > tam * 7) return;
                for (const o of cerca) {
                    const v = o.ls.find(l => !l.espacio && !l.alza && l.celda === g0.celda && g0.tam < l.tam * 0.82 && f.ini < l.y + l.tam * 0.35 && f.ini > l.y - l.tam * 0.75 && Math.abs(f.ini - l.y) > l.tam * 0.05
                        && (g0.x - l.x1 > -l.tam * 0.2 && g0.x - l.x1 < l.tam * 0.35 || l.x - g1.x1 > -l.tam * 0.2 && l.x - g1.x1 < l.tam * (g === grupos[0] ? 0.7 : 0.3)));
                    if (!v) continue;
                    g.forEach(l => { l.alza = f.ini < v.y ? 1 : -1; l.tamBase = v.tam; l.y = v.y; });
                    o.ls.push(...g);
                    const fuera = new Set(g);
                    f.ls = f.ls.filter(l => !fuera.has(l));
                    break;
                }
            });
        });
    },

    // texto de lado, si esta en una celda gira la celda y si no va como dibujo
    textoGirado(giradas, tablas, dibujos, hoja) {
        const porCelda = new Map();
        const sueltas = [];
        giradas.forEach(l => {
            if (l.celda && Math.abs(Math.abs(l.ang) - 90) < 4) {
                if (!porCelda.has(l.celda)) porCelda.set(l.celda, []);
                porCelda.get(l.celda).push(l);
            } else sueltas.push(l);
        });
        porCelda.forEach((ls, c) => {
            const sube = ls[0].ang < 0;
            // se acuesta la celda, se leen los renglones y se guarda para que lado iba
            const acostadas = ls.map(l => (sube
                ? { ...l, x: c.y + c.h - l.y, x1: c.y + c.h - l.y1, y: l.x - c.x, ang: 0, celda: c }
                : { ...l, x: l.y - c.y, x1: l.y1 - c.y, y: c.x + c.w - l.x, ang: 0, celda: c }));
            c.segsGirados = this.renglones(acostadas);
            c.gira = sube ? 'btLr' : 'tbRl';
        });
        const cajas = [];
        sueltas.forEach(l => {
            const x0 = Math.min(l.x, l.x1), x1 = Math.max(l.x, l.x1), y0 = Math.min(l.y, l.y1), y1 = Math.max(l.y, l.y1);
            const r = { x: x0 - l.tam * 0.8, y: y0 - l.tam * 0.8, x1: x1 + l.tam * 0.8, y1: y1 + l.tam * 0.8, orden: l.orden };
            const u = cajas.find(c => r.x < c.x1 && r.x1 > c.x && r.y < c.y1 && r.y1 > c.y);
            if (u) { u.x = Math.min(u.x, r.x); u.y = Math.min(u.y, r.y); u.x1 = Math.max(u.x1, r.x1); u.y1 = Math.max(u.y1, r.y1); } else cajas.push(r);
        });
        cajas.forEach(c => {
            const x = Math.max(0, c.x), y = Math.max(0, c.y);
            dibujos.push({ x, y, w: Math.min(hoja.ancho, c.x1) - x, h: Math.min(hoja.alto, c.y1) - y, orden: c.orden, conTexto: true, girado: true });
        });
    },

    // huecos de arriba a abajo que ningun renglon cruza
    huecos(filas, minimo, permiso = 0) {
        const marcas = [];
        filas.forEach((f, i) => f.forEach(s => { marcas.push([s.x0, 1, i], [s.x1, -1, i]); }));
        marcas.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
        const activos = new Map(), out = [];
        let desde = null;
        marcas.forEach(([x, d, i]) => {
            const antes = activos.size;
            const n = (activos.get(i) || 0) + d;
            if (n) activos.set(i, n); else activos.delete(i);
            const ahora = activos.size;
            if (antes > permiso && ahora <= permiso) desde = x;
            else if (antes <= permiso && ahora > permiso && desde !== null) {
                if (x - desde >= minimo) out.push({ a: desde, b: x });
                desde = null;
            }
        });
        return out;
    },

    // renglones que estan a la misma altura
    franjas(segs) {
        const out = [];
        segs.slice().sort((a, b) => a.base - b.base || a.x0 - b.x0).forEach(s => {
            const f = out[out.length - 1];
            if (f && Math.abs(s.base - f.base) < Math.max(1.6, Math.min(s.tam, f.tam) * 0.3)) f.segs.push(s);
            else out.push({ base: s.base, tam: s.tam, segs: [s] });
        });
        out.forEach(f => f.segs.sort((a, b) => a.x0 - b.x0));
        return out;
    },

    // los pasillos entre columnas de una tabla, viendo palabra por palabra
    // si casi todas las filas traen algo de los dos lados aunque sea angosto es otra columna
    pasillos(segs) {
        const filas = this.franjas(segs).map(f => f.segs), n = filas.length;
        const tam = this.mediana(segs.map(s => s.tam));
        const permiso = Math.floor(n * 0.15);
        const anchos = this.huecos(filas, Math.max(4, tam * 0.5), permiso);
        const xs = anchos.map(h => (h.a + h.b) / 2);
        if (n >= 5) {
            const palabras = filas.map(f => f.flatMap(s => s.palabras.map(p => ({ x0: p.x, x1: p.x1 }))));
            this.huecos(palabras, Math.max(2, tam * 0.28), permiso).forEach(h => {
                const x = (h.a + h.b) / 2;
                if (xs.some(v => v > h.a - 1 && v < h.b + 1) || anchos.some(q => q.a < x && q.b > x)) return;
                // de cada fila lo que queda pegado al pasillo
                const lados = palabras.filter(f => f.some(p => p.x1 <= x && x - p.x1 < tam * 6) && f.some(p => p.x0 >= x && p.x0 - x < tam * 6)).length;
                if (lados >= n * 0.55) xs.push(x);
            });
            xs.sort((a, b) => a - b);
        }
        return xs;
    },

    // parte un pedazo de renglon en dos por donde pasa el pasillo
    cortarSeg(s, x) {
        const k = s.palabras.findIndex(p => p.x >= x - 0.5);
        if (k <= 0) return [s];
        if (s.palabras.some(p => p.x < x - 0.5 && p.x1 > x + 0.5)) return [s];
        // en que letra empieza la palabra k
        const todo = s.runs.map(r => r.texto).join('');
        let pos = 0;
        for (let i = 0; i < k; i++) { pos = todo.indexOf(s.palabras[i].t, pos); if (pos < 0) return [s]; pos += s.palabras[i].t.length; }
        const a = [], b = [];
        let ini = 0;
        s.runs.forEach(r => {
            const c = pos - ini;
            if (c > 0) a.push({ ...r, texto: r.texto.slice(0, c) });
            if (c < r.texto.length) b.push({ ...r, texto: r.texto.slice(Math.max(0, c)) });
            ini += r.texto.length;
        });
        while (b.length && !b[0].texto.trim()) b.shift();
        if (!a.length || !b.length) return [s];
        b[0].texto = b[0].texto.replace(/^\s+/, '');
        const mitad = (runs, palabras) => ({ ...s, get texto() { return this.runs.map(r => r.texto).join(''); }, runs, palabras, x0: palabras[0].x, x1: Math.max(...palabras.map(p => p.x1)) });
        return [mitad(a, s.palabras.slice(0, k)), mitad(b, s.palabras.slice(k))];
    },

    // tablas a las que les faltan rayas, solo horizontales o solo el marco
    completar(t) {
        if (t.esMarco) return [t];
        const nf = t.ys.length - 1, nc = t.xs.length - 1;
        if (nc === 1) {
            const segs = t.celdas.flatMap(c => c.segs);
            const filas = this.franjas(segs).map(f => f.segs);
            const varias = filas.filter(f => f.length > 1).length;
            if (varias >= 2 || varias === 1 && nf >= 2) {
                const g = this.pasillos(segs);
                if (g.length) this.partirColumnas(t, g);
            }
        }
        this.partirCombinadas(t);
        this.partirFilas(t);
        return [t];
    },

    // una celda ancha con varios datos separados, las columnas las dicen las otras filas
    partirCombinadas(t) {
        if (t.xs.length < 3) return;
        const nuevas = [];
        t.celdas.forEach(c => {
            const varios = c.c1 > c.c0 && this.franjas(c.segs).some(f => f.segs.length > 1);
            const cortes = [];
            if (varios) for (let k = c.c0 + 1; k <= c.c1; k++) {
                const x = t.xs[k];
                if (!c.segs.some(s => s.x0 < x - 1.5 && s.x1 > x + 1.5) && c.segs.some(s => s.x1 <= x + 1.5) && c.segs.some(s => s.x0 >= x - 1.5)) cortes.push(k);
            }
            if (!cortes.length) { nuevas.push(c); return; }
            const lim = [c.c0, ...cortes, c.c1 + 1];
            for (let i = 0; i < lim.length - 1; i++) {
                const x = t.xs[lim[i]], q = { ...c, c0: lim[i], c1: lim[i + 1] - 1, x, w: t.xs[lim[i + 1]] - x };
                q.segs = c.segs.filter(s => (s.x0 + s.x1) / 2 >= x && (s.x0 + s.x1) / 2 < x + q.w);
                q.segs.forEach(s => { s.celda = q; });
                q.bordes = { ...c.bordes, izq: i ? null : c.bordes.izq, der: i < lim.length - 2 ? null : c.bordes.der };
                nuevas.push(q);
            }
        });
        t.celdas = nuevas;
    },

    // si un subtitulo cruza las columnas primero se parte en filas, asi solo esa fila queda combinada
    filasPrimero(t, cortes, xs) {
        for (let f = t.ys.length - 2; f >= 0; f--) {
            const cs = t.celdas.filter(c => c.f0 === f && c.f1 === f);
            if (cs.length !== 1) continue;
            const c = cs[0], filas = this.franjas(c.segs);
            const cruza = s => cortes.some(x => s.x0 < x - 0.5 && s.x1 > x + 0.5 && this.cortarSeg(s, x).length < 2);
            if (filas.length < 3 || !c.segs.some(cruza)) continue;
            const cols = xs.slice(1).map((x, i) => ({ x: xs[i], w: x - xs[i] }));
            const partidas = filas.map(r => ({ ...r, segs: r.segs.flatMap(s => cortes.reduce((v, x) => v.flatMap(q => (q.x0 < x && q.x1 > x ? this.cortarSeg(q, x) : [q])), [s])) }));
            partidas.forEach(r => r.segs.forEach(s => { s.celda = cols.find(q => s.x0 >= q.x - 0.5 && s.x0 < q.x + q.w - 0.5) || cols[0]; }));
            const lim = [];
            partidas.forEach((r, i) => { if (i && !this.continuaFila(partidas, i, cols.length)) lim.push((r.base - r.tam * 0.9 + partidas[i - 1].base + partidas[i - 1].tam * 0.25) / 2); });
            if (!lim.length) continue;
            const n = lim.length, ys = [t.ys[f], ...lim, t.ys[f + 1]];
            t.celdas.forEach(q => { if (q.f0 > f) { q.f0 += n; q.f1 += n; } });
            t.celdas.splice(t.celdas.indexOf(c), 1, ...ys.slice(1).map((y, k) => {
                const q = { ...c, f0: f + k, f1: f + k, y: ys[k], h: y - ys[k], bordes: { ...c.bordes, arriba: k ? null : c.bordes.arriba, abajo: k < n ? null : c.bordes.abajo } };
                q.segs = partidas.flatMap(r => r.segs).filter(s => s.base - s.tam * 0.3 >= q.y && s.base - s.tam * 0.3 < q.y + q.h);
                q.imagenes = (c.imagenes || []).filter(i => i.y + i.h / 2 >= q.y && i.y + i.h / 2 < q.y + q.h);
                q.segs.forEach(s => { s.celda = q; });
                return q;
            }));
            t.ys.splice(f + 1, 0, ...lim);
        }
    },

    // el titulo de color y las rayas de abajo son la misma tabla aunque no se toquen por los lados
    pegarTablas(tablas) {
        const orden = tablas.slice().sort((a, b) => a.y - b.y);
        const rayada = t => !t.esMarco && t.celdas.every(c => c.f0 === c.f1 && (!c.bordes.izq || c.c0 === 0) && (!c.bordes.der || c.c1 === t.xs.length - 2));
        for (let i = 0; i < orden.length; i++) {
            const a = orden[i];
            if (!rayada(a)) continue;
            const k = orden.findIndex((b, j) => j > i && Math.abs(b.y - a.y - a.h) < 3.5 && Math.abs(b.x - a.x) < 5 && Math.abs(b.x + b.w - a.x - a.w) < 5 && rayada(b));
            if (k < 0) continue;
            const b = orden[k], ys = [...a.ys.slice(0, -1), ...b.ys], n = a.ys.length - 1;
            const celdas = [];
            [[a, 0], [b, n]].forEach(([t, d]) => {
                for (let f = 0; f < t.ys.length - 1; f++) {
                    const cs = t.celdas.filter(c => c.f0 === f), c = cs.find(q => q.fondo) || cs[0];
                    const y = ys[f + d];
                    celdas.push({ ...c, f0: f + d, f1: f + d, c0: 0, c1: 0, x: a.x, w: a.w, y, h: ys[f + d + 1] - y, segs: cs.flatMap(q => q.segs), imagenes: cs.flatMap(q => q.imagenes || []), bordes: { arriba: c.bordes.arriba, abajo: c.bordes.abajo, izq: null, der: null } });
                }
            });
            const segs = celdas.flatMap(c => c.segs), filas = this.franjas(segs).map(f => f.segs);
            if (filas.filter(f => f.length > 1).length < 2) continue;
            const g = this.pasillos(segs);
            if (!g.length) continue;
            const t = { x: a.x, y: a.y, w: a.w, h: ys[ys.length - 1] - a.y, xs: [a.x, a.x + a.w], ys, celdas };
            celdas.forEach(c => c.segs.forEach(s => { s.celda = c; }));
            this.partirColumnas(t, g);
            this.partirFilas(t);
            orden.splice(k, 1); orden[i] = t; i--;
        }
        return orden;
    },

    partirColumnas(t, cortes) {
        const xs = [t.xs[0], ...cortes, t.xs[t.xs.length - 1]];
        this.filasPrimero(t, cortes, xs);
        const nuevas = [];
        t.celdas.forEach(c => {
            cortes.forEach(x => { c.segs = c.segs.flatMap(s => (s.x0 < x && s.x1 > x ? this.cortarSeg(s, x) : [s])); });
            const libres = cortes.filter(x => !c.segs.some(s => s.x0 < x - 0.5 && s.x1 > x + 0.5));
            const lim = [0, ...libres.map(x => cortes.indexOf(x) + 1), xs.length - 1];
            for (let i = 0; i < lim.length - 1; i++) {
                const n = { f0: c.f0, f1: c.f1, c0: lim[i], c1: lim[i + 1] - 1, y: c.y, h: c.h, x: xs[lim[i]], w: xs[lim[i + 1]] - xs[lim[i]], fondo: c.fondo, rellenos: c.rellenos };
                n.segs = c.segs.filter(s => (s.x0 + s.x1) / 2 >= n.x && (s.x0 + s.x1) / 2 < n.x + n.w);
                n.segs.forEach(s => { s.celda = n; });
                n.bordes = { arriba: c.bordes.arriba, abajo: c.bordes.abajo, izq: i ? null : c.bordes.izq, der: i < lim.length - 2 ? null : c.bordes.der };
                nuevas.push(n);
            }
        });
        t.xs = xs;
        t.celdas = nuevas;
    },

    // un renglon con pocas columnas es la continuacion del de arriba solo si alla ya no cabia
    continuaFila(filas, i, total) {
        const r = filas[i], a = filas[i - 1];
        // casi a la misma altura, como un numero centrado al lado de un texto de dos renglones
        if (r.base - a.base < Math.min(r.tam, a.tam) * 0.8) return true;
        const cols = new Set(r.segs.map(s => s.celda));
        if (cols.size >= Math.max(2, total * 0.5)) return false;
        return r.segs.every(s => {
            for (let k = i - 1; k >= Math.max(0, i - 2); k--) {
                const u = filas[k].segs.filter(q => q.celda === s.celda).pop();
                if (u) return s.base - u.base < s.tam * 1.75 && u.x1 + u.espacio + s.palabras[0].x1 - s.palabras[0].x > s.celda.x + s.celda.w - Math.max(6, s.celda.w * 0.08);
            }
            return false;
        });
    },

    // una fila alta donde todas las columnas traen los mismos renglones en realidad son varias filas
    partirFilas(t) {
        const nf = t.ys.length - 1;
        const cortes = [];
        for (let f = 0; f < nf; f++) {
            const cs = t.celdas.filter(c => c.f0 === f && c.f1 === f);
            const con = cs.filter(c => c.segs && c.segs.length);
            if (con.length < 2 || cs.length !== t.celdas.filter(c => c.f0 <= f && c.f1 >= f).length) continue;
            const filas = this.franjas(con.flatMap(c => c.segs));
            if (filas.length < 3) continue;
            const lim = [], grupos = [];
            filas.forEach((r, i) => {
                if (i && this.continuaFila(filas, i, con.length)) { grupos[grupos.length - 1].push(...r.segs); return; }
                grupos.push([...r.segs]);
                if (i) lim.push((r.base - r.tam * 0.9 + filas[i - 1].base + filas[i - 1].tam * 0.25) / 2);
            });
            if (grupos.length < 3) continue;
            // al menos dos columnas presentes en la mayoria de las filas y con textos cortos
            const presencia = con.map(c => grupos.filter(g => g.some(s => s.celda === c)).length / grupos.length);
            const fijas = presencia.filter(p => p >= 0.6).length;
            const cortas = con.filter((c, i) => presencia[i] >= 0.6 && this.mediana(c.segs.map(s => s.x1 - s.x0)) < c.w * 0.62).length;
            if (fijas < 2 || !cortas || this.mediana(grupos.map(g => new Set(g.map(s => s.celda)).size)) < Math.max(2, con.length * 0.5)) continue;
            if (lim.length) cortes.push({ f, lim });
        }
        if (!cortes.length) return;
        cortes.reverse().forEach(({ f, lim }) => {
            const n = lim.length;
            const ys = [t.ys[f], ...lim, t.ys[f + 1]];
            const nuevas = [];
            t.celdas.forEach(c => {
                if (c.f0 > f) { c.f0 += n; c.f1 += n; nuevas.push(c); return; }
                if (c.f1 < f) { nuevas.push(c); return; }
                for (let k = 0; k <= n; k++) {
                    const q = { ...c, f0: f + k, f1: f + k, y: ys[k], h: ys[k + 1] - ys[k] };
                    q.segs = c.segs.filter(s => s.base - s.tam * 0.3 >= q.y && s.base - s.tam * 0.3 < q.y + q.h);
                    q.segs.forEach(s => { s.celda = q; });
                    q.bordes = { ...c.bordes, arriba: k ? null : c.bordes.arriba, abajo: k < n ? null : c.bordes.abajo };
                    nuevas.push(q);
                }
            });
            t.ys.splice(f + 1, 0, ...lim);
            t.celdas = nuevas;
        });
    },

    // tablas que solo traen rayas horizontales, como las de los informes
    tablasConRayas(segs, trazos, tablas) {
        const H = this.unirRayas(trazos.filter(t => t.horizontal && !t.usado && t.b - t.a > 12 && !tablas.some(q => this.dentro((t.a + t.b) / 2, t.f, q, 1))).map(t => ({ ...t, tinta: t, de: t })));
        // pedazos a la misma altura cuentan como una sola raya
        const filas = [];
        H.sort((a, b) => a.f - b.f).forEach(h => {
            const u = filas[filas.length - 1];
            if (u && h.f - u.f < 2) { u.a = Math.min(u.a, h.a); u.b = Math.max(u.b, h.b); u.rs.push(h); } else filas.push({ f: h.f, a: h.a, b: h.b, rs: [h] });
        });
        const usados = new Set(), nuevas = [];
        let libres = segs;
        for (let i = 0; i < filas.length; i++) {
            if (usados.has(i)) continue;
            const g = [filas[i]], idx = [i];
            for (let j = i + 1; j < filas.length; j++) {
                const u = g[g.length - 1], v = filas[j];
                const ancho = Math.max(v.b, u.b) - Math.min(v.a, u.a);
                if (Math.min(v.b, u.b) - Math.max(v.a, u.a) < ancho * 0.6) { if (v.f - u.f > 60) break; continue; }
                g.push(v); idx.push(j);
            }
            if (g.length < 2) continue;
            const caja = { x: Math.min(...g.map(r => r.a)) - 3, y: g[0].f - 1, w: 0, h: 0 };
            caja.w = Math.max(...g.map(r => r.b)) + 3 - caja.x; caja.h = g[g.length - 1].f + 1 - caja.y;
            if (tablas.concat(nuevas).some(q => q.x < caja.x + caja.w && q.x + q.w > caja.x && q.y < caja.y + caja.h - 2 && q.y + q.h > caja.y + 2)) continue;
            const adentro = libres.filter(s => this.dentro((s.x0 + s.x1) / 2, s.base - s.tam * 0.3, caja));
            if (adentro.some(s => s.x0 < caja.x - 4 || s.x1 > caja.x + caja.w + 4)) continue;
            const fr = this.franjas(adentro).map(f => f.segs);
            const varias = fr.filter(f => f.length > 1).length;
            if (varias < 2 || varias < fr.length * 0.35) continue;
            const cortes = this.pasillos(adentro);
            if (!cortes.length) continue;
            const ys = this.agrupar(g.map(r => r.f), 2.6);
            const xs = [Math.min(...g.map(r => r.a)), Math.max(...g.map(r => r.b))];
            const bh = ys.map(y => {
                const r = g.find(q => Math.abs(q.f - y) < 2.7);
                return r ? [{ tinta: r.rs[0].piezas[0].tinta }] : [null];
            });
            const t = { x: xs[0], y: ys[0], w: xs[1] - xs[0], h: ys[ys.length - 1] - ys[0], xs, ys, celdas: ys.slice(1).map((_, f) => ({ f0: f, f1: f, c0: 0, c1: 0 })) };
            this.bordear(t, [new Array(ys.length).fill(null), new Array(ys.length).fill(null)], bh);
            t.celdas.forEach(c => {
                c.fondo = null; c.rellenos = [];
                c.segs = adentro.filter(s => s.base - s.tam * 0.3 >= c.y && s.base - s.tam * 0.3 < c.y + c.h);
                c.segs.forEach(s => { s.celda = c; });
            });
            this.partirColumnas(t, cortes);
            this.partirFilas(t);
            nuevas.push(t);
            idx.forEach(k => usados.add(k));
            g.forEach(r => r.rs.forEach(h => h.piezas.forEach(p => { p.de.usado = true; })));
            const quita = new Set(adentro);
            libres = libres.filter(s => !quita.has(s));
        }
        return { tablas: nuevas, sueltos: libres };
    },

    // decide que imagenes van en su renglon y cuales quedan flotando
    ubicarImagenes(imagenes, dibujos, fondos, tablas, segs, hoja) {
        const area = hoja.ancho * hoja.alto;
        const todas = imagenes.map(i => ({ ...i }));
        // algunos programas parten una foto en tiras, se vuelven a juntar
        for (let cambio = true; cambio;) {
            cambio = false;
            for (let i = 0; i < todas.length && !cambio; i++)
                for (let j = i + 1; j < todas.length && !cambio; j++) {
                    const a = todas[i], b = todas[j];
                    const vert = Math.abs(a.x - b.x) < 1 && Math.abs(a.w - b.w) < 1.5 && Math.abs(a.y + a.h - b.y) < 1.2;
                    const horiz = Math.abs(a.y - b.y) < 1 && Math.abs(a.h - b.h) < 1.5 && Math.abs(a.x + a.w - b.x) < 1.2;
                    const encima = a.x <= b.x + 1 && a.y <= b.y + 1 && a.x + a.w >= b.x + b.w - 1 && a.y + a.h >= b.y + b.h - 1 && a.w * a.h < area * 0.7;
                    if (!vert && !horiz && !encima) continue;
                    const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
                    todas[i] = { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y, orden: Math.min(a.orden, b.orden), original: false };
                    todas.splice(j, 1); cambio = true;
                }
        }
        dibujos.forEach(d => {
            const u = todas.find(i => i.w * i.h < area * 0.7 && d.x < i.x + i.w + 2 && d.x + d.w > i.x - 2 && d.y < i.y + i.h + 2 && d.y + d.h > i.y - 2);
            if (!u) { todas.push({ ...d, original: false }); return; }
            const x = Math.min(u.x, d.x), y = Math.min(u.y, d.y);
            Object.assign(u, { w: Math.max(u.x + u.w, d.x + d.w) - x, h: Math.max(u.y + u.h, d.y + d.h) - y, x, y, original: false, conTexto: d.conTexto || u.conTexto });
        });
        const flotantes = fondos.map(f => ({ ...f, atras: true, original: false }));
        const enSuLugar = [];
        todas.forEach(i => {
            const caja = { x: i.x + 1, y: i.y + 1, w: i.w - 2, h: i.h - 2 };
            const t = tablas.find(q => this.dentro(i.x + i.w / 2, i.y + i.h / 2, q));
            const tocaTexto = s => s.x0 < caja.x + caja.w && s.x1 > caja.x && s.base - s.tam * 0.7 < caja.y + caja.h && s.base > caja.y;
            if (t) {
                const c = t.celdas.find(q => this.dentro(i.x + i.w / 2, i.y + i.h / 2, q));
                // sola en su celda va adentro, encima del texto queda flotando
                if (c && !c.segs.some(tocaTexto) && i.w <= c.w + 3 && i.h <= c.h + 3) { (c.imagenes = c.imagenes || []).push(i); return; }
                flotantes.push({ ...i, atras: true });
                return;
            }
            // con texto o tabla a un lado se queda fija en su lugar, el texto ya trae su sangria
            const alLado = s => s.base > i.y + 1 && s.base - s.tam * 0.7 < i.y + i.h - 1;
            const orilla = i.x < 6 || i.y < 6 || i.x + i.w > hoja.ancho - 6 || i.y + i.h > hoja.alto - 6;
            if (orilla || i.w * i.h > area * 0.5 || Math.min(i.w, i.h) < 5 || segs.some(alLado) || tablas.some(q => q.y < i.y + i.h - 1 && q.y + q.h > i.y + 1) || segs.some(tocaTexto) || tablas.some(q => q.x < i.x + i.w && q.x + q.w > i.x && q.y < i.y + i.h - 1 && q.y + q.h > i.y + 1)) {
                flotantes.push({ ...i, atras: true });
                return;
            }
            enSuLugar.push(i);
        });
        return { imagenes: enSuLugar, flotantes };
    },

    // lo que se repite arriba y abajo de las hojas es encabezado y pie de pagina
    comunes(hojas) {
        const n = hojas.length;
        const limpio = t => t.replace(/\d+/g, '#').replace(/\s+/g, ' ').trim();
        const partes = hojas.map(h => {
            const els = this.franjas(h.segs).map(f => ({ segs: f.segs, y0: Math.min(...f.segs.map(s => s.base - s.tam * 0.75)), y1: Math.max(...f.segs.map(s => s.base + s.tam * 0.22)), x0: f.segs[0].x0, k: 's' + limpio(f.segs.map(s => s.texto).join('|')) }));
            h.tablas.forEach(t => els.push({ tabla: t, y0: t.y, y1: t.y + t.h, x0: t.x, k: 't' + limpio(t.celdas.map(c => c.segs.map(s => s.texto).join(' ')).join('|')) }));
            h.imagenes.forEach(i => els.push({ img: i, y0: i.y, y1: i.y + i.h, x0: i.x, k: `i${Math.round(i.w / 3)}x${Math.round(i.h / 3)}` }));
            return els.sort((a, b) => a.y0 - b.y0);
        });
        const comun = (e, i) => {
            if (n < 2) return false;
            const v = partes.filter((els, j) => j !== i && els.some(o => o.k === e.k && Math.abs(o.y0 - e.y0) < 4 && (Math.abs(o.x0 - e.x0) < 5 || e.k.includes('#')))).length;
            return v + 1 >= Math.max(2, Math.ceil(n * 0.4));
        };
        hojas.forEach((h, i) => {
            const els = partes[i];
            let a = 0, b = els.length;
            while (a < b - 1 && els[a].y1 < h.alto * 0.3 && comun(els[a], i)) a++;
            while (b > a + 1 && els[b - 1].y0 > h.alto * 0.7 && comun(els[b - 1], i)) b--;
            // un renglon corto y solito hasta abajo casi siempre es el numero de pagina
            const u = els[b - 1], v = els[b - 2];
            if (b === els.length && b > a + 1 && u.segs && u.y0 > h.alto * 0.88 && u.y0 - Math.max(...els.slice(a, b - 1).map(e => e.y1)) > 20 && u.segs.every(s => s.texto.length < 50)) b--;
            if (a) h.arriba = this.apartar(h, els.slice(0, a), y => y < els[a].y0 - 1);
            if (b < els.length) h.abajo = this.apartar(h, els.slice(b), y => y > Math.max(...els.slice(a, b).map(e => e.y1)) + 1);
        });
        this.numerar(hojas, 'arriba');
        this.numerar(hojas, 'abajo');
        return hojas;
    },

    apartar(h, els, zona) {
        const q = { ancho: h.ancho, alto: h.alto, segs: els.flatMap(e => e.segs || []), tablas: els.filter(e => e.tabla).map(e => e.tabla), imagenes: els.filter(e => e.img).map(e => e.img) };
        h.segs = h.segs.filter(s => !q.segs.includes(s));
        h.tablas = h.tablas.filter(t => !q.tablas.includes(t));
        h.imagenes = h.imagenes.filter(t => !q.imagenes.includes(t));
        const alto = a => (a.tipo === 'cuadro' ? a.y + a.h / 2 : a.horizontal ? a.f : (a.a + a.b) / 2);
        q.adornos = h.adornos.filter(a => zona(alto(a)));
        h.adornos = h.adornos.filter(a => !zona(alto(a)));
        q.flotantes = h.flotantes.filter(f => zona(f.y) && zona(f.y + f.h));
        h.flotantes = h.flotantes.filter(f => !q.flotantes.includes(f));
        return q;
    },

    // si el numero va subiendo de uno en uno se pone el campo de word, que se cuenta solo
    numerar(hojas, donde) {
        const con = hojas.filter(h => h[donde]);
        if (con.length < 2 || con.length < hojas.length * 0.5) return;
        const runs = h => [...h[donde].segs, ...h[donde].tablas.flatMap(t => t.celdas.flatMap(c => c.segs))].flatMap(s => s.runs);
        const numeros = h => runs(h).flatMap((r, k) => [...r.texto.matchAll(/\d+/g)].map((m, j) => ({ k: `${k}.${j}`, v: +m[0], r, i: m.index, t: m[0] })));
        const listas = con.map(numeros);
        const poner = (k, campo) => listas.forEach(l => { const q = l.find(z => z.k === k); (q.r.campos = q.r.campos || []).push({ i: q.i, t: q.t, campo }); });
        for (const q of listas[0]) {
            const igual = listas.map(l => l.find(z => z.k === q.k && z.t === String(z.v)));
            if (igual.some(z => !z)) continue;
            if (igual.every((z, i) => z.v - con[i].numero === q.v - con[0].numero)) {
                poner(q.k, 'PAGE');
                const ini = q.v - con[0].numero + hojas[0].numero;
                if (ini > 0) hojas[0].desde = ini;
                const total = listas[0].find(z => z.k !== q.k && z.v === hojas.length && listas.every(l => l.some(y => y.k === z.k && y.v === z.v)));
                if (total && ini === 1) poner(total.k, 'NUMPAGES');
                return;
            }
        }
    },

    // rayas y cuadros que no son de ninguna tabla, se dibujan como figuras de word
    adornos(trazos, rellenos, marcos, tablas) {
        const out = [];
        rellenos.filter(r => !r.usado && Math.min(...r.color) < 250).forEach(r => {
            if (tablas.some(t => r.x >= t.x - 2 && r.y >= t.y - 2 && r.x + r.w <= t.x + t.w + 2 && r.y + r.h <= t.y + t.h + 2)) return;
            out.push({ tipo: 'cuadro', x: r.x, y: r.y, w: r.w, h: r.h, color: r.color, orden: r.orden });
        });
        const quedan = trazos.filter(t => !t.usado && !tablas.some(q => this.dentro(t.horizontal ? (t.a + t.b) / 2 : t.f, t.horizontal ? t.f : (t.a + t.b) / 2, q, 1)));
        // de una cuadricula suelta con miles de rayitas no se gana nada
        if (quedan.length < 400) this.unirRayas(quedan.filter(t => t.horizontal).map(t => ({ ...t, de: t }))).concat(this.unirRayas(quedan.filter(t => !t.horizontal).map(t => ({ ...t, de: t })))).forEach(u => {
            const t = u.piezas[0];
            if (u.b - u.a < 2 || Math.min(...t.color) > 250) return;
            out.push({ tipo: 'raya', horizontal: t.horizontal, f: u.f, a: u.a, b: u.b, grueso: t.grueso, color: t.color, guiones: t.guiones, orden: t.orden });
        });
        return out;
    },
};
if (typeof module !== 'undefined') module.exports = Acomodo;
