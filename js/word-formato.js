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
        c.getContext('2d').drawImage(canvas, x, y, w, h, 0, 0, w, h);
        const blob = await new Promise(res => c.toBlob(res, 'image/png'));
        c.width = 0; c.height = 0;
        return new Uint8Array(await blob.arrayBuffer());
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

    async paginaEscaneada(page, anchoPt, altoPt) {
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
            const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
            const res = await this.ocrImagen(await blob.arrayBuffer(), true);
            try {
                const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const maqueta = Maqueta.analizarPagina({ tsv: res.tsv, img, escala });
                if (maqueta.vacio && !maqueta.regiones.length) throw new Error('sin texto');
                const pagina = Maqueta.ordenar(maqueta, { escala, anchoPt, altoPt });
                pagina.imagenes = [];
                for (const r of maqueta.regiones) pagina.imagenes.push(await this.recortar(canvas, r));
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

                if (parrafos.join('').replace(/\s/g, '').length < this.MIN_CARACTERES_TEXTO) {
                    usoOcr++;
                    status.innerText = usoOcr === 1 && i === 1
                        ? `Página ${i} es escaneada, cargando el OCR (la primera vez tarda un poco)...`
                        : `Leyendo con OCR y armando el formato de la página ${i} de ${pdf.numPages}...`;
                    this._ocrAvance = (pct) =>
                        this.progress('word-pf', 'word-pw', Math.round(base + pct / pdf.numPages));
                    paginas.push(await this.paginaEscaneada(page, vp1.width, vp1.height));
                } else {
                    status.innerText = `Sacando texto de la página ${i} de ${pdf.numPages}...`;
                    paginas.push(this.paginaSimple(parrafos.length ? parrafos : [''], vp1.width, vp1.height));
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
