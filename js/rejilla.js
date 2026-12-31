// acomoda las hojas del pdf en filas y columnas de excel
// usa los mismos bloques que word, asi las tablas salen con sus celdas combinadas y su formato
const Rejilla = {
    // hojas ya preparadas a hojas de excel, las tablas que siguen en la otra pagina se juntan
    libro(hojas, { juntar = true } = {}) {
        const paginas = hojas.map(h => ({ h, p: Parrafos.pagina(h) }));
        const estilo = Valores.estilo(hojas);
        const libros = [];
        paginas.forEach(({ h, p }, i) => {
            const todo = this.planos(p);
            const ant = libros[libros.length - 1];
            const cuerpo = this.planos({ bloques: p.bloques });
            const sigue = juntar && ant && this.continua(ant.ultima, cuerpo);
            if (sigue) {
                const sin = this.sinRepetir(ant.primera, cuerpo);
                ant.partes.push({ h, p, bloques: sin });
                ant.ultima = this.tablaFinal(cuerpo) || ant.ultima;
                ant.fin = h.numero;
                return;
            }
            const t = this.tablaFinal(cuerpo);
            libros.push({ partes: [{ h, p, bloques: todo }], ultima: t, primera: t, ini: h.numero, fin: h.numero });
        });
        return libros.map(l => this.armar(l, estilo)).map((s, i, v) => ({ ...s, nombre: this.nombre(libros[i], v.length) }));
    },

    nombre(l, total) {
        if (total === 1 && l.ini === l.fin) return 'Hoja 1';
        return l.ini === l.fin ? `Página ${l.ini}` : `Páginas ${l.ini}-${l.fin}`;
    },

    // encabezado, cuerpo y pie en una sola lista de arriba para abajo
    planos(p) {
        const bs = [...(p.encabezado ? p.encabezado.bloques : []), ...p.bloques, ...(p.pie ? p.pie.bloques : [])].map(b => (b.tipo === 'tabla' ? this.expandir(b) : b));
        return bs.slice().sort((a, b) => this.tope(a) - this.tope(b));
    },

    // una tabla metida al lado de un texto se saca a la rejilla para que tenga sus propias celdas
    expandir(t) {
        if (!t.celdas.some(c => c.bloques.some(b => b.tipo === 'tabla'))) return t;
        const hijos = c => c.bloques.map(b => (b.tipo === 'tabla' ? this.expandir(b) : b));
        const xs = [...t.xs], ys = [...t.ys];
        const meter = (v, x, tol) => { if (!v.some(q => Math.abs(q - x) < tol)) v.push(x); };
        const dentro = t.celdas.map(c => ({ c, bs: hijos(c) }));
        dentro.forEach(({ bs }) => bs.forEach(b => { if (b.tipo === 'tabla') { b.xs.forEach(x => meter(xs, x, 3)); b.ys.forEach(y => meter(ys, y, 2)); } }));
        dentro.forEach(({ bs }) => bs.forEach(b => { if (b.tipo === 'p') meter(ys, b.arriba, 6); }));
        xs.sort((a, b) => a - b); ys.sort((a, b) => a - b);
        const i = (v, x) => this.cerca(v, x), nx = xs.length - 1, ny = ys.length - 1;
        const celdas = [];
        const celda = (x0, x1, y0, y1, q) => {
            const c0 = Math.min(nx - 1, i(xs, x0)), f0 = Math.min(ny - 1, i(ys, y0));
            celdas.push({ ...q, c0, c1: Math.max(c0, i(xs, x1) - 1), f0, f1: Math.max(f0, i(ys, y1) - 1) });
        };
        dentro.forEach(({ c, bs }) => {
            if (!bs.some(b => b.tipo === 'tabla') && bs.length < 2) { celda(c.x, c.x + c.w, c.y, c.y + c.h, { ...c, bloques: bs }); return; }
            bs.forEach((b, k) => {
                if (b.tipo === 'tabla') b.celdas.forEach(q => celda(b.xs[q.c0], b.xs[q.c1 + 1], b.ys[q.f0], b.ys[q.f1 + 1], q));
                else { const s = bs[k + 1]; celda(c.x, c.x + c.w, b.arriba, s ? this.tope(s) : Math.min(c.y + c.h, b.fin + 4), { bloques: [b], bordes: {}, fondo: c.fondo, vertical: 'top', w: c.w }); }
            });
        });
        return { ...t, xs, ys, celdas: celdas.sort((a, b) => a.f0 - b.f0 || a.c0 - b.c0) };
    },

    tope: b => (b.tipo === 'p' ? b.arriba : b.y),

    tablaFinal(bs) {
        const t = bs.filter(b => b.tipo === 'tabla' && b.ys.length > 2);
        return t[t.length - 1] || null;
    },

    // la misma tabla sigue si trae las mismas columnas y es lo primero de la hoja
    continua(t, bs) {
        if (!t) return false;
        const u = bs[0];
        if (!u || u.tipo !== 'tabla' || u.xs.length !== t.xs.length) return false;
        const d = u.xs[0] - t.xs[0];
        const tol = t.libre || u.libre ? 14 : 4;
        return Math.abs(d) < 40 && u.xs.every((x, i) => Math.abs(x - d - t.xs[i]) < tol);
    },

    textoFila: (t, f) => t.celdas.filter(c => c.f0 <= f && c.f1 >= f).sort((a, b) => a.c0 - b.c0).map(c => Rejilla.texto(c)).join('|'),

    // los titulos de la tabla que se repiten en cada hoja solo van una vez
    sinRepetir(primera, bs) {
        const t = bs[0];
        let k = 0;
        while (primera && k < t.ys.length - 2 && k < 6 && k < primera.ys.length - 1) {
            const a = this.textoFila(t, k);
            if (!a.replace(/\|/g, '').trim() || a !== this.textoFila(primera, k)) break;
            k++;
        }
        while (k && t.celdas.some(c => c.f0 < k && c.f1 >= k)) k--;
        if (!k) return bs;
        const celdas = t.celdas.filter(c => c.f0 >= k).map(c => ({ ...c, f0: c.f0 - k, f1: c.f1 - k }));
        return [{ ...t, celdas, ys: t.ys.slice(k), y: t.ys[k] }, ...bs.slice(1)];
    },

    texto(c) {
        return (c.bloques || []).map(b => (b.tipo === 'tabla' ? b.celdas.map(q => this.texto(q)).filter(Boolean).join(' ') : (b.runs || []).map(r => (r.salto ? '\n' : r.guion ? '' : r.texto)).join('').replace(/[ \t]+/g, ' ').trim())).filter(Boolean).join('\n');
    },

    // las orillas de todas las tablas dan las columnas, las que casi coinciden se vuelven una
    columnas(tablas, L, R) {
        const orden = tablas.slice().sort((a, b) => (a.libre ? 1 : 0) - (b.libre ? 1 : 0) || b.celdas.length - a.celdas.length);
        const xs = [];
        orden.forEach(t => {
            const nuevos = [];
            t.xs.forEach(x => {
                const cerca = xs.reduce((m, v) => (Math.abs(v - x) < Math.abs(m - x) ? v : m), Infinity);
                if (Math.abs(cerca - x) > (t.libre ? 12 : 4.5)) nuevos.push(x);
            });
            nuevos.forEach(x => { if (!xs.some(v => Math.abs(v - x) < 4)) xs.push(x); });
        });
        if (!xs.length) xs.push(L, R);
        xs.sort((a, b) => a - b);
        if (L < xs[0] - 12) xs.unshift(L);
        if (R > xs[xs.length - 1] + 12) xs.push(R);
        return xs;
    },

    cerca: (xs, x) => xs.reduce((m, v, i) => (Math.abs(v - x) < Math.abs(xs[m] - x) ? i : m), 0),

    armar(l, estilo) {
        const tablas = l.partes.flatMap(q => q.bloques.filter(b => b.tipo === 'tabla'));
        const L = Math.min(...l.partes.map(q => q.p.L)), R = Math.max(...l.partes.map(q => q.p.R));
        const xs = this.columnas(tablas, L, R);
        const nc = xs.length - 1;
        const s = { cols: xs.slice(1).map((x, i) => x - xs[i]), filas: [], celdas: [], unidas: [], imagenes: [], ancho: l.partes[0].h.ancho, alto: l.partes[0].h.alto, xs };
        const fila = (alto, y0, y1, parte) => { s.filas.push({ alto: Math.max(3, Math.min(409, alto)), y0, y1, parte }); return s.filas.length - 1; };
        const poner = (f0, f1, c0, c1, datos) => {
            s.celdas.push({ f: f0, c: c0, f1, c1, ...datos });
            if (f1 > f0 || c1 > c0) s.unidas.push([f0, c0, f1, c1]);
        };

        l.partes.forEach((q, np) => {
            let y = null;
            q.bloques.forEach(b => {
                const arriba = this.tope(b);
                if (y !== null && arriba - y > 7 && !b.flota) fila(Math.min(arriba - y, 60), y, arriba, np);
                y = Math.max(y || 0, b.fin);
                if (b.tipo === 'p') {
                    // en excel las imagenes van encima, el color de la caja se le pone a la celda
                    const caja = q.h.flotantes.find(f => f.esFondo && f.color && f.w * f.h < q.h.ancho * q.h.alto * 0.6 && arriba >= f.y - 2 && b.fin <= f.y + f.h + 2);
                    this.parrafo(caja ? { ...b, fondo: caja.color } : b, q.p, xs, fila, poner, np, estilo);
                    return;
                }
                this.tabla(b, xs, fila, poner, np, estilo);
            });
            const im = [...q.h.imagenes, ...q.h.flotantes, ...(q.h.arriba ? [...q.h.arriba.imagenes, ...q.h.arriba.flotantes] : []), ...(q.h.abajo ? [...q.h.abajo.imagenes, ...q.h.abajo.flotantes] : []),
                ...q.h.tablas.flatMap(t => t.celdas.flatMap(c => c.imagenes || []))];
            im.forEach(i => { if (i.bytes && !i.esFondo && i.w * i.h < q.h.ancho * q.h.alto * 0.6 && !(np && q.h.arriba && q.h.arriba.imagenes.includes(i))) s.imagenes.push({ ...i, parte: np }); });
        });
        if (!s.filas.length) fila(15, 0, 15, 0);
        s.imagenes = s.imagenes.map(i => this.lugar(s, i)).filter(Boolean);
        return s;
    },

    // un parrafo suelto, si es corto se deja en una celda y si es largo se combina a lo ancho
    parrafo(b, p, xs, fila, poner, np, estilo) {
        const nc = xs.length - 1;
        if (b.img) { fila(b.img.h + 2, b.arriba, b.fin, np); return; }
        const f = fila(Math.max(b.alto * b.n, 12) + 1, b.arriba, b.fin, np);
        const base = { runs: b.runs, vertical: 'center' };
        if (b.tabs && b.runs.some(r => r.texto && r.texto.includes('\t'))) {
            // cada pedazo cae en la columna donde empieza
            const trozos = [[]];
            b.runs.forEach(r => {
                if (r.texto === undefined) return;
                r.texto.split('\t').forEach((t, i) => { if (i) trozos.push([]); if (t) trozos[trozos.length - 1].push({ ...r, texto: t }); });
            });
            let ult = -1;
            const partes = trozos.filter(t => t.length), xIni = [p.L + b.izq, ...b.tabs.map(t => p.L + t.pos)];
            trozos.forEach((t, i) => {
                if (!t.length) return;
                const der = b.tabs[i - 1] && b.tabs[i - 1].alin === 'right';
                let c = der ? nc - 1 : Math.max(0, this.columnaDe(xs, xIni[i] + 1));
                if (c <= ult) c = ult + 1;
                if (c >= nc) c = nc - 1;
                if (c === ult) return;
                ult = c;
                poner(f, f, c, c, { ...base, runs: t, alin: der ? 'right' : 'left', valor: Valores.leer(t.map(r => r.texto).join('').trim(), estilo) });
            });
            return;
        }
        const largo = Math.max(...b.lineas.map(l => l.x1 - l.x0));
        const c0 = b.alin === 'left' ? this.columnaDe(xs, p.L + b.izq + 1) : 0;
        const resto = p.L + b.izq - xs[c0];
        if (b.alin === 'left' && b.n === 1 && !b.fondo) poner(f, f, c0, c0, { ...base, alin: 'left', sangria: resto > 6 ? Math.round(resto / 8) : 0, libre: largo > xs[c0 + 1] - xs[c0] });
        else poner(f, f, c0, nc - 1, { ...base, alin: b.alin === 'both' ? 'justify' : b.alin, ajusta: b.n > 1, vertical: b.n > 1 ? 'top' : 'center', fondo: b.fondo });
    },

    columnaDe(xs, x) {
        let k = 0;
        while (k < xs.length - 2 && x >= xs[k + 1] - 1.5) k++;
        return k;
    },

    tabla(t, xs, fila, poner, np, estilo) {
        const cs = t.xs.map(x => this.cerca(xs, x));
        for (let i = 1; i < cs.length; i++) if (cs[i] <= cs[i - 1]) cs[i] = Math.min(xs.length - 1, cs[i - 1] + 1);
        const nf = t.ys.length - 1;
        // columnas de texto largo, cada parrafo en su fila para no pasar del alto que aguanta excel
        if (t.libre && nf === 1 && t.ys[1] - t.ys[0] > 120) {
            const filas = [];
            t.celdas.forEach(c => c.bloques.forEach((b, i) => { (filas[i] = filas[i] || []).push({ b, c }); }));
            filas.forEach(g => {
                const f = fila(Math.max(...g.map(({ b }) => b.fin - this.tope(b))) + 4, Math.min(...g.map(({ b }) => this.tope(b))), Math.max(...g.map(({ b }) => b.fin)), np);
                g.forEach(({ b, c }) => {
                    const c0 = cs[c.c0], c1 = Math.max(c0, cs[c.c1 + 1] - 1);
                    poner(f, f, c0, c1, { runs: this.junta([b]), alin: b.alin === 'both' ? 'justify' : b.alin || 'left', ajusta: true, vertical: 'top' });
                });
            });
            return;
        }
        const ids = t.ys.slice(1).map((y, f) => fila(y - t.ys[f], t.ys[f], y, np));
        t.celdas.forEach(c => {
            const c0 = cs[c.c0], c1 = Math.max(c0, cs[c.c1 + 1] - 1);
            const f0 = ids[c.f0], f1 = ids[c.f1];
            const ps = c.bloques.filter(b => b.tipo === 'p' && !b.img);
            const texto = this.texto(c);
            const conBorde = c.bordes && (c.bordes.arriba || c.bordes.abajo || c.bordes.izq || c.bordes.der);
            if (!texto && !conBorde && !c.fondo) return;
            const una = ps.length === 1 && ps[0].n === 1 && c.bloques.length === 1;
            const alin = Acomodo.moda(ps.map(b => [b.alin, b.n])) || 'left';
            const izq = ps.length ? Math.min(...ps.map(b => b.izq + Math.min(0, b.primera))) : 0;
            const cabe = una ? ps[0].lineas[0].x1 - ps[0].lineas[0].x0 < c.w - 1 : false;
            poner(f0, f1, c0, c1, {
                runs: this.junta(c.bloques), alin: alin === 'both' ? 'justify' : alin, vertical: c.vertical === 'top' ? 'top' : c.vertical === 'bottom' ? 'bottom' : 'center',
                ajusta: !una || !cabe && !t.libre, fondo: c.fondo, bordes: c.bordes, gira: c.gira, sangria: alin === 'left' && izq > 6 ? Math.round(izq / 8) : 0,
                valor: una || c.bloques.length === 1 && ps.length === 1 ? Valores.leer(texto.trim(), estilo, this.contable(ps[0])) : null,
            });
        });
    },

    // el simbolo de moneda pegado a la izquierda y el numero a la derecha
    contable(b) {
        return !!(b && b.tabs && b.tabs.length === 1);
    },

    // junta los parrafos de una celda con saltos de renglon
    junta(bloques) {
        const out = [];
        bloques.forEach(b => {
            const runs = b.tipo === 'tabla' ? b.celdas.flatMap((c, i) => { const r = this.junta(c.bloques); return r.length ? [...(i ? [{ texto: ' ' }] : []), ...r] : []; }) : b.img ? [] : b.runs || [];
            if (!runs.length) return;
            if (out.length) out.push({ texto: '\n' });
            runs.forEach(r => {
                if (r.salto) out.push({ texto: '\n' });
                else if (!r.guion) out.push({ ...r, texto: r.texto.replace(/\t/g, ' ') });
            });
        });
        return out;
    },

    // en que celda empieza una imagen
    lugar(s, i) {
        let c = 0;
        while (c < s.cols.length - 1 && i.x >= s.xs[c + 1]) c++;
        const k = s.filas.findIndex(f => f.parte === i.parte && i.y < f.y1);
        const f = k < 0 ? s.filas.length - 1 : k, r = s.filas[f];
        return { ...i, c, dx: Math.max(0, i.x - s.xs[c]), f, dy: k < 0 ? r.alto : Math.max(0, Math.min(r.alto - 0.5, i.y - r.y0)) };
    },
};

// decide si un texto es numero, dinero, porcentaje o fecha
// lo que parece codigo se queda como texto para no perder ceros ni digitos
const Valores = {
    // como escribe los decimales y las fechas este documento
    estilo(hojas) {
        let coma = 0, punto = 0, mesDia = 0;
        hojas.forEach(h => [...h.segs, ...h.tablas.flatMap(t => t.celdas.flatMap(c => c.segs || []))].forEach(s => s.palabras.forEach(({ t }) => {
            const n = t.replace(/^[^\d(-]+|[^\d)]+$/g, '');
            if (/^\(?-?\d{1,3}(\.\d{3})+,\d{1,2}\)?$/.test(n) || /^\d{1,3}(\.\d{3}){2,}$/.test(n)) coma += 3;
            else if (/^\d+,\d{1,2}$/.test(n) || /^\d+,\d{4,}$/.test(n)) coma++;
            else if (/^\(?-?\d{1,3}(,\d{3})+(\.\d+)?\)?$/.test(n)) punto += 2;
            else if (/^\d+\.\d{1,2}$/.test(n)) punto++;
            const f = n.match(/^(\d{1,2})[/-](\d{1,2})[/-]\d{4}$/);
            if (f && +f[2] > 12 && +f[1] <= 12) mesDia++;
        })));
        return { coma: coma > punto, mesDia: mesDia > 0 };
    },

    leer(t, estilo, contable) {
        if (!t || t.length > 32 || !/\d/.test(t) || /\n/.test(t)) return null;
        const f = t.match(/^(\d{1,2})([/-])(\d{1,2})\2(\d{4})$/);
        if (f) {
            const [d, m] = estilo.mesDia ? [+f[3], +f[1]] : [+f[1], +f[3]], a = +f[4];
            const u = Date.UTC(a, m - 1, d), v = new Date(u);
            if (a < 1901 || a > 2200 || v.getUTCMonth() !== m - 1 || v.getUTCDate() !== d) return null;
            const D = f[1].length === 2 || f[3].length === 2 ? 'dd' : 'd', M = D === 'dd' ? 'mm' : 'm', s = f[2] === '-' ? '\\-' : '/';
            return { v: Math.round(u / 86400000) + 25569, fmt: estilo.mesDia ? `${M}${s}${D}${s}yyyy` : `${D}${s}${M}${s}yyyy` };
        }
        const m = t.match(/^(\()?\s*([-\u2212\u2013])?\s*(Q\.?|US\$|USD|GTQ|\$|\u20AC|\u00A3|\u00A5|L\.|C\$|MXN|EUR)?(\s*)([-\u2212\u2013])?\s*([\d.,\u00A0' ]*\d)\s*(%|\u20AC)?\s*(-)?(\))?$/);
        if (!m) return null;
        const [, par, menos1, moneda = '', aire, menos2, cuerpo, tras = '', menos3, cierra] = m;
        if (!!par !== !!cierra) return null;
        const mil = estilo.coma ? '.' : ',', dec = estilo.coma ? ',' : '.';
        const limpio = cuerpo.replace(/\u00A0/g, ' ');
        const esc = c => (c === '.' ? '\\.' : c);
        const con = new RegExp(`^\\d{1,3}(${esc(mil)}\\d{3})+(${esc(dec)}\\d+)?$`), sin = new RegExp(`^\\d+(${esc(dec)}\\d+)?$`), espacios = new RegExp(`^\\d{1,3}( \\d{3})+(${esc(dec)}\\d+)?$`);
        const miles = con.test(limpio) || espacios.test(limpio);
        if (!miles && !sin.test(limpio)) return null;
        const [entero, decimales = ''] = limpio.split(dec);
        const digitos = entero.replace(/\D/g, '');
        // 0045 es un codigo, y con mas de 11 digitos es un dpi o una cuenta
        if (digitos.length > 1 && digitos[0] === '0' || digitos.length > 11 && !miles) return null;
        // 2456 78901 0101 y 55 123 456 789 tampoco son cantidades
        if (espacios.test(limpio) && !decimales && !moneda && !tras) return null;
        const pct = tras === '%';
        let v = Number(`${digitos}.${decimales || 0}`);
        if (!isFinite(v)) return null;
        const neg = !!(par || menos1 || menos2 || menos3);
        if (neg) v = -v;
        if (pct) v = Number((v / 100).toPrecision(15));
        const num = (miles ? '#,##0' : '0') + (decimales ? '.' + '0'.repeat(Math.min(decimales.length, 10)) : '');
        const pre = moneda ? `"${moneda}"${contable ? '* ' : aire ? '\\ ' : ''}` : '', pos = pct ? '%' : tras ? `"${tras}"` : '';
        const fmt = `${pre}${num}${pos}`;
        return { v, fmt: par ? `${fmt};\\(${fmt}\\)` : menos1 || menos2 || menos3 ? `${fmt};\\-${fmt}` : fmt };
    },
};
if (typeof module !== 'undefined') module.exports = { Rejilla, Valores };
