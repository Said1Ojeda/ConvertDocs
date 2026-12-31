// pdf a word con el mismo formato, sin internet y sin api
// aca tambien va lo de enderezar y limpiar las hojas escaneadas
Object.assign(app, {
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
        const grados = Math.abs(angulo) > 0.0012 && Math.abs(angulo) < 0.2 ? angulo * 180 / Math.PI : 0;
        if (grados) this.girar(canvas, ctx, grados);
        return { giro, grados };
    },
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

    async wordFormato(file) {
        const loader = document.getElementById('word-loader');
        const status = document.getElementById('word-status');
        loader.style.display = 'block';
        status.style.color = '';
        status.innerText = 'Leyendo el PDF...';
        try {
            const { hojas, conOcr } = await this.leerHojas(file, this.avisoHojas('word-pf', 'word-pw', status));
            const paginas = Acomodo.comunes(hojas).map(h => Parrafos.pagina(h));
            this.progress('word-pf', 'word-pw', 100);
            this.download(await WordXml.crear(paginas), file.name.replace(/\.pdf$/i, '') + '.docx');
            status.innerText = this.avisoOcr(hojas, conOcr);
            this.toast('PDF convertido a Word ✓');
        } catch (err) {
            this.errorConversion('word', err);
        } finally {
            loader.style.display = 'none';
            this._ocrAvance = null;
        }
    },
});
