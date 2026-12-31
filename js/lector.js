// lee un pdf digital tal como viene por dentro, sin adivinar nada de la imagen
// saca cada letra con su fuente tamano y color, las rayas, los rellenos y las imagenes
// todo sale en puntos con el cero arriba a la izquierda, como se ve la hoja
const Lector = {
    // menos de esto de grueso es una raya y no un cuadro
    RAYA: 3.2,

    // canvas que puede dibujar la hoja sin sus letras, para recortar lo que va atras del texto
    fabrica() {
        return {
            sinTexto: false,
            create(width, height) {
                const canvas = document.createElement('canvas');
                canvas.width = Math.max(1, width);
                canvas.height = Math.max(1, height);
                const context = canvas.getContext('2d', { willReadFrequently: true });
                if (this.sinTexto) context.fillText = context.strokeText = () => {};
                return { canvas, context };
            },
            reset(par, width, height) { par.canvas.width = width; par.canvas.height = height; },
            destroy(par) { par.canvas.width = 0; par.canvas.height = 0; par.canvas = null; par.context = null; },
        };
    },

    abrir(data) {
        const canvasFactory = this.fabrica();
        return pdfjsLib.getDocument({ data, canvasFactory }).promise.then(pdf => { pdf.fabrica = canvasFactory; return pdf; });
    },

    async dibujar(pdf, page, escala, sinTexto, giro = 0) {
        pdf.fabrica.sinTexto = sinTexto;
        const vp = page.getViewport({ scale: escala, rotation: (page.rotate + giro) % 360 });
        const { canvas, context } = pdf.fabrica.create(Math.round(vp.width), Math.round(vp.height));
        try {
            await page.render({ canvasContext: context, viewport: vp, background: '#fff' }).promise;
        } finally {
            pdf.fabrica.sinTexto = false;
        }
        return canvas;
    },

    objeto(page, id) {
        return new Promise(res => (id.startsWith('g_') ? page.commonObjs : page.objs).get(id, res));
    },

    async leer(page, giro = 0) {
        const vp = page.getViewport({ scale: 1, rotation: (page.rotate + giro) % 360 });
        const { fnArray, argsArray } = await page.getOperatorList();
        const O = pdfjsLib.OPS, mul = pdfjsLib.Util.transform;
        const fuentes = {};
        for (let i = 0; i < fnArray.length; i++) {
            const id = fnArray[i] === O.setFont && argsArray[i][0];
            if (id && !fuentes[id]) fuentes[id] = await new Promise(r => page.commonObjs.get(id, r));
        }

        const hoja = { x0: 0, y0: 0, x1: vp.width, y1: vp.height };
        const out = { ancho: vp.width, alto: vp.height, letras: [], trazos: [], rellenos: [], imagenes: [], dibujos: [] };
        let e = {
            m: vp.transform.slice(), clip: hoja, relleno: [0, 0, 0], trazo: [0, 0, 0], patron: false, lw: 1, ca: 1, CA: 1,
            alfa: 1, guiones: false, mascara: false,
            fuente: null, tam: 0, dir: 1, sepLetra: 0, sepPalabra: 0, hs: 1, salto: 0, alza: 0, modo: 0,
        };
        const pila = [];
        let tm = [1, 0, 0, 1, 0, 0], x = 0, y = 0, lx = 0, ly = 0;
        let camino = null, recorte = false, tapado = 0, orden = 0;

        const punto = (m, px, py) => [m[0] * px + m[2] * py + m[4], m[1] * px + m[3] * py + m[5]];
        const caja = pts => {
            const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
            return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
        };
        const cruzar = (a, b) => ({ x0: Math.max(a.x0, b.x0), y0: Math.max(a.y0, b.y0), x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1) });
        const vacia = r => r.x1 - r.x0 <= 0.01 && r.y1 - r.y0 <= 0.01 || r.x1 < r.x0 || r.y1 < r.y0;
        // un color medio transparente sobre blanco se ve mas claro
        const mezcla = (c, a) => [0, 1, 2].map(i => Math.round(c[i] * a + 255 * (1 - a)));
        const color = c => [c[0], c[1], c[2]].map(v => Math.round(v || 0));

        const raya = (r, c, forma) => {
            const v = cruzar(r, e.clip);
            if (v.x1 < v.x0 - 0.5 || v.y1 < v.y0 - 0.5) return;
            const horizontal = r.x1 - r.x0 >= r.y1 - r.y0;
            const grueso = Math.max(0.1, horizontal ? r.y1 - r.y0 : r.x1 - r.x0);
            out.trazos.push({
                horizontal, grueso, color: c, guiones: forma === 'guiones', orden: ++orden,
                f: horizontal ? (r.y0 + r.y1) / 2 : (r.x0 + r.x1) / 2,
                a: horizontal ? Math.max(r.x0, e.clip.x0) : Math.max(r.y0, e.clip.y0),
                b: horizontal ? Math.min(r.x1, e.clip.x1) : Math.min(r.y1, e.clip.y1),
            });
        };
        const cuadro = (r, c, solido = true) => {
            const v = cruzar(r, e.clip);
            if (vacia(v) || v.x1 - v.x0 < 0.05 && v.y1 - v.y0 < 0.05) return;
            const w = v.x1 - v.x0, h = v.y1 - v.y0;
            if (Math.min(w, h) < this.RAYA && Math.max(w, h) > Math.min(w, h) * 2) raya(v, c);
            else out.rellenos.push({ x: v.x0, y: v.y0, w, h, color: c, orden: ++orden, solido });
        };
        const dibujo = (r, c, extra) => {
            const v = cruzar(r, e.clip);
            if (vacia(v)) return;
            out.dibujos.push({ x: v.x0, y: v.y0, w: v.x1 - v.x0, h: v.y1 - v.y0, color: c, orden: ++orden, ...extra });
        };

        const pintar = (rellena, traza) => {
            if (camino && !tapado) {
                const a = e.ca * e.alfa, A = e.CA * e.alfa;
                const cr = mezcla(e.relleno, a), ct = mezcla(e.trazo, A);
                const esc = Math.sqrt(Math.abs(e.m[0] * e.m[3] - e.m[1] * e.m[2])) || 1;
                const g = Math.max(0.1, e.lw * esc);
                for (const s of camino) {
                    const pts = s.pts.map(p => punto(e.m, p[0], p[1]));
                    if (!pts.length) continue;
                    const b = caja(pts);
                    if (s.curva) {
                        if (rellena && a > 0.02 || traza && A > 0.02) dibujo(b, rellena ? cr : ct, { curva: true, relleno: rellena, trazo: traza });
                        continue;
                    }
                    const recto = (p, q) => Math.abs(p[0] - q[0]) < 0.6 || Math.abs(p[1] - q[1]) < 0.6;
                    const lados = pts.map((p, i) => [p, pts[i + 1] || pts[0]]).slice(0, s.cerrado ? pts.length : pts.length - 1)
                        .filter(([p, q]) => Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.01);
                    if (rellena && a > 0.02) {
                        const cuadrado = lados.every(([p, q]) => recto(p, q)) && pts.length <= 6;
                        if (cuadrado && !e.patron) cuadro(b, cr, a > 0.95);
                        else dibujo(b, cr, { relleno: true, curva: !cuadrado });
                    }
                    if (traza && A > 0.02) {
                        if (lados.every(([p, q]) => recto(p, q)) && lados.length <= 40)
                            lados.forEach(([p, q]) => {
                                const l = caja([p, q]);
                                if (l.x1 - l.x0 >= l.y1 - l.y0) { const m = (l.y0 + l.y1) / 2; l.y0 = m - g / 2; l.y1 = m + g / 2; }
                                else { const m = (l.x0 + l.x1) / 2; l.x0 = m - g / 2; l.x1 = m + g / 2; }
                                raya(l, ct, e.guiones ? 'guiones' : '');
                            });
                        else dibujo(b, ct, { trazo: true, curva: true });
                    }
                }
            }
            terminar();
        };
        const terminar = () => {
            if (recorte && camino) {
                const pts = camino.flatMap(s => s.pts.map(p => punto(e.m, p[0], p[1])));
                if (pts.length) e.clip = cruzar(e.clip, caja(pts));
            }
            camino = null; recorte = false;
        };

        const imagen = (m, dato) => {
            if (tapado) return;
            const b = caja([punto(m, 0, 0), punto(m, 1, 0), punto(m, 0, 1), punto(m, 1, 1)]);
            const v = cruzar(b, e.clip);
            if (vacia(v)) return;
            const w = v.x1 - v.x0, h = v.y1 - v.y0;
            if (Math.min(w, h) < 0.8 && Math.max(w, h) > 8) { raya(v, dato.mascara ? mezcla(e.relleno, e.ca * e.alfa) : [90, 90, 90]); return; }
            if (w < 1.5 || h < 1.5) return;
            const derecha = Math.abs(m[1]) < 0.01 * Math.abs(m[0]) && Math.abs(m[2]) < 0.01 * Math.abs(m[3]) && m[0] > 0 && m[3] < 0;
            const entera = (b.x1 - b.x0) * (b.y1 - b.y0) <= w * h * 1.02;
            out.imagenes.push({
                x: v.x0, y: v.y0, w, h, id: dato.id, orden: ++orden,
                // solo se saca la original si se pinta tal cual, lo demas se recorta de la hoja
                original: !!dato.id && derecha && entera && !e.mascara && e.ca * e.alfa > 0.98,
            });
        };

        const letra = (glifos) => {
            const f = e.fuente;
            if (!f || !e.tam) return;
            const fm = (f.fontMatrix || [0.001])[0] || 0.001;
            const base = mul(mul(e.m, tm), [1, 0, 0, 1, x, y + e.alza]);
            const hs = e.hs * e.dir;
            let av = 0;
            for (const g of glifos) {
                if (g === null) { av += e.dir * e.sepPalabra; continue; }
                if (typeof g === 'number') { av -= g * e.tam / 1000; continue; }
                const sep = (g.isSpace ? e.sepPalabra : 0) + e.sepLetra;
                const w = g.width * e.tam * fm;
                if (!tapado && g.unicode && !f.vertical) {
                    const p0 = punto(base, av * hs, 0), p1 = punto(base, (av + w) * hs, 0);
                    const alto = Math.hypot(base[2], base[3]) * e.tam * (f.isType3Font ? fm * 1000 : 1);
                    const largo = Math.hypot(base[0], base[1]);
                    out.letras.push({
                        t: g.unicode, x: p0[0], y: p0[1], x1: p1[0], y1: p1[1], tam: alto,
                        // hacia donde va el renglon, 0 es normal
                        ang: Math.round(Math.atan2(base[1] * hs, base[0] * hs) * 180 / Math.PI),
                        fuente: f, estira: largo * Math.abs(e.hs) / (Math.hypot(base[2], base[3]) || 1),
                        color: mezcla(e.modo % 4 === 1 ? e.trazo : e.relleno, e.modo % 4 === 1 ? e.CA * e.alfa : e.ca * e.alfa),
                        oculta: e.modo === 3 || e.modo === 7 || e.ca * e.alfa < 0.02, gruesa: e.modo === 2 || e.modo === 6,
                        // el codigo 32 no siempre es un espacio, en fuentes recortadas puede ser cualquier letra
                        espacio: !g.unicode.trim(), sep: sep * largo * hs, orden: ++orden,
                    });
                }
                av += w + sep * e.dir;
            }
            x += av * hs;
        };

        for (let i = 0; i < fnArray.length; i++) {
            const a = argsArray[i];
            switch (fnArray[i]) {
                case O.save: pila.push({ ...e }); break;
                case O.restore: if (pila.length) e = pila.pop(); break;
                case O.transform: e.m = mul(e.m, a); break;
                case O.setLineWidth: e.lw = a[0]; break;
                case O.setDash: e.guiones = !!(a[0] && a[0].length); break;
                case O.setGState:
                    for (const [k, v] of a[0]) {
                        if (k === 'ca') e.ca = v;
                        else if (k === 'CA') e.CA = v;
                        else if (k === 'LW') e.lw = v;
                        else if (k === 'D') e.guiones = !!(v[0] && v[0].length);
                        else if (k === 'SMask') e.mascara = !!v;
                        else if (k === 'Font') { e.fuente = fuentes[v[0]] || await new Promise(r => page.commonObjs.get(v[0], r)); e.tam = Math.abs(v[1]); e.dir = v[1] < 0 ? -1 : 1; }
                    }
                    break;
                case O.setFillRGBColor: e.relleno = color(a); e.patron = false; break;
                case O.setStrokeRGBColor: e.trazo = color(a); break;
                case O.setFillColorN: e.patron = true; e.relleno = [150, 150, 150]; break;
                case O.setStrokeColorN: e.trazo = [150, 150, 150]; break;

                case O.beginText: tm = [1, 0, 0, 1, 0, 0]; x = y = lx = ly = 0; break;
                case O.setFont: e.fuente = fuentes[a[0]]; e.tam = Math.abs(a[1]); e.dir = a[1] < 0 ? -1 : 1; break;
                case O.setTextMatrix: tm = a.length === 1 ? a[0] : a.slice(); x = y = lx = ly = 0; break;
                case O.moveText: x = lx += a[0]; y = ly += a[1]; break;
                case O.setLeadingMoveText: e.salto = a[1]; x = lx += a[0]; y = ly += a[1]; break;
                case O.setLeading: e.salto = -a[0]; break;
                case O.nextLine: x = lx; y = ly += e.salto; break;
                case O.setCharSpacing: e.sepLetra = a[0]; break;
                case O.setWordSpacing: e.sepPalabra = a[0]; break;
                case O.setHScale: e.hs = a[0] / 100; break;
                case O.setTextRise: e.alza = a[0]; break;
                case O.setTextRenderingMode: e.modo = a[0]; break;
                case O.showText: case O.showSpacedText: letra(a[0]); break;
                case O.nextLineShowText: x = lx; y = ly += e.salto; letra(a[0]); break;

                case O.constructPath: camino = (camino || []).concat(this.trazar(a[0], a[1], O)); break;
                case O.clip: case O.eoClip: recorte = true; break;
                case O.endPath: terminar(); break;
                case O.stroke: case O.closeStroke: pintar(false, true); break;
                case O.fill: case O.eoFill: pintar(true, false); break;
                case O.fillStroke: case O.eoFillStroke: case O.closeFillStroke: case O.closeEOFillStroke: pintar(true, true); break;
                case O.shadingFill: if (!tapado) dibujo(e.clip, [150, 150, 150], { relleno: true, curva: true, degradado: true }); break;

                case O.paintFormXObjectBegin:
                    pila.push({ ...e });
                    if (Array.isArray(a[0]) && a[0].length === 6) e.m = mul(e.m, a[0]);
                    if (a[1]) e.clip = cruzar(e.clip, caja([[a[1][0], a[1][1]], [a[1][2], a[1][1]], [a[1][0], a[1][3]], [a[1][2], a[1][3]]].map(p => punto(e.m, p[0], p[1]))));
                    break;
                case O.paintFormXObjectEnd: if (pila.length) e = pila.pop(); break;
                case O.beginGroup:
                    pila.push({ ...e });
                    // lo que esta adentro de una mascara no se ve, solo tapa
                    if (a[0] && a[0].smask) { tapado++; pila[pila.length - 1].destapa = true; }
                    else { e.alfa *= e.ca; e.ca = 1; e.CA = 1; }
                    break;
                case O.endGroup: if (pila.length) { e = pila.pop(); if (e.destapa) { tapado--; delete e.destapa; } } break;
                case O.beginAnnotation:
                    pila.push({ ...e });
                    e = { ...e, m: vp.transform.slice(), clip: hoja, relleno: [0, 0, 0], trazo: [0, 0, 0], patron: false, lw: 1, ca: 1, CA: 1, alfa: 1, guiones: false, mascara: false, modo: 0, sepLetra: 0, sepPalabra: 0, hs: 1, alza: 0 };
                    if (a[1] && a[1].length === 4) e.clip = cruzar(hoja, caja([punto(e.m, a[1][0], a[1][1]), punto(e.m, a[1][2], a[1][3])]));
                    e.m = mul(mul(e.m, a[2]), a[3]);
                    break;
                case O.endAnnotation: if (pila.length) e = pila.pop(); break;

                case O.paintImageXObject: imagen(e.m, { id: a[0] }); break;
                case O.paintInlineImageXObject: imagen(e.m, {}); break;
                case O.paintImageMaskXObject: imagen(e.m, { mascara: true }); break;
                case O.paintImageXObjectRepeat:
                    for (let k = 0; k < a[3].length; k += 2) imagen(mul(e.m, [a[1], 0, 0, a[2], a[3][k], a[3][k + 1]]), {});
                    break;
                case O.paintImageMaskXObjectRepeat:
                    for (let k = 0; k < a[5].length; k += 2) imagen(mul(e.m, [a[1], a[2] || 0, a[3] || 0, a[4], a[5][k], a[5][k + 1]]), { mascara: true });
                    break;
                case O.paintInlineImageXObjectGroup: a[1].forEach(g => imagen(mul(e.m, g.transform), {})); break;
                case O.paintImageMaskXObjectGroup: a[0].forEach(g => imagen(mul(e.m, g.transform), { mascara: true })); break;
                case O.paintSolidColorImageMask:
                    if (!tapado) cuadro(caja([punto(e.m, 0, 0), punto(e.m, 1, 0), punto(e.m, 0, 1), punto(e.m, 1, 1)]), mezcla(e.relleno, e.ca * e.alfa));
                    break;
            }
        }
        // si todo el texto va de lado la hoja se guardo acostada, se lee otra vez ya derecha
        const v = giro ? [] : out.letras.filter(l => !l.espacio);
        for (const [ang, g] of [[-90, 90], [90, 270], [180, 180], [-180, 180]])
            if (v.length > 20 && v.filter(l => l.ang === ang).length > v.length * 0.8) return this.leer(page, g);
        out.giro = giro;
        this.limpiar(out);
        return out;
    },

    // pasa las instrucciones de un camino a subcaminos con sus puntos
    trazar(ops, args, O) {
        const subs = [];
        let s = null, j = 0;
        const abrir = (px, py) => { s = { pts: [[px, py]], curva: false, cerrado: false }; subs.push(s); };
        const actual = () => (s ? s.pts[s.pts.length - 1] : [0, 0]);
        for (const op of ops) {
            switch (op | 0) {
                case O.rectangle: {
                    const [px, py, w, h] = [args[j], args[j + 1], args[j + 2], args[j + 3]];
                    j += 4;
                    subs.push({ pts: [[px, py], [px + w, py], [px + w, py + h], [px, py + h]], curva: false, cerrado: true });
                    s = null;
                    break;
                }
                case O.moveTo: abrir(args[j], args[j + 1]); j += 2; break;
                case O.lineTo: if (!s) abrir(args[j], args[j + 1]); else s.pts.push([args[j], args[j + 1]]); j += 2; break;
                case O.curveTo: if (!s) abrir(args[j], args[j + 1]); s.curva = true; s.pts.push([args[j], args[j + 1]], [args[j + 2], args[j + 3]], [args[j + 4], args[j + 5]]); j += 6; break;
                case O.curveTo2: case O.curveTo3: if (!s) abrir(...actual()); s.curva = true; s.pts.push([args[j], args[j + 1]], [args[j + 2], args[j + 3]]); j += 4; break;
                case O.closePath: if (s) { s.cerrado = true; const p = s.pts[0]; s = null; abrir(p[0], p[1]); } break;
            }
        }
        // un moveTo solito no dibuja nada
        return subs.filter(q => q.pts.length > 1);
    },

    limpiar(out) {
        // letras fuera de la hoja no se ven
        out.letras = out.letras.filter(l => l.x1 > -1 && l.x < out.ancho + 1 && l.y > -1 && l.y - l.tam < out.alto + 1);
        // algunos programas hacen la negrita pintando dos veces la misma letra casi en el mismo lugar
        const vistas = new Map();
        out.letras = out.letras.filter(l => {
            if (l.espacio) return true;
            const cx = Math.round(l.x / 4), cy = Math.round(l.y / 4);
            for (let dx = -1; dx <= 1; dx++)
                for (let dy = -1; dy <= 1; dy++)
                    for (const o of vistas.get(`${cx + dx},${cy + dy}`) || [])
                        if (o.t === l.t && Math.abs(o.x - l.x) < l.tam * 0.12 && Math.abs(o.y - l.y) < l.tam * 0.12 && Math.abs(o.tam - l.tam) < 0.5) {
                            if (Math.hypot(o.x - l.x, o.y - l.y) > 0.02) o.gruesa = true;
                            if (!l.oculta) o.oculta = false;
                            // la de encima es la que se ve
                            o.color = l.color;
                            return false;
                        }
            const k = `${cx},${cy}`;
            if (!vistas.has(k)) vistas.set(k, []);
            vistas.get(k).push(l);
            return true;
        });
        // un cuadro blanco encima de las letras las tapa, pasa en algunos formularios
        const tapan = out.rellenos.filter(r => r.solido && r.w > 4 && r.h > 4);
        if (tapan.length && tapan.length * out.letras.length < 4e7) out.letras.forEach(l => {
            const cx = (l.x + l.x1) / 2, cy = (l.y + l.y1) / 2 - (Math.abs(l.ang) < 3 ? l.tam * 0.3 : 0);
            if (tapan.some(r => r.orden > l.orden && cx > r.x && cx < r.x + r.w && cy > r.y && cy < r.y + r.h)) l.oculta = true;
        });
        const visibles = out.letras.filter(l => !l.espacio);
        const raras = visibles.filter(l => /[\uE000-\uF8FF\uFFFD\u0000-\u0008]/.test(l.t) && !/symbol|wingding|webding|dingbat/i.test(l.fuente.name || '')).length;
        out.ilegible = visibles.length > 20 && raras > visibles.length * 0.3;
        const area = out.ancho * out.alto;
        out.escaneo = out.imagenes.some(im => im.w * im.h > area * 0.6)
            && visibles.filter(l => !l.oculta).length < 15;
        // texto escondido debajo de una foto de la hoja completa
        const tapa = out.imagenes.find(im => im.w * im.h > area * 0.8);
        if (tapa && visibles.length && visibles.filter(l => l.oculta || l.orden < tapa.orden).length > visibles.length * 0.9) out.escaneo = true;
        out.sinTexto = visibles.filter(l => !l.oculta).length < 3;
        if (!out.escaneo) out.letras = out.letras.filter(l => !l.oculta);
    },
};
