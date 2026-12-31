// lee un pdf completo y deja cada hoja lista para word o excel, sin internet
// si la hoja trae texto se lee por dentro y si es escaneada pasa por el ocr
Object.assign(app, {
    ESCALA_RECORTE: 3,

    // va contando en que pagina va para la barra y el texto de abajo
    avisoHojas(barra, marco, status) {
        return (i, total, ocr, primera) => {
            const base = (i - 1) / total * 100;
            this.progress(barra, marco, Math.round(base));
            this._ocrAvance = pct => this.progress(barra, marco, Math.round(base + pct / total));
            status.innerText = primera ? `Página ${i} es escaneada, cargando el OCR (la primera vez tarda un poco)...`
                : ocr ? `Leyendo con OCR la página ${i} de ${total}...` : `Armando la página ${i} de ${total}...`;
        };
    },

    // si se leyo con ocr se dice que datos salieron con duda para revisarlos
    avisoOcr(hojas, conOcr) {
        const fotos = hojas.filter(h => h.foto).map(h => h.numero);
        const aparte = fotos.length ? ` La página ${fotos.join(', ')} no se pudo leer y quedó como imagen.` : '';
        if (!conOcr) return '¡Listo! Descargado sin usar internet.' + aparte;
        const dudas = [...new Set(hojas.flatMap(h => h.dudas || []))];
        const cuales = dudas.length ? ` Estos se leyeron con duda: ${dudas.slice(0, 8).join('   ')}${dudas.length > 8 ? ` y ${dudas.length - 8} más` : ''}.` : '';
        const sinLeer = hojas.reduce((s, h) => s + (h.sinLeer || 0), 0);
        const recortes = sinLeer ? ` ${sinLeer === 1 ? '1 celda no se pudo leer y va' : `${sinLeer} celdas no se pudieron leer y van`} como imagen.` : '';
        return `¡Listo! ${conOcr === 1 ? '1 página se leyó' : `${conOcr} páginas se leyeron`} con OCR, revisa los números contra el original.${cuales}${recortes}${aparte}`;
    },

    errorConversion(tipo, err) {
        console.error(`[${tipo}]`, err);
        const status = document.getElementById(`${tipo}-status`);
        status.style.color = '#E5322D';
        status.innerText = err?.name === 'PasswordException' ? 'El PDF tiene contraseña.' : 'No se pudo convertir: ' + (err?.message || 'error raro');
        this.toast('Error en la conversión', 'error');
    },

    async leerHojas(file, avisar) {
        const pdf = await Lector.abrir(await file.arrayBuffer());
        const hojas = [];
        let conOcr = 0;
        for (let i = 1; i <= pdf.numPages; i++) {
            const page = await pdf.getPage(i);
            let h;
            try {
                const lec = await Lector.leer(page);
                const ocr = lec.escaneo || lec.ilegible || lec.sinTexto && (lec.imagenes.length || lec.dibujos.length);
                avisar(i, pdf.numPages, ocr, conOcr === 0 && ocr);
                if (ocr) {
                    h = await this.hojaEscaneada(pdf, page);
                    conOcr++;
                } else {
                    h = Acomodo.preparar(lec);
                    await this.sacarImagenes(pdf, page, h);
                }
            } catch (err) {
                // una hoja mala no tiene que botar todo el documento
                console.error(`[hoja ${i}]`, err);
                h = await this.hojaFoto(pdf, page);
            }
            h.numero = i;
            hojas.push(h);
            page.cleanup();
        }
        await pdf.destroy();
        return { hojas, conOcr };
    },

    // la hoja completa como imagen
    async hojaFoto(pdf, page) {
        const vp = page.getViewport({ scale: 1 });
        const h = Acomodo.preparar({
            ancho: vp.width, alto: vp.height, letras: [], trazos: [], rellenos: [], dibujos: [],
            imagenes: [{ x: 0, y: 0, w: vp.width, h: vp.height, conTexto: true }],
        });
        await this.sacarImagenes(pdf, page, h);
        h.foto = true;
        return h;
    },

    // cada imagen sale original si se puede, si no se recorta de la hoja dibujada
    async sacarImagenes(pdf, page, h) {
        const todas = [...h.imagenes, ...h.flotantes, ...h.tablas.flatMap(t => t.celdas.flatMap(c => c.imagenes || []))];
        if (!todas.length) return;
        const hojas = {};
        const dibujada = async (sinTexto) => {
            if (!hojas[sinTexto]) hojas[sinTexto] = await Lector.dibujar(pdf, page, this.ESCALA_RECORTE, sinTexto, h.giro);
            return hojas[sinTexto];
        };
        for (const im of todas) {
            let c = null;
            if (im.original && im.id) {
                c = await this.imagenOriginal(page, im);
                if (c) im.clave = `${im.id}-${Math.round(im.w)}-${Math.round(im.h)}`;
            }
            if (!c) {
                const lienzo = await dibujada(!im.conTexto);
                const e = this.ESCALA_RECORTE;
                const x = Math.max(0, Math.floor(im.x * e)), y = Math.max(0, Math.floor(im.y * e));
                const w = Math.min(lienzo.width - x, Math.ceil(im.w * e)), a = Math.min(lienzo.height - y, Math.ceil(im.h * e));
                if (w < 1 || a < 1) continue;
                c = document.createElement('canvas');
                c.width = w; c.height = a;
                c.getContext('2d', { willReadFrequently: true }).drawImage(lienzo, x, y, w, a, 0, 0, w, a);
                // el tamano se ajusta a los pixeles que de verdad se recortaron
                im.x = x / e; im.y = y / e; im.w = w / e; im.h = a / e;
            }
            await this.guardarImagen(im, c);
        }
        Object.values(hojas).forEach(c => { c.width = 0; c.height = 0; });
    },

    async imagenOriginal(page, im) {
        const o = await Lector.objeto(page, im.id);
        if (!o) return null;
        const w = o.width, h = o.height;
        if (!w || !h) return null;
        const c = document.createElement('canvas');
        // mas de esto no se nota y el archivo pesa de mas
        const k = Math.min(1, 2400 / Math.max(w, h), Math.max(im.w / w, im.h / h) * 5);
        c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
        const x = c.getContext('2d', { willReadFrequently: true });
        x.imageSmoothingQuality = 'high';
        if (o.bitmap) { x.drawImage(o.bitmap, 0, 0, c.width, c.height); return c; }
        if (!o.data) return null;
        const t = document.createElement('canvas');
        t.width = w; t.height = h;
        const tx = t.getContext('2d'), id = tx.createImageData(w, h), d = id.data, s = o.data;
        // 1 es blanco y negro, 2 es rgb y 3 es rgba
        if (o.kind === 3) d.set(s.subarray(0, d.length));
        else if (o.kind === 2) for (let i = 0, j = 0; j < d.length; i += 3, j += 4) { d[j] = s[i]; d[j + 1] = s[i + 1]; d[j + 2] = s[i + 2]; d[j + 3] = 255; }
        else if (o.kind === 1) {
            const fila = (w + 7) >> 3;
            for (let y = 0; y < h; y++) for (let q = 0; q < w; q++) {
                const v = s[y * fila + (q >> 3)] & (128 >> (q & 7)) ? 255 : 0, j = (y * w + q) * 4;
                d[j] = d[j + 1] = d[j + 2] = v; d[j + 3] = 255;
            }
        } else return null;
        tx.putImageData(id, 0, 0);
        x.drawImage(t, 0, 0, c.width, c.height);
        t.width = 0; t.height = 0;
        return c;
    },

    // las fotos grandes van en jpg y lo demas en png
    async guardarImagen(im, c) {
        const w = c.width, h = c.height;
        const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
        let claro = false;
        const colores = new Set(), paso = Math.max(4, Math.floor(d.length / 4 / 20000) * 4);
        for (let i = 0; i < d.length; i += paso) {
            if (d[i + 3] < 250) claro = true;
            if (colores.size < 3000) colores.add(d[i] >> 2 << 12 | d[i + 1] >> 2 << 6 | d[i + 2] >> 2);
        }
        const foto = !claro && w * h > 60000 && colores.size > 1200;
        const blob = await new Promise(r => c.toBlob(r, foto ? 'image/jpeg' : 'image/png', 0.92));
        im.bytes = new Uint8Array(await blob.arrayBuffer());
        im.ext = foto ? 'jpg' : 'png';
        im.px = [w, h];
        c.width = 0; c.height = 0;
    },
});
