// una hoja escaneada se lee con ocr y se deja igual que si el pdf trajera el texto
// asi word y excel usan el mismo acomodo para todo
const Escaneo = {
    // las que se prueban para reconocer la letra, las de windows solo si estan instaladas
    RARAS: { 'Cambria': 1.04, 'Georgia': 1.15, 'Garamond': 1.15, 'Century Gothic': 1.25, 'Arial Narrow': 1.1, 'Tahoma': 1.05, 'Verdana': 1.05 },
    LETRAS: ['Arial', 'Times New Roman', 'Calibri', 'Cambria', 'Georgia', 'Century Gothic', 'Arial Narrow', 'Courier New', 'Verdana', 'Tahoma', 'Garamond'],
    // el ocr da la caja de la tinta y no el ancho completo de la letra
    ORILLA: 0.07,

    renglones(palabras) {
        const m = new Map();
        palabras.forEach(p => {
            const k = `${p.celda || 0}.${p.bloque}.${p.par}.${p.linea}`;
            if (!m.has(k)) m.set(k, []);
            m.get(k).push(p);
        });
        return [...m.values()].map(ps => ({ ps: ps.sort((a, b) => a.x - b.x) }));
    },

    // el modelo en espanol no trae la arroba y la lee como O
    correo(t) {
        return /^[\w.-]+@/.test(t) ? t : t.replace(/^([a-z][a-z0-9._-]{1,30})[O0©G®€Ó(]([a-z0-9-]{2,}(\.[a-z0-9-]+)*\.(com|gob|org|net|edu|gt|es|mx)(\.gt)?)([.,;]?)$/, '$1@$2$6');
    },

    // tamano aproximado de la letra segun que tan alta es la palabra
    cuerpo(p) {
        const t = p.texto, arriba = /[ÁÉÍÓÚÑÜ]/.test(t) ? 0.9 : /[A-Z0-9bdfhkláéíóúñ¿¡!?]/.test(t) ? 0.71 : /[tij]/.test(t) ? 0.66 : 0.5;
        return Math.max(1, p.h / (arriba + (/[gjpqyQ]/.test(t) ? 0.21 : /[,;]/.test(t) ? 0.13 : 0)));
    },

    // que tan grueso saldria el trazo de esa palabra bien impresa, normal y en negrita
    muestra(texto, familia, px) {
        const clave = `${familia}|${Math.round(px)}|${texto}`;
        this._muestras = this._muestras || new Map();
        if (this._muestras.has(clave)) return this._muestras.get(clave);
        if (!this._lienzo) this._lienzo = document.createElement('canvas');
        const c = this._lienzo, cx = c.getContext('2d', { willReadFrequently: true });
        const medir = estilo => {
            const letra = `${estilo} ${Math.round(px)}px "${familia}", Arial, sans-serif`;
            cx.font = letra;
            c.width = Math.ceil(cx.measureText(texto).width) + 8; c.height = Math.ceil(px * 1.6);
            cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height);
            cx.fillStyle = '#000'; cx.font = letra;
            cx.fillText(texto, 4, px * 1.15);
            return Maqueta.trazo(Maqueta.grises(cx.getImageData(0, 0, c.width, c.height)), 0, 0, c.width, c.height);
        };
        const r = { normal: medir('normal'), negrita: medir('bold') };
        this._muestras.set(clave, r);
        return r;
    },

    // compara el trazo de cada palabra contra la misma palabra impresa, asi no importa si va en mayusculas o son numeros
    negritas(lineas, escala) {
        const v = [];
        lineas.forEach(l => l.ps.forEach(p => {
            p.peso = null;
            if (p.oscura || !p.trazo || p.conf < 40 || !/[\p{L}\p{N}]/u.test(p.texto)) return;
            const m = this.muestra(p.texto, l.familia, l.tam * escala);
            if (!m.normal || m.negrita < m.normal * 1.08) return;
            // 0 es normal y 1 es negrita
            p.normal = m.normal; p.salto = m.negrita - m.normal;
            v.push(p);
        }));
        if (v.length < 6) return;
        // lo que engorda o adelgaza el escaner se saca de toda la hoja
        const extra = Acomodo.mediana(v.filter(p => p.texto.length >= 3).map(p => p.trazo - p.normal));
        v.forEach(p => { p.peso = (p.trazo - p.normal - extra) / p.salto; });
        lineas.forEach(l => {
            const con = l.ps.filter(p => p.peso !== null), n = con.reduce((s, p) => s + p.texto.length, 0);
            if (!n || l.ps[0].oscura) return;
            l.peso = con.reduce((s, p) => s + p.peso * p.texto.length, 0) / n; l.largo = n;
        });
        const conPeso = lineas.filter(l => l.peso !== undefined);
        conPeso.forEach(l => {
            let media = l.peso;
            // en una tabla la duda la resuelven las otras celdas de la misma fila
            if (l.ps[0].celda && media > 0.4 && media < 1) {
                const y = l.ps[0].y + l.ps[0].h / 2;
                const fila = conPeso.filter(o => o !== l && o.ps[0].celda && o.ps[0].celda !== l.ps[0].celda && o.ps[0].y < y && o.ps[0].y + o.ps[0].h > y);
                if (fila.length > 1) media = (media + Acomodo.mediana(fila.map(o => o.peso)) * 2) / 3;
            }
            l.negrita = media > (l.largo < 4 ? 0.75 : 0.55);
            l.ps.forEach((p, i) => {
                // las etiquetas con dos puntos al empezar el renglon suelen ir en negrita
                const titulo = i < 2 && /..:$/.test(p.texto);
                p.negrita = l.negrita ? !(p.peso !== null && p.texto.length >= 4 && p.peso < 0.2) : p.peso !== null && (titulo ? p.peso > 0.6 : p.texto.length >= 4 && p.peso > 0.8);
            });
            // las cortas y las dudosas siguen a sus vecinas
            for (let vuelta = 0; vuelta < 2; vuelta++) l.ps.forEach((p, i) => {
                const a = l.ps[i - 1], b = l.ps[i + 1];
                if (p.negrita || p.peso === null || p.peso < 0.5) return;
                if (a && a.negrita && (p.peso > 0.7 || b && b.negrita) || b && b.negrita && p.peso > 0.7) p.negrita = true;
            });
        });
    },

    // la linea donde se apoyan las letras, sin contar las que tienen cola
    base(l) {
        const sin = l.ps.filter(p => !/[gjpqyQ,;()[\]{}|_@$/\\]/.test(p.texto));
        if (sin.length) return Acomodo.mediana(sin.map(p => p.y + p.h));
        return Acomodo.mediana(l.ps.map(p => p.y + p.h - (/[gjpqy]/.test(p.texto) ? 0.27 : 0.13) * p.h));
    },

    // reconoce la letra por lo que mide cada palabra, cada fuente reparte distinto el ancho
    fuente(lineas, escala) {
        const util = p => p.conf > 70 && p.texto.length >= 3 && /[a-záéíóúñ]/i.test(p.texto);
        const alta = p => util(p) && /[A-Zbdfhkl]/.test(p.texto) && !/[ÁÉÍÓÚÑgjpqyQ]/.test(p.texto);
        // las celdas de una sola palabra se juntan con las del mismo alto
        const grupos = [], solas = new Map();
        lineas.forEach(l => {
            const v = l.ps.filter(util).map(p => ({ p, negrita: l.negrita }));
            if (v.length > 1) { grupos.push(v); return; }
            if (!v.length || !alta(v[0].p)) return;
            const k = `${Math.round(v[0].p.h / 2)}${l.negrita}`;
            if (!solas.has(k)) solas.set(k, []);
            solas.get(k).push(v[0]);
        });
        solas.forEach(v => { if (v.length > 1) grupos.push(v); });
        const pesos = {};
        let mejor = null;
        for (const f of this.LETRAS) {
            let suma = 0, peso = 0;
            let desfase = 0, cuantas = 0;
            grupos.forEach(v => {
                const rs = [];
                v.forEach(({ p, negrita }) => {
                    const a = Fuentes.ancho(p.texto, f, negrita);
                    if (a) rs.push({ r: Math.log(p.w / escala / (a - this.ORILLA)), n: Math.sqrt(p.texto.length), p });
                });
                if (rs.length < 2) return;
                const m = Acomodo.mediana(rs.map(q => q.r));
                rs.forEach(q => { suma += Math.min(0.15, Math.abs(q.r - m)) * q.n; peso += q.n; });
                rs.forEach(q => { const a = Fuentes.alto(q.p.texto, f); if (a) { desfase += Math.min(0.3, Math.abs(m - Math.log(q.p.h / escala / a))); cuantas++; } });
            });
            if (peso < 10) continue;
            // las que casi nadie usa necesitan ganar con ventaja
            const error = (suma / peso + (cuantas ? desfase / cuantas : 0.1) * 0.25) * (this.RARAS[f] || 1);
            pesos[f] = error;
            if (!mejor || error < mejor.error) mejor = { f, error };
        }
        // si casi empatan se queda con las que mas se usan en la oficina
        if (mejor) for (const f of ['Arial', 'Times New Roman', 'Calibri']) if (pesos[f] < mejor.error * 1.03) { mejor = { f, error: pesos[f] }; break; }
        return mejor;
    },

    // casi todo va en una sola letra, pero una tabla puede traer otra
    fuentes(lineas, escala) {
        const una = this.fuente(lineas, escala) || { f: 'Arial', error: 1 };
        lineas.forEach(l => { l.familia = una.f; });
        const raras = lineas.filter(l => { this.medida(l, escala); return l.porAlto && l.porAncho && l.letras >= 4 && Math.abs(Math.log(l.porAncho / l.porAlto)) > 0.085; });
        if (raras.length < 3 && raras.reduce((s, l) => s + l.letras, 0) < 40) return;
        const otra = this.fuente(raras, escala);
        if (!otra || otra.f === una.f) return;
        // y sus vecinos de la misma tabla van con ella
        const conCelda = new Set(raras.filter(l => l.ps[0].celda).map(() => 1)).size && raras.filter(l => l.ps[0].celda).length > lineas.filter(l => l.ps[0].celda).length * 0.5;
        lineas.forEach(l => { if (raras.includes(l) || conCelda && l.ps[0].celda) l.familia = otra.f; });
    },

    // tamano segun el ancho y segun el alto de las palabras
    medida(l, escala) {
        const v = [];
        l.ps.forEach(p => {
            const a = Fuentes.ancho(p.texto, l.familia, l.negrita);
            if (a && p.conf > 40 && p.texto.length >= 2) v.push([p.w / escala / Math.max(0.2, a - this.ORILLA), p.texto.length]);
        });
        const altas = l.ps.map(p => [p.h, Fuentes.alto(p.texto, l.familia)]).filter(q => q[1]).map(([h, a]) => h / escala / a);
        l.porAlto = Acomodo.mediana(altas);
        l.letras = v.reduce((s, q) => s + q[1], 0);
        l.porAncho = v.length ? Acomodo.mediana(v.flatMap(([x, n]) => new Array(n).fill(x))) : 0;
    },

    // tamano de cada renglon por el ancho de sus palabras, los que casi son iguales se emparejan
    tamanos(lineas, escala) {
        lineas.forEach(l => {
            this.medida(l, escala);
            const { porAlto, porAncho, letras } = l;
            l.letras = Math.max(1, letras);
            l.seguro = porAlto && porAncho && letras >= 4 && Math.abs(Math.log(porAncho / porAlto)) < 0.15;
            // con pocas letras el ancho engana, se toma en cuenta el alto
            l.tam = letras < 6 && porAlto && porAncho ? (porAncho + porAlto) / 2 : porAncho || porAlto || 0;
        });
        const peso = ls => ls.flatMap(l => new Array(Math.min(60, l.letras)).fill(l.tam));
        const comun = Acomodo.mediana(peso(lineas.filter(l => l.seguro))) || Acomodo.mediana(peso(lineas)) || 11;
        // si el ancho y el alto no dicen lo mismo se cree al que se parece al resto de la hoja
        lineas.forEach(l => {
            if (l.seguro || !l.tam) { l.tam = l.tam || comun; return; }
            const ops = [l.porAncho, l.porAlto].filter(Boolean);
            l.tam = Math.max(4, ops.sort((a, b) => Math.abs(Math.log(a / comun)) - Math.abs(Math.log(b / comun)))[0]);
        });
        // en una tabla casi todo lleva el mismo tamano, solo cambia si esta claro
        const enTabla = lineas.filter(l => l.ps[0].celda), medio = Acomodo.mediana(peso(enTabla));
        enTabla.forEach(l => { if (!l.seguro || l.letras < 6 && Math.abs(l.tam / medio - 1) < 0.35) l.tam = medio; });
        const orden = lineas.slice().sort((a, b) => a.tam - b.tam);
        const grupos = [];
        orden.forEach(l => {
            const g = grupos[grupos.length - 1];
            if (g && l.tam < g[0].tam * 1.13 && l.tam - g[g.length - 1].tam < l.tam * 0.05) g.push(l); else grupos.push([l]);
        });
        grupos.forEach(g => {
            const t = Acomodo.mediana(g.flatMap(l => new Array(Math.min(80, l.letras)).fill(l.tam)));
            const redondo = Math.round(t * 2) / 2, entero = Math.round(t);
            // casi nadie usa 10.5 o 11.5, solo si esta claro
            g.forEach(l => { l.tam = Math.abs(t - entero) < 0.32 ? entero : redondo; });
        });
    },

    // el ocr lee la vineta como cualquier cosa, por su forma se sabe que es un puntito
    vineta(l, escala) {
        const [p, q] = l.ps;
        if (!q || p.texto.length > 2 || /[A-Z0-9]/.test(p.texto)) return;
        const t = l.tam * escala, base = this.base({ ps: l.ps.slice(1) }), centro = base - p.y - p.h / 2;
        if (p.h < t * 0.52 && p.w < t * 0.6 && p.w > p.h * 0.6 && centro > t * 0.12 && centro < t * 0.5 && q.x - p.x - p.w > t * 0.25) p.texto = '\u2022';
    },

    // color de la tinta, lo oscuro es negro y lo que tiene color se respeta
    color(img, r, oscura) {
        const d = img.data, v = [];
        const paso = Math.max(1, Math.floor(r.w * r.h / 1500));
        let k = 0;
        for (let y = Math.round(r.y); y < r.y + r.h; y++) for (let x = Math.round(r.x); x < r.x + r.w; x++) {
            if (k++ % paso) continue;
            const p = (y * img.width + x) * 4;
            v.push([d[p] * 299 + d[p + 1] * 587 + d[p + 2] * 114, d[p], d[p + 1], d[p + 2]]);
        }
        v.sort((a, b) => (oscura ? b[0] - a[0] : a[0] - b[0]));
        const n = Math.max(3, Math.floor(v.length * 0.08)), m = [0, 0, 0];
        v.slice(0, n).forEach(q => { m[0] += q[1] / n; m[1] += q[2] / n; m[2] += q[3] / n; });
        const c = m.map(Math.round);
        if (oscura) return Math.min(...c) > 190 ? [255, 255, 255] : c;
        return Math.max(...c) - Math.min(...c) > 48 ? c : Math.max(...c) > 95 ? c.map(() => Math.round((c[0] + c[1] + c[2]) / 3)) : [0, 0, 0];
    },

    // rayas de las tablas con su color y su grueso
    raya(img, g, horizontal, f, a, b, escala) {
        const W = g.width, H = g.height;
        const lum = (k, d) => { const x = horizontal ? k : f + d, y = horizontal ? f + d : k; return x < 0 || y < 0 || x >= W || y >= H ? 255 : g.lum[Math.round(y) * W + Math.round(x)]; };
        const gruesos = [], colores = [];
        for (let i = 1; i < 24; i++) {
            const k = a + (b - a) * i / 24;
            let mejor = 255, en = 0;
            for (let d = -5; d <= 5; d++) { const v = lum(k, d); if (v < mejor) { mejor = v; en = d; } }
            if (mejor > 215) continue;
            const corte = (mejor + 255) / 2;
            let n = 1;
            for (let d = en + 1; d < en + 14 && lum(k, d) < corte; d++) n++;
            for (let d = en - 1; d > en - 14 && lum(k, d) < corte; d--) n++;
            // pegada a un fondo oscuro no se puede medir
            if (n < 11) gruesos.push(n);
            const x = Math.round(horizontal ? k : f + en), y = Math.round(horizontal ? f + en : k), p = (Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))) * 4;
            colores.push([img.data[p], img.data[p + 1], img.data[p + 2]]);
        }
        if (colores.length < 6) return null;
        let c = [0, 1, 2].map(i => Acomodo.mediana(colores.map(q => q[i])));
        const px = gruesos.length > 3 ? Acomodo.mediana(gruesos) : 1;
        // una raya negra delgadita sale gris en el escaneo
        if (Math.max(...c) - Math.min(...c) < 40) c = Math.max(...c) < (px <= 3 ? 190 : 130) ? [0, 0, 0] : c;
        return { grueso: px <= 3 ? 0.5 : px <= 5 ? 1 : px / escala, color: c, n: colores.length };
    },

    // una raya de verdad no tiene cortes, las letras de un renglon si
    continua(g, s) {
        const W = g.width, H = g.height;
        let dentro = 0, total = 0, hueco = 0, peor = 0;
        for (let k = Math.ceil(s.a) + 2; k < s.b - 2; k++) {
            let min = 255;
            for (let d = -2; d <= 2; d++) {
                const x = s.horizontal ? k : Math.round(s.f) + d, y = s.horizontal ? Math.round(s.f) + d : k;
                if (x >= 0 && y >= 0 && x < W && y < H) min = Math.min(min, g.lum[y * W + x]);
            }
            total++;
            if (min < 190) { dentro++; hueco = 0; } else peor = Math.max(peor, ++hueco);
        }
        return total > 20 && dentro > total * 0.97 && peor < 8;
    },

    // arma lo mismo que da lector.js pero con lo que leyo el ocr
    lectura({ palabras, tablas, regiones, sueltas, img, g, escala, ancho, alto }) {
        const pt = v => v / escala;
        const lec = { ancho, alto, letras: [], trazos: [], rellenos: [], imagenes: [], dibujos: [], giro: 0 };
        const lineas = this.renglones(palabras);
        const clara = palabras.filter(p => !p.oscura);
        clara.forEach(p => { p.tinta = Maqueta.trazo(g, Math.round(p.x), Math.round(p.y), Math.round(p.w), Math.round(p.h)); p.trazo = p.tinta; p.tinta /= this.cuerpo(p); });
        // con los signos solos no se sabe si es negrita
        const alta = p => /[\p{L}\p{N}]/u.test(p.texto);
        // los numeros tienen otro trazo que las letras, cada quien contra los suyos
        const num = p => /^[\d.,$%Q()-]+$/.test(p.texto);
        const medLetra = Acomodo.mediana(clara.filter(p => p.texto.length >= 3 && alta(p) && !num(p)).map(p => p.tinta)) || 0.12;
        const medNum = Acomodo.mediana(clara.filter(p => p.texto.length >= 2 && num(p)).map(p => p.tinta)) || medLetra;
        clara.forEach(p => { p.tinta /= num(p) ? Math.max(medNum, medLetra * 0.8) : medLetra; });
        const med = 1;
        const gruesa = ps => { const v = ps.filter(p => p.tinta !== undefined && alta(p)); return v.length ? Acomodo.mediana((v.filter(p => p.texto.length >= 2).length ? v.filter(p => p.texto.length >= 2) : v).map(p => p.tinta)) : med; };
        lineas.forEach(l => { l.negrita = l.ps[0].oscura ? true : gruesa(l.ps) > med * (l.ps.every(num) ? 1.24 : 1.17); });
        this.fuentes(lineas, escala);
        this.tamanos(lineas, escala);
        // ya con la letra y el tamano se sabe mejor cuales son negritas
        this.negritas(lineas, escala);
        this.fuentes(lineas, escala);
        this.tamanos(lineas, escala);
        let orden = 0;
        lineas.forEach(l => {
            l.ps.forEach(p => { p.texto = this.correo(p.texto); });
            const y = pt(this.base(l)), familia = l.familia;
            this.vineta(l, escala);
            l.ps.forEach((p, i) => {
                const negrita = p.negrita === undefined ? l.negrita : p.negrita;
                const a = l.ps[i - 1];
                const x = pt(p.x), x1 = pt(p.x + p.w);
                if (a) lec.letras.push({ t: ' ', espacio: true, x: pt(a.x + a.w), x1: x, y, y1: y, tam: l.tam, ang: 0, fijo: { familia, negrita, cursiva: false }, color: [0, 0, 0], sep: 0, orden: ++orden });
                lec.letras.push({ t: p.texto, espacio: false, x, x1, y, y1: y, tam: l.tam, ang: 0, fijo: { familia, negrita, cursiva: false }, color: this.color(img, p, p.oscura), sep: 0, orden: ++orden, conf: p.conf });
            });
        });
        const trazo = (horizontal, f, a, b, r) => lec.trazos.push({ horizontal, f: pt(f), a: pt(a), b: pt(b), grueso: r.grueso, color: r.color, invisible: !!r.invisible, guiones: false, orden: ++orden });
        tablas.forEach(t => t.celdas.forEach(c => {
            [[true, c.y, c.x, c.x + c.w], [true, c.y + c.h, c.x, c.x + c.w], [false, c.x, c.y, c.y + c.h], [false, c.x + c.w, c.y, c.y + c.h]].forEach(([h, f, a, b]) => {
                const r = this.raya(img, g, h, f, a, b, escala);
                // sin tinta la celda sigue existiendo pero sin su borde
                trazo(h, f, a, b, r || { grueso: 0.25, color: [255, 255, 255], invisible: true });
            });
            if (c.fondo && Math.min(...c.fondo) < 232) lec.rellenos.push({ x: pt(c.x), y: pt(c.y), w: pt(c.w), h: pt(c.h), color: c.fondo, orden: ++orden, solido: true });
        }));
        sueltas.forEach(s => trazo(s.horizontal, s.f, s.a, s.b, s));
        regiones.forEach(r => lec.imagenes.push({ x: pt(r.x), y: pt(r.y), w: pt(r.w), h: pt(r.h), orden: ++orden, original: false }));
        return lec;
    },
};
if (typeof module !== 'undefined') module.exports = Escaneo;

Object.assign(app, {
    AUMENTO_CELDA: 1.67,

    async aPng(canvas) { return (await new Promise(r => canvas.toBlob(r, 'image/png'))).arrayBuffer(); },

    // lee cada celda por separado, antes se borran las rayas para que no se peguen a las letras
    async palabrasDeCeldas(tablas, fino, img, g) {
        const todas = tablas.flatMap(t => t.celdas), F = this.AUMENTO_CELDA, M = 1;
        const grande = document.createElement('canvas');
        grande.width = fino.width; grande.height = fino.height;
        const gx = grande.getContext('2d');
        gx.drawImage(fino, 0, 0);
        todas.forEach(c => {
            c.fondo = Tablas.fondo(img, c);
            c.oscura = (c.fondo[0] * 299 + c.fondo[1] * 587 + c.fondo[2] * 114) / 1000 < 125;
        });
        todas.forEach(c => {
            gx.lineWidth = 3.4 * F;
            gx.strokeStyle = `rgb(${c.fondo.join(',')})`;
            gx.save();
            gx.beginPath(); gx.rect(c.x * F, c.y * F, c.w * F, c.h * F); gx.clip();
            gx.strokeRect(c.x * F, c.y * F, c.w * F, c.h * F);
            gx.restore();
            if (!c.oscura) return;
            // letra clara sobre fondo oscuro se invierte porque asi lee mejor
            gx.globalCompositeOperation = 'difference';
            gx.fillStyle = '#fff';
            gx.fillRect(c.x * F, c.y * F, c.w * F, c.h * F);
            gx.globalCompositeOperation = 'source-over';
        });
        const buffer = await this.aPng(grande);
        const tintas = todas.map(c => Tablas.tinta(g, c, c.fondo));
        // con aire alrededor lee mejor, solo se pega a la orilla si el texto llega hasta alla
        const zona = (c, t) => {
            const izq = t && t.x <= c.x + 8 ? M : 5, der = t && t.x + t.w >= c.x + c.w - 8 ? M : 5, arr = t && t.y <= c.y + 8 ? M : 5, aba = t && t.y + t.h >= c.y + c.h - 8 ? M : 5;
            return { x: Math.round((c.x + izq) * F), y: Math.round((c.y + arr) * F), w: Math.round(Math.max(8, c.w - izq - der) * F), h: Math.round(Math.max(8, c.h - arr - aba) * F) };
        };
        const { tsvs } = await this.ocrPedir('zonas', buffer.slice(0), { zonas: todas.map((c, i) => zona(c, tintas[i])) });
        const limpiar = (tsv, c, i) => Maqueta.leerTsv(tsv).filter(p => p.conf >= 20 && /[A-Za-z0-9ÁÉÍÓÚÑáéíóúñ¿¡%$.,-]/.test(p.texto))
            .map(p => ({ ...p, x: p.x / F, y: p.y / F, w: p.w / F, h: p.h / F, celda: i + 1, oscura: c.oscura })).filter(p => this.conTinta(g, p, c));
        const leidas = todas.map((c, i) => (tintas[i] ? limpiar(tsvs[i], c, i) : []));
        // segunda leida bien pegada al texto, para las que no salieron y las dudosas
        const releer = async (lista, letras) => {
            if (!lista.length) return;
            const P = 6;
            const r = await this.ocrPedir('zonas', buffer.slice(0), {
                zonas: lista.map(i => { const t = tintas[i]; return { x: Math.round((t.x - P) * F), y: Math.round((t.y - P) * F), w: Math.round((t.w + P * 2) * F), h: Math.round((t.h + P * 2) * F) }; }),
                modos: lista.map(i => (tintas[i].w < tintas[i].h * 1.35 ? '10' : '7')), letras,
            });
            lista.forEach((i, k) => {
                const n = limpiar(r.tsvs[k], todas[i], i), nota = v => (v.length ? Acomodo.mediana(v.map(p => p.conf)) : 0);
                const sirve = !letras || /^[\d.,\-/%()Q$ ]*\d[\d.,\-/%()Q$ ]*$/.test(n.map(p => p.texto).join(' '));
                const una = tintas[i].w < tintas[i].h * 1.35 && n.length === 1 && n[0].texto.length === 1;
                if (n.length && sirve && (letras || una || !leidas[i].length || nota(n) > nota(leidas[i]) - 12)) leidas[i] = n;
            });
        };
        const texto = i => leidas[i].map(p => p.texto).join(' ');
        const chica = t => t && t.h < 40 && t.h > 5;
        await releer(todas.map((c, i) => i).filter(i => chica(tintas[i]) && (!leidas[i].length || tintas[i].w < tintas[i].h * 1.35 && texto(i).length > 1)));
        // si quedo tinta que nadie leyo falta una palabra, se lee otra vez el renglon completo
        const falta = i => tintas[i] && leidas[i].length ? this.tintaSuelta(g, todas[i], tintas[i], leidas[i]) : 0;
        const cortadas = todas.map((c, i) => i).filter(i => tintas[i] && tintas[i].h < 40 && falta(i) > 0.12);
        const antes = new Map(cortadas.map(i => [i, { ps: leidas[i], falta: falta(i) }]));
        cortadas.forEach(i => { leidas[i] = []; });
        await releer(cortadas);
        cortadas.forEach(i => { const a = antes.get(i); if (!leidas[i].length || falta(i) >= a.falta) leidas[i] = a.ps; });
        const incompletas = new Set(todas.map((c, i) => i).filter(i => tintas[i] && tintas[i].h < 40 && falta(i) > 0.12));
        // en una columna de numeros lo que no parece numero se lee otra vez solo con digitos
        let ini = 0;
        const dudosas = [];
        tablas.forEach(t => {
            const ids = t.celdas.map((c, k) => ini + k);
            for (let k = 0; k < t.xs.length - 1; k++) {
                const col = ids.filter(i => todas[i].c0 === k && todas[i].c1 === k && todas[i].f0 > 0 && tintas[i]);
                const esNum = i => /^[\d.,\-/%()$ ]*\d[\d.,\-/%()$ ]*$/.test(texto(i).replace(/^Q/, ''));
                const nums = col.filter(esNum);
                if (col.length < 4 || nums.length < col.length * 0.7) continue;
                const largo = Acomodo.moda(nums.map(i => [texto(i).length, 1])), fijo = nums.filter(i => texto(i).length === largo).length > nums.length * 0.85;
                const decimal = nums.filter(i => /\.\d\d$/.test(texto(i))).length > nums.length * 0.8;
                const conQ = col.filter(i => /^Q/.test(texto(i))).length > col.length * 0.6;
                col.forEach(i => {
                    // la Q de quetzales a veces la lee como O o como 0
                    if (conQ && leidas[i].length > 1 && /^[O0]$/.test(leidas[i][0].texto)) leidas[i][0].texto = 'Q';
                    if (chica(tintas[i]) && (!esNum(i) && !/^Q/.test(texto(i)) || fijo && texto(i).length !== largo || decimal && !/\.\d\d$/.test(texto(i))) && !/[A-Za-z]{4,}/.test(texto(i))) { dudosas.push(i); if (decimal) (dudosas.decimal = dudosas.decimal || new Set()).add(i); }
                });
            }
            ini += t.celdas.length;
        });
        await releer(dudosas, '0123456789.,-/%Q');
        // 250,61 en una columna donde todos llevan punto
        dudosas.forEach(i => { const u = leidas[i][leidas[i].length - 1]; if (u && /^[\d,]*,\d\d$/.test(u.texto) && dudosas.decimal && dudosas.decimal.has(i)) u.texto = u.texto.replace(/,(\d\d)$/, '.$1'); });
        // lo que ni asi cuadra con su columna se avisa para que alguien lo revise
        const raras = new Set(dudosas.filter(i => leidas[i].length && (dudosas.decimal && dudosas.decimal.has(i) ? !/\.\d\d\)?$/.test(texto(i)) : !/^Q? ?[\d.,\-/%()$ ]*\d[\d.,\-/%()$ ]*$/.test(texto(i)))));
        // la misma letra repetida en una celda donde solo cabe una, como una X de un formulario
        todas.forEach((c, i) => { const p = leidas[i][0]; if (p && leidas[i].length === 1 && tintas[i].w < tintas[i].h * 1.35 && /^([a-z])\1+$/i.test(p.texto)) p.texto = p.texto[0].toUpperCase(); });
        grande.width = 0; grande.height = 0;
        const palabras = [], recortes = [];
        let sinLeer = 0;
        todas.forEach((c, i) => {
            const tinta = tintas[i], ps = leidas[i];
            // el ocr inventa letras en celdas vacias, sin tinta no se le cree
            if (!tinta) return;
            // tinta alta que no se lee bien es una firma o un sello, va como imagen
            if (tinta.h > 26 && (!ps.length || Acomodo.mediana(ps.map(p => p.conf)) < 60)) { recortes.push(tinta); return; }
            // si no se pudo leer va el pedazo original para que el dato no se pierda
            if (!ps.length && tinta.n > 25 && tinta.h > 9 && tinta.w > 5) { recortes.push(tinta); sinLeer++; return; }
            ps.forEach((p, k) => { p.fila = c.f0 + 1; p.rara = raras.has(i) || incompletas.has(i) && k === 0; });
            palabras.push(...ps);
        });
        return { palabras, recortes, sinLeer };
    },

    // que parte de la tinta de la celda quedo afuera de las palabras leidas
    tintaSuelta(g, c, t, ps) {
        const base = (c.fondo[0] * 299 + c.fondo[1] * 587 + c.fondo[2] * 114) / 1000;
        let n = 0, total = 0;
        for (let y = t.y + 1; y < t.y + t.h - 1; y++) for (let x = t.x; x < t.x + t.w; x++) {
            if (Math.abs(g.lum[y * g.width + x] - base) < 75) continue;
            total++;
            if (!ps.some(p => x >= p.x - 4 && x <= p.x + p.w + 4 && y >= p.y - 6 && y <= p.y + p.h + 6)) n++;
        }
        return total > 30 ? n / total : 0;
    },

    // una palabra de verdad deja tinta, lo que el ocr imagina en la orilla no
    conTinta(g, p, c) {
        const base = (c.fondo[0] * 299 + c.fondo[1] * 587 + c.fondo[2] * 114) / 1000;
        let n = 0, total = 0;
        for (let y = Math.max(Math.round(p.y), c.y + 4); y < Math.min(p.y + p.h, c.y + c.h - 4); y++)
            for (let x = Math.max(Math.round(p.x), c.x + 4); x < Math.min(p.x + p.w, c.x + c.w - 4); x++) { total++; if (Math.abs(g.lum[y * g.width + x] - base) > 70) n++; }
        return total > 6 && n > total * 0.07;
    },

    async hojaEscaneada(pdf, page, volteada = false) {
        const escala = this.ESCALA_OCR;
        const vp1 = page.getViewport({ scale: 1 });
        let ancho = vp1.width, alto = vp1.height;
        const canvas = await Lector.dibujar(pdf, page, escala, false);
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        const png = c => this.aPng(c);
        let fino = null;
        try {
            if (volteada) this.girar(canvas, ctx, 180);
            const { giro, grados } = await this.enderezar(canvas, ctx, png);
            // para leer se usa la hoja a 300 puntos, con los mismos giros
            const F = this.AUMENTO_CELDA;
            fino = await Lector.dibujar(pdf, page, escala * F, false);
            const fx = fino.getContext('2d', { willReadFrequently: true });
            [volteada ? 180 : 0, giro, grados].forEach(v => { if (v) this.girar(fino, fx, v); });
            if (giro % 180) [ancho, alto] = [alto, ancho];
            const img = ctx.getImageData(0, 0, canvas.width, canvas.height), g = Maqueta.grises(img);
            const { tablas, sueltas } = Tablas.buscarTodo(g);

            // las tablas se tapan para que no revuelvan el texto de la hoja
            const hoja = document.createElement('canvas');
            hoja.width = fino.width; hoja.height = fino.height;
            const hctx = hoja.getContext('2d');
            hctx.drawImage(fino, 0, 0);
            hctx.fillStyle = '#fff';
            tablas.forEach(t => hctx.fillRect((t.x - 6) * F, (t.y - 6) * F, (t.w + 12) * F, (t.h + 12) * F));
            const res = await this.ocrImagen(await png(hoja), true);
            hoja.width = 0; hoja.height = 0;
            const leidas = Maqueta.leerTsv(res.tsv).map(p => ({ ...p, x: p.x / F, y: p.y / F, w: p.w / F, h: p.h / F }))
                // a veces inventa letras de un pixel
                .filter(p => p.h > 4 || !/[\p{L}\p{N}]/u.test(p.texto));
            // si casi nada se lee bien puede venir de cabeza
            if (!volteada && Acomodo.mediana(leidas.map(p => p.conf)) < 60 && await this.leeMejorVolteada(canvas, png)) return await this.hojaEscaneada(pdf, page, true);

            const { palabras, regiones } = Maqueta.separar(leidas, g, tablas);
            let deCeldas = { palabras: [], recortes: [], sinLeer: 0 };
            if (tablas.length) deCeldas = await this.palabrasDeCeldas(tablas, fino, img, g);
            // la raya de la firma ya va adentro del recorte
            const cubre = s => regiones.some(r => (s.horizontal ? s.f : s.a) > r.y - 4 && (s.horizontal ? s.f : s.b) < r.y + r.h + 4 && (s.horizontal ? s.a : s.f) > r.x - 4 && (s.horizontal ? s.b : s.f) < r.x + r.w + 4 && r.h > 14 && r.w > 14);
            const rayas = sueltas.filter(s => !cubre(s) && Escaneo.continua(g, s)).map(s => ({ ...s, ...Escaneo.raya(img, g, s.horizontal, s.f, s.a, s.b, escala) })).filter(s => s.n >= 18 && s.grueso * escala < 12);
            const fotos = regiones.filter(r => r.h > 10 && r.w > 10).concat(deCeldas.recortes);
            const h = Acomodo.preparar(Escaneo.lectura({ palabras: palabras.concat(deCeldas.palabras), tablas, regiones: fotos, sueltas: rayas, img, g, escala, ancho, alto }));
            h.ocr = true;
            h.dudas = palabras.concat(deCeldas.palabras).filter(p => p.rara || p.conf < 60 && /\d/.test(p.texto)).map(p => (p.fila ? `${p.texto} (fila ${p.fila})` : p.texto));
            h.sinLeer = deCeldas.sinLeer;
            await this.recortarFotos(canvas, h, escala, palabras);
            return h;
        } finally {
            canvas.width = 0; canvas.height = 0;
            if (fino) { fino.width = 0; fino.height = 0; }
        }
    },

    async recortarFotos(canvas, h, escala, palabras) {
        for (const im of [...h.imagenes, ...h.flotantes, ...h.tablas.flatMap(t => t.celdas.flatMap(c => c.imagenes || []))]) {
            const P = 3, x = Math.max(0, Math.floor(im.x * escala) - P), y = Math.max(0, Math.floor(im.y * escala) - P);
            const w = Math.min(canvas.width - x, Math.ceil(im.w * escala) + P * 2), a = Math.min(canvas.height - y, Math.ceil(im.h * escala) + P * 2);
            const c = document.createElement('canvas');
            c.width = w; c.height = a;
            const cx = c.getContext('2d', { willReadFrequently: true });
            cx.drawImage(canvas, x, y, w, a, 0, 0, w, a);
            this.blanquear(cx, w, a);
            const encima = palabras.filter(p => p.x < x + w && p.x + p.w > x && p.y < y + a && p.y + p.h > y);
            // un sello encima del texto, las letras ya van escritas y del recorte solo se deja el color
            // una franja sin texto encima va tal cual
            if (h.flotantes.includes(im) && encima.length) this.soloColor(cx, w, a, encima.map(p => ({ x: p.x - x, y: p.y - y, w: p.w, h: p.h, dentro: p.x >= x && p.x + p.w <= x + w && p.y >= y && p.y + p.h <= y + a })));
            im.x = x / escala; im.y = y / escala; im.w = w / escala; im.h = a / escala;
            await this.guardarImagen(im, c);
        }
    },

    soloColor(cx, w, h, letras) {
        const img = cx.getImageData(0, 0, w, h), d = img.data;
        // una caja con su texto adentro se limpia completa, en un sello se respeta la tinta de color
        const caja = letras.filter(p => p.dentro).length > 2;
        letras.forEach(p => {
            for (let y = Math.max(0, Math.floor(p.y) - 2); y < Math.min(h, p.y + p.h + 2); y++)
                for (let x = Math.max(0, Math.floor(p.x) - 2); x < Math.min(w, p.x + p.w + 2); x++) {
                    const k = (y * w + x) * 4;
                    if (p.dentro && (caja || h < p.h * 2.2) || Math.max(d[k], d[k + 1], d[k + 2]) - Math.min(d[k], d[k + 1], d[k + 2]) < 45) d[k] = d[k + 1] = d[k + 2] = 255;
                }
        });
        // lo blanco se vuelve transparente
        for (let k = 0; k < d.length; k += 4) if (Math.min(d[k], d[k + 1], d[k + 2]) > 240) d[k + 3] = 0;
        cx.putImageData(img, 0, 0);
    },
});
