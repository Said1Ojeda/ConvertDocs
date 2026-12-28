// pdf a word con formato sin internet
// las paginas escaneadas se leen con ocr y con las cajas de cada palabra se arma la hoja
// los logos firmas y sellos se recortan del escaneo y se pegan en su lugar
// si una pagina falla se saca solo el texto como en el modo normal
Object.assign(app, {
    // recorta un pedazo del canvas y lo devuelve como png
    async recortar(canvas, r) {
        const pad = 4;
        const x = Math.max(0, r.x - pad), y = Math.max(0, r.y - pad);
        const w = Math.min(canvas.width - x, r.w + pad * 2), h = Math.min(canvas.height - y, r.h + pad * 2);
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const cx = c.getContext('2d', { willReadFrequently: true });
        cx.drawImage(canvas, x, y, w, h, 0, 0, w, h);
        this.blanquear(cx, w, h);
        const blob = await new Promise(res => c.toBlob(res, 'image/png'));
        c.width = 0; c.height = 0;
        return new Uint8Array(await blob.arrayBuffer());
    },

    // el papel del escaneo sale gris, se sube hasta blanco sin tocar los colores
    blanquear(cx, w, h) {
        const img = cx.getImageData(0, 0, w, h), d = img.data;
        const cuenta = new Uint32Array(256);
        for (let i = 0; i < d.length; i += 4) cuenta[Math.min(d[i], d[i + 1], d[i + 2])]++;
        let papel = 255;
        for (let v = 200; v < 256; v++) if (cuenta[v] > cuenta[papel] || papel === 255) papel = v;
        // si casi no hay papel es una foto y se deja igual
        let claros = 0;
        for (let v = papel - 8; v < 256; v++) claros += cuenta[v];
        if (claros < w * h * 0.25) return;
        const k = 255 / Math.max(1, papel - 10);
        for (let i = 0; i < d.length; i++) if (i % 4 !== 3) d[i] = Math.min(255, d[i] * k);
        cx.putImageData(img, 0, 0);
    },

    // una pagina que ya trae texto se pasa tal cual, el formato de esas va despues
    paginaSimple(parrafos, anchoPt, altoPt) {
        return {
            ancho: anchoPt, alto: altoPt,
            margen: { arriba: 72, abajo: 72, izq: 72, der: 72 },
            imagenes: [],
            bloques: parrafos.map((t, i) => ({
                tipo: 'p', alin: 'left', tam: 11, antes: i ? 6 : 0, interlineado: 260,
                runs: [{ texto: t, negrita: false }],
            })),
        };
    },

    // gira el canvas en grados y lo deja en el mismo contexto
    girar(canvas, ctx, grados) {
        const c = document.createElement('canvas');
        c.width = canvas.width; c.height = canvas.height;
        c.getContext('2d').drawImage(canvas, 0, 0);
        if (Math.round(Math.abs(grados)) % 180 === 90) { canvas.width = c.height; canvas.height = c.width; }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate(grados * Math.PI / 180);
        ctx.drawImage(c, -c.width / 2, -c.height / 2);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        c.width = 0; c.height = 0;
    },

    // endereza la hoja si viene de lado, de cabeza o torcida y dice cuanto la giro
    async enderezar(canvas, ctx, png) {
        let giro = 0;
        const g = Maqueta.grises(ctx.getImageData(0, 0, canvas.width, canvas.height));
        // confianza de lectura con una copia chica girada
        const probar = async (grados) => {
            const k = 0.7;
            const c = document.createElement('canvas');
            c.width = canvas.width * k; c.height = canvas.height * k;
            const x = c.getContext('2d', { willReadFrequently: true });
            x.drawImage(canvas, 0, 0, c.width, c.height);
            if (grados) this.girar(c, x, grados);
            const r = await this.ocrPedir('confianza', await png(c));
            c.width = 0; c.height = 0;
            return r.confianza;
        };
        if (Maqueta.acostada(g)) {
            giro = await probar(90) >= await probar(270) ? 90 : 270;
            this.girar(canvas, ctx, giro);
        }
        const { angulo } = await this.ocrPedir('angulo', await png(canvas));
        if (Math.abs(angulo) > 0.0025 && Math.abs(angulo) < 0.2) this.girar(canvas, ctx, angulo * 180 / Math.PI);
        return giro;
    },
    AUMENTO_CELDA: 1.67,

    async leeMejorVolteada(canvas, png) {
        const c = document.createElement('canvas');
        c.width = canvas.width; c.height = canvas.height;
        const x = c.getContext('2d');
        x.drawImage(canvas, 0, 0);
        const antes = await this.ocrPedir('confianza', await png(c));
        this.girar(c, x, 180);
        const despues = await this.ocrPedir('confianza', await png(c));
        c.width = 0; c.height = 0;
        return despues.confianza > antes.confianza + 10;
    },

    // una foto que cubre casi toda la hoja es un escaneo aunque traiga texto escondido
    async esEscaneo(page, vp) {
        const { fnArray, argsArray } = await page.getOperatorList();
        const O = pdfjsLib.OPS, pila = [];
        let m = [1, 0, 0, 1, 0, 0];
        for (let i = 0; i < fnArray.length; i++) {
            const f = fnArray[i];
            if (f === O.save) pila.push(m);
            else if (f === O.restore) m = pila.pop() || m;
            else if (f === O.transform) m = pdfjsLib.Util.transform(m, argsArray[i]);
            else if (f === O.paintImageXObject || f === O.paintInlineImageXObject) {
                if (Math.abs(m[0] * m[3] - m[1] * m[2]) > vp.width * vp.height * 0.8) return true;
            }
        }
        return false;
    },

    // pdf digital, usa la misma maqueta pero con el texto exacto en lugar del ocr
    async paginaDigital(page, contenido, anchoPt, altoPt) {
        const escala = this.ESCALA_OCR;
        const vp = page.getViewport({ scale: escala });
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        await page.render({ canvasContext: ctx, viewport: vp, background: '#fff' }).promise;
        try {
            const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const g = Maqueta.grises(img);
            const tablas = Tablas.buscar(g);
            const palabras = [];
            contenido.items.filter(it => it.str && it.str.trim()).forEach(it => {
                const t = pdfjsLib.Util.transform(vp.transform, it.transform);
                const h = Math.hypot(t[2], t[3]);
                let fuente = null;
                try { fuente = page.commonObjs.get(it.fontName); } catch { fuente = null; }
                const nombre = (fuente && fuente.name) || '';
                ctx.font = `${h}px Arial`;
                const k = it.width * escala / Math.max(1, ctx.measureText(it.str).width);
                for (const r of it.str.matchAll(/\S+/g)) {
                    const x = t[4] + ctx.measureText(it.str.slice(0, r.index)).width * k;
                    palabras.push({ x, y: t[5] - h * 0.74, w: ctx.measureText(r[0]).width * k, h: h * 0.95, base: t[5], conf: 99, texto: r[0],
                        tam: h / escala, negrita: /bold|black|heavy/i.test(nombre) || !!(fuente && fuente.bold) });
                }
            });
            const fuera = palabras.filter(p => !tablas.some(t => Maqueta.dentro(p, t)));
            const maqueta = Maqueta.analizarPagina({ leidas: Maqueta.agruparPalabras(fuera), img, escala, tablas });
            tablas.forEach(t => {
                t.celdas.forEach(c => {
                    const fondo = Tablas.fondo(img, c);
                    const oscura = (fondo[0] * 299 + fondo[1] * 587 + fondo[2] * 114) / 1000 < 125;
                    Object.assign(c, Maqueta.celda({ deCelda: Maqueta.agruparPalabras(palabras.filter(p => Maqueta.dentro(p, c))), c, g, escala, medTinta: 0.2, fondo, oscura }));
                });
                Maqueta.emparejar(t);
            });
            maqueta.tablas = tablas;
            const pagina = Maqueta.ordenar(maqueta, { escala, anchoPt, altoPt });
            pagina.imagenes = [];
            for (const r of maqueta.regiones) pagina.imagenes.push(await this.recortar(canvas, r));
            return pagina;
        } finally {
            canvas.width = 0; canvas.height = 0;
        }
    },

    async leerCeldas(tablas, canvas, img, escala, medTinta, png) {
        const g = Maqueta.grises(img);
        const todas = tablas.flatMap(t => t.celdas);
        const M = 5;
        // las celdas se leen mas grandes porque los numeros solitos se confunden a 180 dpi
        const F = this.AUMENTO_CELDA;
        const grande = document.createElement('canvas');
        grande.width = canvas.width * F; grande.height = canvas.height * F;
        const gx = grande.getContext('2d');
        gx.imageSmoothingQuality = 'high';
        gx.drawImage(canvas, 0, 0, grande.width, grande.height);
        // letra clara sobre fondo oscuro se invierte porque asi lee mejor
        todas.forEach(c => {
            c.fondo = Tablas.fondo(img, c);
            c.oscura = (c.fondo[0] * 299 + c.fondo[1] * 587 + c.fondo[2] * 114) / 1000 < 125;
            if (!c.oscura) return;
            gx.globalCompositeOperation = 'difference';
            gx.fillStyle = '#fff';
            gx.fillRect(c.x * F, c.y * F, c.w * F, c.h * F);
            gx.globalCompositeOperation = 'source-over';
        });
        const { tsvs } = await this.ocrPedir('zonas', await png(grande), {
            zonas: todas.map(c => ({ x: Math.round((c.x + M) * F), y: Math.round((c.y + M) * F), w: Math.round(Math.max(8, c.w - M * 2) * F), h: Math.round(Math.max(8, c.h - M * 2) * F) })),
        });
        grande.width = 0; grande.height = 0;
        todas.forEach((c, i) => {
            const tinta = Tablas.tinta(g, c, c.fondo);
            // el ocr inventa letras en celdas vacias, sin tinta no se le cree
            if (!tinta) { c.parrafos = []; return; }
            Object.assign(c, Maqueta.celda({ tsv: tsvs[i], aumento: F, c, g, escala, medTinta, fondo: c.fondo, oscura: c.oscura }));
            // tinta alta que no se lee bien es una firma o un sello, va como imagen
            if (tinta.h > 26 && (!c.parrafos.length || c.confMedia < 70)) { c.parrafos = []; c.recorte = tinta; }
        });
        tablas.forEach(t => Maqueta.emparejar(t));
    },

    async paginaEscaneada(page, anchoPt, altoPt, volteada = false) {
        const original = [anchoPt, altoPt];
        const escala = this.ESCALA_OCR;
        const vp = page.getViewport({ scale: escala });
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(vp.width);
        canvas.height = Math.round(vp.height);
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport: vp }).promise;

        try {
            const png = async (c) => (await new Promise(r => c.toBlob(r, 'image/png'))).arrayBuffer();
            if (volteada) this.girar(canvas, ctx, 180);
            const giro = await this.enderezar(canvas, ctx, png);
            if (giro % 180) [anchoPt, altoPt] = [altoPt, anchoPt];

            let img = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const tablas = Tablas.buscar(Maqueta.grises(img));

            // las tablas se tapan para que no revuelvan el texto de la hoja
            const hoja = document.createElement('canvas');
            hoja.width = canvas.width; hoja.height = canvas.height;
            const hctx = hoja.getContext('2d');
            hctx.drawImage(canvas, 0, 0);
            hctx.fillStyle = '#fff';
            tablas.forEach(t => hctx.fillRect(t.x - 6, t.y - 6, t.w + 12, t.h + 12));
            const res = await this.ocrImagen(await png(hoja), true);
            hoja.width = 0; hoja.height = 0;
            // si casi nada se lee bien puede venir de cabeza
            const seguras = Maqueta.leerTsv(res.tsv).map(p => p.conf);
            if (!volteada && Maqueta.mediana(seguras) < 60 && await this.leeMejorVolteada(canvas, png))
                return await this.paginaEscaneada(page, ...original, true);
            try {
                const maqueta = Maqueta.analizarPagina({ tsv: res.tsv, img, escala, tablas });
                if (maqueta.vacio && !maqueta.regiones.length && !tablas.length) throw new Error('sin texto');
                if (tablas.length) await this.leerCeldas(tablas, canvas, img, escala, maqueta.medTinta, png);
                maqueta.tablas = tablas;
                const pagina = Maqueta.ordenar(maqueta, { escala, anchoPt, altoPt });
                pagina.imagenes = [];
                for (const r of maqueta.regiones) pagina.imagenes.push(await this.recortar(canvas, r));
                for (const c of tablas.flatMap(t => t.celdas).filter(c => c.recorte)) {
                    c.imagen = { i: pagina.imagenes.length, anchoPt: c.recorte.w / escala, altoPt: c.recorte.h / escala };
                    pagina.imagenes.push(await this.recortar(canvas, c.recorte));
                }
                return pagina;
            } catch (err) {
                // si la maqueta no sale se usa el texto que ya dio el ocr
                console.warn('[word formato] pagina sin formato', err);
                return this.paginaSimple(this.ocrAParrafos(res.texto || ''), anchoPt, altoPt);
            }
        } finally {
            canvas.width = 0; canvas.height = 0;
        }
    },

    async wordFormato(file) {
        const loader = document.getElementById('word-loader');
        const status = document.getElementById('word-status');
        loader.style.display = 'block';
        status.style.color = '';
        status.innerText = 'Leyendo el PDF...';

        let usoOcr = 0;
        try {
            const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
            const paginas = [];

            for (let i = 1; i <= pdf.numPages; i++) {
                const base = (i - 1) / pdf.numPages * 100;
                this.progress('word-pf', 'word-pw', Math.round(base));
                const page = await pdf.getPage(i);
                const vp1 = page.getViewport({ scale: 1 });
                const contenido = await page.getTextContent();
                const parrafos = this.textoAParrafos(contenido.items);

                if (parrafos.join('').replace(/\s/g, '').length < this.MIN_CARACTERES_TEXTO || await this.esEscaneo(page, vp1)) {
                    usoOcr++;
                    status.innerText = usoOcr === 1 && i === 1
                        ? `Página ${i} es escaneada, cargando el OCR (la primera vez tarda un poco)...`
                        : `Leyendo con OCR y armando el formato de la página ${i} de ${pdf.numPages}...`;
                    this._ocrAvance = (pct) =>
                        this.progress('word-pf', 'word-pw', Math.round(base + pct / pdf.numPages));
                    paginas.push(await this.paginaEscaneada(page, vp1.width, vp1.height));
                } else {
                    status.innerText = `Sacando texto de la página ${i} de ${pdf.numPages}...`;
                    try {
                        paginas.push(await this.paginaDigital(page, contenido, vp1.width, vp1.height));
                    } catch (err) {
                        console.warn('[word formato] pagina digital sin formato', err);
                        paginas.push(this.paginaSimple(parrafos.length ? parrafos : [''], vp1.width, vp1.height));
                    }
                }
                page.cleanup();
            }
            this._ocrAvance = null;
            this.progress('word-pf', 'word-pw', 100);

            const nombre = file.name.replace(/\.pdf$/i, '') + '.docx';
            this.download(Docx.crearConFormato(paginas), nombre);

            status.innerText = usoOcr
                ? `¡Listo! ${usoOcr} página${usoOcr !== 1 ? 's' : ''} se armaron con OCR, revisa el texto y el acomodo por si algo salió raro.`
                : '¡Listo! Este PDF ya traía texto, así que salió como en el modo sin internet.';
            this.toast('PDF convertido a Word ✓');
        } catch (err) {
            console.error('[word formato]', err);
            status.style.color = '#E5322D';
            status.innerText = err?.name === 'PasswordException'
                ? 'El PDF tiene contraseña.'
                : 'No se pudo convertir: ' + (err?.message || 'error raro');
            this.toast('Error en la conversión', 'error');
        } finally {
            loader.style.display = 'none';
            this._ocrAvance = null;
        }
    },
});
