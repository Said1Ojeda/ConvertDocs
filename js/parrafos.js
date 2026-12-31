// pasa una hoja ya preparada por acomodo.js a bloques seguidos para word
// cada parrafo sale con su alineacion, sangrias, interlineado y espacio de antes
// la idea es que word corte los renglones en el mismo lugar que el pdf
const Parrafos = {
    MARCA: /^([\u2022\u25AA\u25CF\u25CB\u25E6\u25A0\u25A1\u25FB\u27A2\u2713\u2756\u2192\u00B7*o\u2013\u2014-]|\(?(\d{1,3}(\.\d{1,2}){0,3}|[a-zA-Z]|[ivxIVX]{1,5})[.)]|\d{1,2}(\.\d{1,2}){1,3})$/,

    // lo que ocupa un renglon, en word sencillo depende de cada fuente
    medidaRenglon(fuente, tam) {
        const m = Fuentes.medida(fuente);
        return m ? { alto: m[0] * tam, sube: m[1] * tam, conocida: true } : { alto: tam * 1.17, sube: tam * 0.92, conocida: false };
    },

    pagina(h) {
        const items = this.items(h);
        const { L, R } = this.margenes(h.segs.length < 5 && (h.arriba || h.abajo) ? { ...h, segs: [...h.segs, ...(h.arriba ? h.arriba.segs : []), ...(h.abajo ? h.abajo.segs : [])] } : h);
        const bloques = this.bloques(items, L, R);
        const alto = b => (b.tipo === 'p' ? b.arriba : b.y);
        const primero = bloques.length ? Math.max(0, Math.min(...bloques.map(alto))) : 72;
        const ultimo = bloques.length ? Math.max(...bloques.map(b => b.fin)) : 72;
        return {
            ancho: h.ancho, alto: h.alto, L, R, bloques, primero, ultimo,
            flotantes: h.flotantes, adornos: h.adornos, desde: h.desde,
            encabezado: this.orilla(h.arriba, L, R), pie: this.orilla(h.abajo, L, R),
        };
    },

    orilla(q, L, R) {
        if (!q) return null;
        const bloques = this.bloques(this.items(q), L, R);
        return {
            bloques, adornos: q.adornos, flotantes: q.flotantes,
            primero: Math.max(0, Math.min(...bloques.map(b => (b.tipo === 'p' ? b.arriba : b.y)))), ultimo: Math.max(...bloques.map(b => b.fin)),
        };
    },

    items(h) {
        return [
            ...h.segs.map(s => ({ seg: s, x0: s.x0, x1: s.x1, y0: s.base - s.tam * 0.68, y1: s.base + s.tam * 0.03 })),
            ...h.tablas.map(t => ({ tabla: t, x0: t.x, x1: t.x + t.w, y0: t.y, y1: t.y + t.h })),
            ...h.imagenes.map(i => ({ img: i, x0: i.x, x1: i.x + i.w, y0: i.y, y1: i.y + i.h })),
        ];
    },

    margenes(h) {
        const segs = h.segs;
        const tx = h.tablas.map(t => t.x), tr = h.tablas.map(t => t.x + t.w);
        const fotos = h.imagenes.filter(i => i.w < h.ancho * 0.85);
        const ix = fotos.map(i => i.x), ir = fotos.map(i => i.x + i.w);
        if (!segs.length) {
            const L = Math.min(72, ...tx, ...ix), R = Math.max(h.ancho - 72, ...tr, ...ir);
            return { L: Math.max(0, L), R: Math.min(h.ancho, R) };
        }
        let L = Math.min(...segs.map(s => s.x0));
        const otroL = Math.min(...tx, ...ix, Infinity);
        // la tabla de word se sale un poquito del margen, eso es normal
        if (otroL < L - 9) L = otroL;
        const max = Math.max(...segs.map(s => s.x1));
        const parejos = segs.filter(s => max - s.x1 < 1.5).length;
        let R = max;
        if (parejos < 3 || parejos < segs.length * 0.12) R = Math.max(max, Math.min(h.ancho - L, h.ancho - 20));
        const otroR = Math.max(...tr, ...ir, 0);
        if (otroR > R + 9) R = otroR;
        return { L: Math.max(0, L), R: Math.min(h.ancho, R) };
    },

    // junta en bandas lo que esta a la misma altura
    bandas(items) {
        const out = [];
        items.slice().sort((a, b) => a.y0 - b.y0).forEach(i => {
            const b = out[out.length - 1];
            if (b && i.y0 < b.y1 - 0.3) { b.items.push(i); b.y1 = Math.max(b.y1, i.y1); }
            else out.push({ y0: i.y0, y1: i.y1, items: [i] });
        });
        out.forEach(b => {
            b.items.sort((p, q) => p.x0 - q.x0);
            const segs = b.items.filter(i => i.seg);
            b.simple = segs.length === b.items.length && Math.max(...segs.map(i => i.seg.base)) - Math.min(...segs.map(i => i.seg.base)) < Math.max(1.8, segs[0].seg.tam * 0.3);
            if (b.simple) this.pegarMarca(b);
            b.libres = this.libres(b.items);
            b.tam = segs.length ? Acomodo.mediana(segs.map(i => i.seg.tam)) : 11;
        });
        return out;
    },

    // la vineta o el numero de una lista va en el mismo renglon que su texto
    pegarMarca(b) {
        if (b.items.length === 1) {
            // a veces el hueco de la lista es tan chico que parece un espacio
            const s = b.items[0].seg, [p, q] = s.palabras;
            const punto = /^[^\wáéíóúñ().,;:'"“”¿?¡!$%&#@/+=<>-]$/i.test(p.t);
            if (!q || !punto && (!this.MARCA.test(p.t) || q.x - p.x1 < Math.max(s.espacio * 1.45, s.tam * 0.4))) return;
            const runs = s.runs.map(r => ({ ...r })), k = runs.findIndex(r => r.texto.includes(' '));
            if (k < 0) return;
            runs[k].texto = runs[k].texto.replace(/ +/, '\t');
            b.items = [{ ...b.items[0], seg: { ...s, texto: s.texto, runs, xt: q.x, marca: true, palabras: s.palabras.slice(1) } }];
            return;
        }
        if (b.items.length !== 2) return;
        const [m, t] = b.items.map(i => i.seg);
        if (t.x0 - m.x1 > 52 || !this.MARCA.test(m.texto.trim())) return;
        const junto = { ...t, texto: `${m.texto.trim()}\t${t.texto}`, x0: m.x0, xt: t.x0, marca: true, runs: [...m.runs, { ...t.runs[0], texto: '\t' }, ...t.runs], palabras: t.palabras };
        b.items = [{ ...b.items[0], seg: junto, x0: m.x0, x1: t.x1 }];
    },

    libres(items) {
        const out = [];
        let fin = -Infinity;
        items.forEach(i => { if (i.x0 > fin) out.push([fin, i.x0]); fin = Math.max(fin, i.x1); });
        out.push([fin, Infinity]);
        return out;
    },

    cruzar(a, b, min) {
        const out = [];
        a.forEach(([p, q]) => b.forEach(([r, s]) => { const x = Math.max(p, r), y = Math.min(q, s); if (y - x >= min) out.push([x, y]); }));
        return out;
    },

    bloques(items, L, R, nivel = 0) {
        if (!items.length) return [];
        const bandas = this.bandas(items);
        const out = [];
        let lineas = [];
        const soltar = () => {
            // renglones de puros numeros con las columnas pegadas tambien son tabla
            const ps = lineas.flatMap(l => l.palabras), cortes = lineas.length >= 5 && ps.filter(p => /\d/.test(p.t)).length > ps.length * 0.45 ? Acomodo.pasillos(lineas) : [];
            if (cortes.length > 1) out.push(this.enColumnas(this.bandas(this.items({ segs: lineas, tablas: [], imagenes: [] })), cortes.map(x => [x, x]), L, R, nivel));
            else if (lineas.length) out.push(...this.parrafos(lineas, L, R));
            lineas = [];
        };
        for (let i = 0; i < bandas.length; i++) {
            const b = bandas[i];
            const internos = b.libres.slice(1, -1);
            if (!internos.length) {
                const uno = b.items.length === 1 ? b.items[0] : null;
                if (uno && uno.seg) { lineas.push(uno.seg); continue; }
                soltar();
                if (uno && uno.tabla) out.push(this.tabla(uno.tabla));
                else if (uno && uno.img) out.push(this.imagen(uno.img, L, R));
                else out.push(...this.apilar(b, L, R, nivel));
                continue;
            }
            const min = Math.max(5, b.tam * 0.6);
            let huecos = internos.filter(([a, c]) => c - a >= min), fin = i;
            for (let j = i + 1; j < bandas.length && huecos.length; j++) {
                const c = bandas[j];
                if (c.y0 - bandas[j - 1].y1 > Math.max(26, b.tam * 2.6)) break;
                const nuevos = this.cruzar(huecos, c.libres, min);
                if (!nuevos.length || nuevos.length < huecos.length * 0.6 && j - i >= 3) break;
                huecos = nuevos; fin = j;
            }
            // al final no se jala texto suelto que solo quedo de un lado
            const cols = c => new Set(c.items.map(it => huecos.filter(h => h[1] <= it.x0 + 0.1).length)).size;
            const primera = c => c.items.length === 1 && huecos.filter(h => h[1] <= c.items[0].x0 + 0.1).length === 0;
            // si trae el mismo interlineado es que la primera columna es mas larga
            const sigueCol = k => {
                const s = bandas[k].items[0].seg;
                const arriba = bandas.slice(i, k).flatMap(c => c.items).filter(q => q.seg && q.x1 <= huecos[0][0] + 1).map(q => q.seg);
                const a = arriba[arriba.length - 1];
                return s && arriba.length >= 4 && s.base - a.base < a.tam * 1.9 && Math.abs(s.x0 - a.x0) < 2 && a.x1 - a.x0 > (huecos[0][0] - a.x0) * 0.6;
            };
            while (fin > i && primera(bandas[fin]) && !sigueCol(fin)) fin--;
            const grupo = bandas.slice(i, fin + 1);
            const dobles = grupo.filter(c => cols(c) > 1).length;
            if (huecos.length && (dobles >= 2 || !b.simple) && nivel < 6) {
                soltar();
                out.push(this.enColumnas(grupo, huecos, L, R, nivel));
                i = fin;
                continue;
            }
            soltar();
            if (b.simple) out.push(this.conTabs(b, L, R));
            else out.push(...this.apilar(b, L, R, nivel));
        }
        soltar();
        return out;
    },

    // cosas encimadas sin hueco en medio, se ponen una debajo de la otra
    apilar(b, L, R, nivel) {
        const tablas = b.items.filter(i => i.tabla), resto = b.items.filter(i => !i.tabla);
        // una tabla con texto metido a los lados queda fija en su lugar de la hoja
        if (tablas.length && (resto.length || tablas.length > 1) && nivel < 2) {
            const quedan = resto.length ? tablas : tablas.slice(1);
            return [...quedan.map(i => ({ ...this.tabla(i.tabla), flota: true })), ...this.bloques(b.items.filter(i => !quedan.includes(i)), L, R, nivel + 1)];
        }
        return b.items.slice().sort((p, q) => p.y0 - q.y0).flatMap(it => (it.seg ? this.parrafos([it.seg], L, R)
            : [it.tabla ? this.tabla(it.tabla) : this.imagen(it.img, L, R)]));
    },

    // cosas una al lado de la otra, sale como tabla sin bordes
    enColumnas(grupo, huecos, L, R, nivel) {
        const extremos = cortes => [Math.min(L, ...grupo.flatMap(b => b.items.map(i => i.x0))), ...cortes, Math.max(R, ...grupo.flatMap(b => b.items.map(i => i.x1)))];
        let xs = extremos(huecos.map(([a, b]) => b - Math.min(5, (b - a) / 2)));
        let nc = xs.length - 1;
        const col = i => { let k = 0; while (k < nc - 1 && (i.x0 + i.x1) / 2 >= xs[k + 1]) k++; return k; };
        let todos = grupo.flatMap(b => b.items);
        // columnas de periodico, renglones largos de los dos lados
        const porCol = Array.from({ length: nc }, (_, k) => todos.filter(i => col(i) === k));
        const largas = porCol.every((its, k) => {
            const s = its.filter(i => i.seg);
            return s.length >= 4 && Acomodo.mediana(s.map(i => i.x1 - i.x0)) > (xs[k + 1] - xs[k]) * 0.62 && Acomodo.mediana(s.map(i => i.seg.texto.length)) > 22;
        });
        // con un titulo que abarca varias columnas se pierden pasillos, se buscan otra vez viendo todas las filas
        if (!largas && grupo.length >= 3 && todos.every(i => i.seg)) {
            const cortes = Acomodo.pasillos(todos.map(i => i.seg));
            if (cortes.length >= huecos.length) {
                grupo = grupo.map(b => ({ ...b, items: b.items.flatMap(i => cortes.reduce((ss, x) => ss.flatMap(s => (s.x0 < x && s.x1 > x ? Acomodo.cortarSeg(s, x) : [s])), [i.seg])
                    .map(s => ({ seg: s, x0: s.x0, x1: s.x1, y0: i.y0, y1: i.y1 }))) }));
                xs = extremos(cortes); nc = xs.length - 1;
                todos = grupo.flatMap(b => b.items);
            }
        }
        // de que columna a que columna llega
        const tramo = i => {
            let a = 0, b = nc - 1;
            while (a < nc - 1 && i.x0 >= xs[a + 1] - 1.5) a++;
            while (b > a && i.x1 <= xs[b] + 1.5) b--;
            return [a, b];
        };
        const filas = [];
        grupo.forEach((b, n) => {
            const ult = filas[filas.length - 1];
            const cs = new Set(b.items.map(col));
            const sigue = ult && b.simple && ult.simple && cs.size < ult.cols.size && [...cs].every(k => {
                const a = ult.items.filter(i => col(i) === k).pop(), z = b.items.find(i => col(i) === k);
                if (!a || !a.seg) return false;
                const palabra = z.seg.palabras[0];
                return z.seg.base - a.seg.base < a.seg.tam * 1.7 && a.x1 + a.seg.espacio + palabra.x1 - palabra.x > xs[k + 1] - 6 - (k < nc - 1 ? 0 : 4);
            });
            if (largas && ult || sigue) { ult.items.push(...b.items); ult.y1 = Math.max(ult.y1, b.y1); cs.forEach(k => ult.cols.add(k)); }
            else filas.push({ y0: b.y0, y1: b.y1, items: b.items.slice(), cols: cs, simple: b.simple });
        });
        const tope = f => Math.min(...f.items.map(i => (i.seg ? i.seg.base - this.medidaRenglon(i.seg.runs[0].fuente, i.seg.tam).sube : i.y0)));
        const ys = filas.map(tope);
        ys.push(Math.max(...filas[filas.length - 1].items.map(i => (i.seg ? i.seg.base + i.seg.tam * 0.26 : i.y1))));
        for (let k = 1; k < ys.length; k++) ys[k] = Math.max(ys[k], ys[k - 1] + 1);
        const celdas = [];
        filas.forEach((f, n) => {
            for (let k = 0; k < nc; k++) {
                const its = [];
                let fin = k;
                // lo que cruza un pasillo combina esas columnas
                for (let mas = true; mas;) {
                    mas = false;
                    f.items.forEach(i => {
                        if (its.includes(i)) return;
                        const [a, b] = tramo(i);
                        if (a <= fin && b >= k) { its.push(i); if (b > fin) { fin = b; mas = true; } }
                    });
                }
                const dentro = this.bloques(its.sort((p, q) => p.y0 - q.y0 || p.x0 - q.x0), xs[k], xs[fin + 1], nivel + 1);
                celdas.push({ f0: n, f1: n, c0: k, c1: fin, x: xs[k], w: xs[fin + 1] - xs[k], y: ys[n], h: ys[n + 1] - ys[n], bordes: {}, fondo: null, bloques: dentro });
                k = fin;
            }
        });
        if (filas.length > 2) this.alinearColumnas(null, celdas);
        this.enCeldas(celdas, 0, 0);
        return { tipo: 'tabla', libre: true, x: xs[0], y: ys[0], fin: ys[ys.length - 1], xs, ys, celdas, padIzq: 0, padDer: 0 };
    },

    imagen(img, L, R) {
        const mid = img.x + img.w / 2, c = (L + R) / 2;
        const alin = Math.abs(mid - c) < 4 ? 'center' : Math.abs(img.x + img.w - R) < 3 && img.x - L > 20 ? 'right' : 'left';
        return { tipo: 'p', img, alin, izq: alin === 'left' ? img.x - L : 0, der: 0, primera: 0, runs: [], arriba: img.y, fin: img.y + img.h, n: 1, exacto: 0, mult: 1, alto: img.h };
    },

    // un renglon con pedazos separados se arma con tabulaciones
    conTabs(b, L, R) {
        const segs = b.items.map(i => i.seg);
        const tabs = [], runs = [...segs[0].runs];
        for (let k = 1; k < segs.length; k++) {
            const s = segs[k], ult = k === segs.length - 1;
            const der = ult && Math.abs(s.x1 - R) < 2.5;
            tabs.push(der ? { alin: 'right', pos: s.x1 - L } : { alin: 'left', pos: s.x0 - L });
            runs.push({ ...s.runs[0], sub: false, tacha: false, texto: '\t' }, ...s.runs);
        }
        const p = this.medir({ lineas: [{ ...segs[0], runs, x1: segs[segs.length - 1].x1, base: Acomodo.mediana(segs.map(s => s.base)), tam: Math.max(...segs.map(s => s.tam)) }] });
        return { ...p, tipo: 'p', runs, alin: 'left', izq: segs[0].x0 - L, der: Math.min(0, R - segs[segs.length - 1].x1 - 4), primera: 0, tabs };
    },

    // junta renglones que son del mismo parrafo
    parrafos(lineas, L, R) {
        const n = lineas.length;
        const saltos = lineas.map((l, i) => (i ? l.base - lineas[i - 1].base : 0));
        const cabia = (a, b, lim) => a.x1 + a.espacio + (b.palabras[0].x1 - b.palabras[0].x) <= lim - 0.8;
        // hasta donde llegan los renglones vecinos con la misma sangria
        const lim = new Array(n).fill(R);
        for (let i = 0; i < n;) {
            let j = i + 1;
            const x = l => l.xt || l.x0;
            while (j < n && Math.abs(x(lineas[j]) - x(lineas[i])) < 1.6 && Math.abs(lineas[j].tam - lineas[i].tam) < 0.6 && saltos[j] < lineas[j].tam * 2.4) j++;
            const g = lineas.slice(i, j), max = Math.max(...g.map(l => l.x1)), ancho = max - lineas[i].x0;
            const sin = g.slice(0, -1);
            if (g.length >= 4 && sin.filter(l => max - l.x1 < ancho * 0.14).length >= sin.length * 0.6) for (let k = i; k < j; k++) lim[k] = max;
            i = Math.max(j, i + 1);
        }
        const llenos = saltos.filter((s, i) => i && !cabia(lineas[i - 1], lineas[i], lim[i - 1]) && s < lineas[i].tam * 2.5 && s > 0);
        const tipico = Acomodo.mediana(llenos);
        const grupos = [];
        const centro = (L + R) / 2;
        const alCentro = l => Math.abs((l.x0 + l.x1) / 2 - centro) < 3 && l.x0 - L > 8;
        lineas.forEach((l, i) => {
            const g = grupos[grupos.length - 1], a = lineas[i - 1];
            let une = false;
            if (g && !l.marca && !l.guias && !a.guias && !(this.MARCA.test(l.palabras[0].t) && l.palabras.length > 1 && l.palabras[0].t.length > 1)) {
                const s = saltos[i], prom = g.lineas.length > 1 ? g.salto : 0;
                const tope = tipico ? tipico * 1.12 + 0.6 : l.tam * 1.75;
                const parejo = prom ? Math.abs(s - prom) < prom * 0.1 + 0.7 : s <= tope;
                const xa = a.xt || a.x0, cuerpo = g.lineas.length > 1 ? g.cuerpo : null;
                const medio = Math.abs((l.x0 + l.x1) / 2 - (a.x0 + a.x1) / 2) < 2 && Math.abs(l.x0 - a.x0) > 2;
                const aDer = Math.abs(l.x1 - a.x1) < 1.5 && Math.abs(l.x0 - a.x0) > 3 && Math.abs(l.x1 - R) < 2.5;
                const sangria = cuerpo !== null ? Math.abs(l.x0 - cuerpo) < 1.8 : a.marca ? Math.abs(l.x0 - xa) < 3 || Math.abs(l.x0 - a.x0) < 1.8 : l.x0 - a.x0 < 1.8 && l.x0 - a.x0 > -100;
                const lleno = medio || alCentro(a) && alCentro(l) && Math.abs(l.x0 - a.x0) > 2
                    ? a.x1 - a.x0 + a.espacio + (l.palabras[0].x1 - l.palabras[0].x) > R - L - 1
                    : aDer ? a.x1 - a.x0 + a.espacio + (l.palabras[0].x1 - l.palabras[0].x) > R - L - 1 : !cabia(a, l, lim[i - 1]);
                une = s > 0 && parejo && Math.abs(l.tam - a.tam) < Math.max(l.tam, a.tam) * 0.1 && (sangria || medio || aDer) && lleno;
            }
            if (une) {
                g.lineas.push(l);
                if (g.lineas.length === 2) { g.salto = saltos[i]; g.cuerpo = l.x0; }
            } else grupos.push({ lineas: [l] });
        });
        const ps = grupos.map(g => this.alinear(this.medir(g), L, R));
        // si el documento va justificado los de dos renglones tambien
        const justos = ps.filter(p => p.alin === 'both').length, izqs = ps.filter(p => p.alin === 'left' && p.n > 2).length;
        if (justos > izqs) ps.forEach(p => { if (p.alin === 'left' && p.n === 2 && Math.abs(p.lineas[0].x1 - R) < 1.5) { p.alin = 'both'; p.der = 0; } });
        return ps;
    },

    // word nuevo encoge los espacios del texto justificado para que quepa otra palabra y el viejo no
    // viendo los renglones se sabe con cual se hizo el pdf, asi los cortes caen en el mismo lugar
    encoge(paginas) {
        let si = 0, no = 0;
        const finales = [];
        const ver = bs => bs.forEach(b => {
            if (b.tipo === 'tabla') { b.celdas.forEach(c => ver(c.bloques)); return; }
            if (b.alin !== 'both') return;
            const ls = b.lineas, z = ls[ls.length - 1];
            if (!normales) { if (z.palabras.length > 2) finales.push([b.fuente, z.espacio / z.tam]); return; }
            const normal = (normales.get(b.fuente) || 0.26) * b.tam;
            for (let i = 0; i < ls.length - 1; i++) {
                const l = ls[i], n = l.palabras.length - 1;
                if (n < 3) continue;
                if (l.espacio < normal * 0.94) { si++; continue; }
                const natural = l.x1 - l.x0 - n * (l.espacio - normal);
                const otra = ls[i + 1].palabras[0], falta = natural + normal + otra.x1 - otra.x - (l.x1 - l.x0);
                if (falta > 0 && falta < (n + 1) * normal * 0.24) no++;
            }
        });
        // el ultimo renglon de cada parrafo trae los espacios normales
        let normales = null;
        paginas.forEach(p => ver(p.bloques));
        normales = new Map();
        finales.forEach(([f]) => normales.set(f, Acomodo.mediana(finales.filter(q => q[0] === f).map(q => q[1]))));
        paginas.forEach(p => ver(p.bloques));
        return si > no * 0.4 || no === 0;
    },

    // interlineado, la altura donde empieza y la altura donde termina
    medir(g) {
        const ls = g.lineas, n = ls.length;
        const f = Acomodo.moda(ls.flatMap(l => l.runs.map(r => [r.fuente, r.texto.length]))) || 'Arial';
        const tam = Math.max(...ls.map(l => l.tam));
        const m = this.medidaRenglon(f, tam);
        const salto = n > 1 ? (ls[n - 1].base - ls[0].base) / (n - 1) : 0;
        let mult = n > 1 ? salto / m.alto : 1, exacto = 0;
        if (!m.conocida || mult < 0.94 || mult > 3.3) { exacto = salto || m.alto; mult = 1; }
        const p = { lineas: ls, n, tam, fuente: f, medida: m, mult, exacto, alto: exacto || m.alto * mult };
        p.sube = exacto ? exacto * 0.8 : m.sube;
        p.arriba = ls[0].base - p.sube;
        p.fin = p.arriba + p.alto * n;
        return p;
    },

    alinear(p, L, R) {
        const ls = p.lineas, n = p.n, a = ls[0], z = ls[n - 1];
        p.tipo = 'p'; p.izq = 0; p.der = 0; p.primera = 0;
        const casi = (v, t = 1.6) => Math.max(...v) - Math.min(...v) < t;
        const mids = ls.map(l => (l.x0 + l.x1) / 2), c = (L + R) / 2;
        const cuerpo = n > 1 ? ls.slice(1).map(l => l.x0) : [a.xt || a.x0];
        const iguales = casi(cuerpo) && (n > 1);
        if (n === 1) {
            if (a.marca || a.x0 - L < 2) p.alin = 'left';
            else if (Math.abs(a.x1 - R) < 2.5 && a.x0 - L > (R - L) * 0.2) p.alin = 'right';
            else if (Math.abs(mids[0] - c) < 3.2) p.alin = 'center';
            else p.alin = 'left';
        } else if (casi(mids, 2.4) && !casi(ls.map(l => l.x0), 3)) p.alin = 'center';
        else if (casi(ls.map(l => l.x1)) && !casi(ls.map(l => l.x0), 3) && !iguales) p.alin = 'right';
        else {
            const finales = ls.slice(0, -1).map(l => l.x1);
            const estirado = Math.max(...ls.map(l => l.espacio)) - Math.min(...ls.map(l => l.espacio)) > p.tam * 0.035;
            p.alin = casi(finales, 1.2) && n > 3 || casi(finales, 1.8) && (n > 2 || Math.abs(finales[0] - R) < 1.8) && estirado ? 'both' : 'left';
        }

        const need = Math.max(...ls.map(l => l.x1));
        if (p.alin === 'center') {
            const m = mids.reduce((x, y) => x + y, 0) / n;
            const ancho = Math.max(...ls.map(l => l.x1 - l.x0));
            // cuanto puede medir sin que se suba la palabra de abajo
            let tope = Infinity;
            for (let i = 0; i < n - 1; i++) tope = Math.min(tope, ls[i].x1 - ls[i].x0 + ls[i].espacio + ls[i + 1].palabras[0].x1 - ls[i + 1].palabras[0].x);
            let medio = Math.min(m - L, R - m);
            if (Math.abs(m - c) < 3.2) medio = (R - L) / 2;
            if (medio * 2 < ancho + 3) medio = ancho / 2 + 3;
            if (medio * 2 >= tope) medio = Math.max(ancho / 2 + 0.5, (ancho + tope) / 4);
            const m2 = Math.abs(m - c) < 3.2 ? c : m;
            p.izq = m2 - medio - L; p.der = R - m2 - medio;
        } else if (p.alin === 'right') {
            const x = Acomodo.mediana(ls.map(l => l.x1));
            p.der = R - x;
            p.izq = Math.min(0, Math.min(...ls.map(l => l.x0)) - 4 - L);
        } else {
            const x = Acomodo.mediana(cuerpo);
            p.izq = x - L;
            p.primera = (n > 1 || a.marca ? a.x0 : x) - x;
            if (p.alin === 'both') { p.der = R - Acomodo.mediana(ls.slice(0, -1).map(l => l.x1)); if (Math.abs(p.der) < 1.2) p.der = 0; this.aflojar(p, R - p.der); }
            else {
                let tope = Infinity;
                for (let i = 0; i < n - 1; i++) tope = Math.min(tope, ls[i].x1 + ls[i].espacio + ls[i + 1].palabras[0].x1 - ls[i + 1].palabras[0].x);
                let X = R;
                const crece = Math.max(0, p.tam / a.real - 1) * (need - x);
                if (X < need + 2.5 + crece) X = need + 5 + crece;
                if (X >= tope - 0.6) X = tope > need + 1 ? (need + tope) / 2 : need + 0.6;
                p.der = R - X;
                if (Math.abs(p.der) < 0.6) p.der = 0;
                p.X = X;
            }
        }
        if (a.guias) {
            p.alin = 'left'; p.izq = (a.xt || a.x0) - L; p.primera = a.x0 - (a.xt || a.x0); p.der = 0;
            p.tabs = a.guias.map((g, i) => ({ alin: 'right', puntos: true, pos: (i === a.guias.length - 1 ? a.x1 : g.x1) - L }));
        }
        if (Math.abs(p.izq) < 0.8) p.izq = 0;
        if (Math.abs(p.primera) < 0.8) p.primera = 0;
        this.juntarTexto(p);
        return p;
    },

    // un renglon justificado que cabe exacto se pasa al siguiente por una nada, se le da un pelito mas
    aflojar(p, X) {
        const esp = (Fuentes.ancho(' ', p.fuente, false) || 0.26) * p.tam;
        const natural = l => l.x1 - (l.xt || l.x0) - (l.palabras.length - 1) * (l.espacio - esp);
        let lleno = 0, tope = Infinity;
        p.lineas.forEach((l, i) => {
            const n = natural(l) + (l.xt || l.x0);
            lleno = Math.max(lleno, Math.min(n, l.x1));
            const s = p.lineas[i + 1];
            if (s) tope = Math.min(tope, n + esp + s.palabras[0].x1 - s.palabras[0].x);
        });
        // con el tamano redondeado a medio punto crece un poco mas
        const crece = Math.max(0, p.tam / p.lineas[0].real - 1) * lleno;
        const falta = Math.min(lleno + crece + 1.6, Math.max(lleno + 1.6, tope - 0.5)) - X;
        if (falta > 0 && X + falta < tope - 0.4) p.der -= falta;
    },

    juntarTexto(p) {
        const runs = [];
        p.lineas.forEach((l, i) => {
            const rs = l.runs.map(r => ({ ...r }));
            if (i) {
                const u = runs[runs.length - 1], a = p.lineas[i - 1], palabra = l.palabras[0];
                // si la palabra de abajo cabia arriba es que habia un salto a proposito
                const cabe = p.alin === 'left' && p.X && a.x1 + a.espacio + palabra.x1 - palabra.x < p.X - 0.3;
                if (cabe) runs.push({ salto: true });
                else if (/[a-záéíóúüñ]-$/.test(u.texto) && /^[a-záéíóúüñ]/.test(rs[0].texto)) { u.texto = u.texto.slice(0, -1); runs.push({ guion: true }); }
                else if (!/\s$/.test(u.texto)) u.texto += ' ';
            }
            rs.forEach(r => {
                const u = runs[runs.length - 1];
                if (u && u.texto !== undefined && !u.campos && !r.campos && Acomodo.mismo(u, r)) u.texto += r.texto; else runs.push(r);
            });
        });
        p.runs = runs;
    },

    tabla(t) {
        // el aire que dejan las celdas a los lados
        const izqs = [], ders = [];
        t.celdas.forEach(c => (c.segs || []).forEach(s => { izqs.push(s.x0 - c.x); ders.push(c.x + c.w - s.x1); }));
        const chico = v => { const s = v.filter(x => x >= 0).sort((a, b) => a - b); return s.length ? s[Math.floor(s.length * 0.04)] : 5.4; };
        const padIzq = Math.min(5.4, Math.max(0, chico(izqs))), padDer = Math.min(5.4, Math.max(0, chico(ders) - 0.6));
        const celdas = t.celdas.map(c => {
            const q = { ...c };
            if (c.segsGirados && c.segsGirados.length) {
                const acostada = { segs: c.segsGirados, tablas: [], imagenes: [] };
                q.bloques = this.bloques(this.items(acostada), 0, c.h);
                q.girada = true;
                q.bloques.forEach(b => { if (b.tipo === 'p') { b.izq = Math.max(0, b.izq); b.der = 0; } });
                return q;
            }
            q.bloques = this.bloques(this.items({ segs: c.segs || [], tablas: c.tablas || [], imagenes: c.imagenes || [] }), c.x + padIzq, c.x + c.w - padDer, 1);
            return q;
        });
        this.alinearColumnas(t, celdas);
        this.enCeldas(celdas, padIzq, padDer);
        return { tipo: 'tabla', x: t.x, y: t.y, fin: t.y + t.h, xs: t.xs, ys: t.ys, celdas, padIzq, padDer };
    },

    // en una celda angosta no se sabe si va a la izquierda o al centro, se ve toda la columna
    alinearColumnas(t, celdas) {
        const cols = new Map();
        celdas.forEach(c => c.bloques.forEach(b => {
            if (b.tipo !== 'p' || b.img || b.n !== 1 || b.tabs || c.girada) return;
            const k = `${c.c0}-${c.c1}`;
            if (!cols.has(k)) cols.set(k, []);
            cols.get(k).push({ b, c, l: b.lineas[0] });
        }));
        const dis = v => { const m = Acomodo.mediana(v); return Acomodo.mediana(v.map(x => Math.abs(x - m))); };
        cols.forEach(g => {
            const cuerpo = g.filter(q => q.c.f0 > 0);
            const base = cuerpo.length >= 3 ? cuerpo : g;
            if (base.length < 3) return;
            const di = dis(base.map(q => q.l.x0)), dd = dis(base.map(q => q.l.x1)), dc = dis(base.map(q => (q.l.x0 + q.l.x1) / 2));
            const min = Math.min(di, dd, dc);
            if (Math.max(di, dd) < 0.4) return;
            const cual = di <= min + 0.15 ? 'left' : dd <= min + 0.15 ? 'right' : 'center';
            const mx = cual === 'left' ? Acomodo.mediana(base.map(q => q.l.x0)) : cual === 'right' ? Acomodo.mediana(base.map(q => q.l.x1)) : Acomodo.mediana(base.map(q => (q.l.x0 + q.l.x1) / 2));
            base.forEach(q => {
                const v = cual === 'left' ? q.l.x0 : cual === 'right' ? q.l.x1 : (q.l.x0 + q.l.x1) / 2;
                if (Math.abs(v - mx) > 1.2 || q.b.alin === cual || q.l.marca) return;
                q.b.quiere = cual;
            });
        });
        celdas.forEach(c => c.bloques.forEach(b => {
            if (!b.quiere) return;
            const l = b.lineas[0], L = b.izqBase, R = b.derBase;
            b.alin = b.quiere;
            const x0 = c.x, x1 = c.x + c.w;
            if (b.quiere === 'left') { b.izq = l.x0 - x0; b.der = 0; }
            else if (b.quiere === 'right') { b.der = x1 - l.x1; b.izq = 0; }
            else { const m = (l.x0 + l.x1) / 2, d = m - (x0 + x1) / 2; b.izq = Math.max(0, d * 2); b.der = Math.max(0, -d * 2); }
            b.desdeCelda = true;
            delete b.quiere;
        }));
    },

    // la altura del texto adentro de cada celda, arriba en medio o abajo
    enCeldas(celdas, padIzq, padDer) {
        celdas.forEach(c => {
            c.bloques.forEach(b => {
                if (!b.desdeCelda) return;
                if (b.alin === 'left') b.izq -= padIzq;
                if (b.alin === 'right') b.der -= padDer;
                if (b.alin === 'center') { const d = b.izq - b.der; b.izq = Math.max(0, d); b.der = Math.max(0, -d); }
                if (Math.abs(b.izq) < 0.8) b.izq = 0;
                if (Math.abs(b.der) < 0.8) b.der = 0;
            });
            const bs = c.bloques;
            if (!bs.length || c.girada) { c.vertical = 'center'; return; }
            const arriba = Math.min(...bs.map(b => (b.tipo === 'p' ? b.arriba : b.y))) - c.y;
            const abajo = c.y + c.h - Math.max(...bs.map(b => b.fin));
            let alto = 0, y = null;
            bs.forEach(b => { const a = b.tipo === 'p' ? b.arriba : b.y; alto += (y === null ? 0 : Math.max(0, a - y)) + b.fin - a; y = b.fin; });
            // si en word no cabria se aprieta el interlineado para no estirar la fila
            const util = c.h - 1.1;
            if (alto > util && c.f0 === c.f1) {
                const ps = bs.filter(b => b.tipo === 'p' && !b.img);
                const n = ps.reduce((s, b) => s + b.n, 0);
                ps.forEach(b => {
                    const cabe = Math.max(b.tam * 0.85, Math.min(b.alto, util / n));
                    b.exacto = cabe; b.alto = cabe; b.mult = 1; b.sube = cabe * 0.8; b.arriba = b.lineas[0].base - b.sube; b.fin = b.arriba + cabe * b.n;
                });
                c.vertical = 'center';
                return;
            }
            if (Math.abs(arriba - abajo) <= Math.max(2.2, Math.min(5, c.h * 0.1))) c.vertical = 'center';
            else if (abajo < arriba && abajo < 5 && c.h < 60) c.vertical = 'bottom';
            else { c.vertical = 'top'; c.antes = Math.max(0, arriba); }
        });
    },
};
if (typeof module !== 'undefined') module.exports = Parrafos;
