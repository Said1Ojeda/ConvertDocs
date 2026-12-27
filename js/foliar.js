// foliar = ponerle numero a cada hoja en la esquina que se escoja
// se le escribe encima al mismo pdf, asi no pierde marcadores ni calidad
// el numero siempre sale derecho aunque la hoja venga girada
Object.assign(app, {
    folFile: null,
    folPdf: null,
    folVista: 1,
    folBase: null,
    FOL_MARGEN: 28,

    folOpciones() {
        const total = this.folPdf ? this.folPdf.numPages : 1;
        const num = (id, def) => {
            const n = parseInt(document.getElementById(id).value, 10);
            return isNaN(n) ? def : n;
        };
        let desde = Math.min(Math.max(num('fol-desde', 1), 1), total);
        let hasta = Math.min(Math.max(num('fol-hasta', total), desde), total);
        return {
            inicio: Math.max(num('fol-inicio', 1), 0),
            desde,
            hasta,
            pos: document.getElementById('fol-pos').value,
            formato: document.getElementById('fol-formato').value,
            tam: num('fol-tam', 12),
            fondo: document.getElementById('fol-fondo').checked,
        };
    },

    // null si esa pagina no lleva numero
    folTexto(pagina, op) {
        if (pagina < op.desde || pagina > op.hasta) return null;
        const n = op.inicio + (pagina - op.desde);
        const ultimo = op.inicio + (op.hasta - op.desde);
        if (op.formato === 'pagina') return `Página ${n} de ${ultimo}`;
        if (op.formato === 'folio') return `Folio ${n}`;
        return String(n);
    },

    // donde va el texto en la hoja como se ve, con y hacia arriba como en el pdf
    folUbicar(vw, vh, tw, tam, pos) {
        const m = this.FOL_MARGEN;
        const [vert, horiz] = pos.split('-');
        let vx = m;
        if (horiz === 'der') vx = vw - m - tw;
        else if (horiz === 'centro') vx = (vw - tw) / 2;
        const vy = vert === 'sup' ? vh - m - tam : m;
        return { vx, vy };
    },

    // pasa un punto de la hoja como se ve a la hoja sin girar
    folSinGiro(vx, vy, giro, W, H) {
        if (giro === 90) return { x: W - vy, y: vx };
        if (giro === 180) return { x: W - vx, y: H - vy };
        if (giro === 270) return { x: vy, y: H - vx };
        return { x: vx, y: vy };
    },

    async folCargar(file) {
        if (!file) return;
        if (file.type && file.type !== 'application/pdf') { this.toast('Solo se aceptan archivos PDF', 'error'); return; }
        const status = document.getElementById('fol-status');
        status.style.color = '';
        status.innerText = 'Leyendo el PDF...';

        try {
            const buf = await file.arrayBuffer();
            // se revisa de una vez si esta protegido, para no enterarse hasta el final
            await PDFLib.PDFDocument.load(buf.slice(0));
            this.folPdf = await pdfjsLib.getDocument({ data: buf }).promise;
        } catch (err) {
            console.error('[foliar] al cargar', err);
            status.style.color = '#E5322D';
            status.innerText = (err?.name === 'PasswordException' || /encrypt/i.test(err?.message || ''))
                ? 'Este PDF está protegido y no se le puede escribir encima. Quítale la protección y vuelve a intentar.'
                : 'No se pudo leer el PDF, prueba con otro archivo.';
            this.toast('No se pudo abrir el PDF', 'error');
            return;
        }

        this.folFile = file;
        const total = this.folPdf.numPages;
        document.getElementById('fol-nombre').textContent = file.name;
        document.getElementById('fol-paginas').textContent = `${total} página${total !== 1 ? 's' : ''} · ${this.formatSize(file.size)}`;
        document.getElementById('fol-desde').value = 1;
        document.getElementById('fol-desde').max = total;
        document.getElementById('fol-hasta').value = total;
        document.getElementById('fol-hasta').max = total;
        document.getElementById('fol-label').classList.add('hidden');
        document.getElementById('fol-panel').classList.remove('hidden');
        status.innerText = '';
        this.folVista = 1;
        await this.folPintarVista();
    },

    folMoverVista(paso) {
        if (!this.folPdf) return;
        const n = this.folVista + paso;
        if (n < 1 || n > this.folPdf.numPages) return;
        this.folVista = n;
        this.folPintarVista();
    },

    // dibuja la hoja una vez y luego solo se le pinta el numero encima
    async folPintarVista(soloNumero) {
        if (!this.folPdf) return;
        const canvas = document.getElementById('fol-canvas');
        const ctx = canvas.getContext('2d');

        if (!soloNumero || !this.folBase || this.folBase.pagina !== this.folVista) {
            const page = await this.folPdf.getPage(this.folVista);
            const vp1 = page.getViewport({ scale: 1 });
            const escala = 340 / Math.max(vp1.width, vp1.height);
            const vp = page.getViewport({ scale: escala });
            const base = document.createElement('canvas');
            base.width = Math.round(vp.width);
            base.height = Math.round(vp.height);
            const bctx = base.getContext('2d');
            bctx.fillStyle = '#fff';
            bctx.fillRect(0, 0, base.width, base.height);
            await page.render({ canvasContext: bctx, viewport: vp }).promise;
            page.cleanup();
            this.folBase = { pagina: this.folVista, canvas: base, escala, vw: vp1.width, vh: vp1.height };
        }

        const b = this.folBase;
        canvas.width = b.canvas.width;
        canvas.height = b.canvas.height;
        ctx.drawImage(b.canvas, 0, 0);

        const op = this.folOpciones();
        const texto = this.folTexto(this.folVista, op);
        document.getElementById('fol-vista-num').textContent = `Página ${this.folVista} de ${this.folPdf.numPages}`;
        document.getElementById('fol-ant').disabled = this.folVista <= 1;
        document.getElementById('fol-sig').disabled = this.folVista >= this.folPdf.numPages;
        document.getElementById('fol-vista-nota').textContent = texto ? `Lleva "${texto}"` : 'Esta página queda sin número';
        if (!texto) return;

        const s = b.escala;
        ctx.font = `bold ${op.tam * s}px Helvetica, Arial, sans-serif`;
        const tw = ctx.measureText(texto).width / s;
        const { vx, vy } = this.folUbicar(b.vw, b.vh, tw, op.tam, op.pos);
        if (op.fondo) {
            ctx.fillStyle = '#fff';
            ctx.fillRect((vx - 3) * s, (b.vh - vy - op.tam - 2) * s, (tw + 6) * s, (op.tam * 1.25 + 4) * s);
        }
        ctx.fillStyle = '#000';
        ctx.fillText(texto, vx * s, (b.vh - vy) * s);
    },

    async folGenerar() {
        if (!this.folFile) return;
        const btn = document.getElementById('btn-foliar');
        const status = document.getElementById('fol-status');
        const op = this.folOpciones();
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Foliando...';
        status.style.color = '';

        try {
            // se lee de nuevo cada vez para no ponerle dos numeros si se descarga otra vez
            const doc = await PDFLib.PDFDocument.load(await this.folFile.arrayBuffer());
            const fuente = await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
            const paginas = doc.getPages();

            paginas.forEach((pg, i) => {
                const texto = this.folTexto(i + 1, op);
                if (!texto) return;

                const caja = pg.getCropBox();
                const giro = (((pg.getRotation().angle || 0) % 360) + 360) % 360;
                const W = caja.width;
                const H = caja.height;
                const vw = giro % 180 ? H : W;
                const vh = giro % 180 ? W : H;
                const tw = fuente.widthOfTextAtSize(texto, op.tam);
                const { vx, vy } = this.folUbicar(vw, vh, tw, op.tam, op.pos);
                const rot = PDFLib.degrees(giro);

                if (op.fondo) {
                    const f = this.folSinGiro(vx - 3, vy - op.tam * 0.25 - 2, giro, W, H);
                    pg.drawRectangle({
                        x: f.x + caja.x, y: f.y + caja.y,
                        width: tw + 6, height: op.tam * 1.25 + 4,
                        color: PDFLib.rgb(1, 1, 1), rotate: rot,
                    });
                }
                const p = this.folSinGiro(vx, vy, giro, W, H);
                pg.drawText(texto, {
                    x: p.x + caja.x, y: p.y + caja.y,
                    size: op.tam, font: fuente, color: PDFLib.rgb(0, 0, 0), rotate: rot,
                });
            });

            const out = await doc.save();
            const nombre = this.folFile.name.replace(/\.pdf$/i, '') + '_foliado.pdf';
            this.download(new Blob([out], { type: 'application/pdf' }), nombre);
            const n = op.hasta - op.desde + 1;
            status.innerText = `¡Listo! Se numeraron ${n} página${n !== 1 ? 's' : ''}, del ${op.inicio} al ${op.inicio + n - 1}.`;
            this.toast('PDF foliado ✓');
        } catch (err) {
            console.error('[foliar] al generar', err);
            status.style.color = '#E5322D';
            status.innerText = 'No se pudo foliar el PDF, prueba con otro archivo.';
            this.toast('Error al foliar', 'error');
        } finally {
            btn.disabled = false;
            btn.innerHTML = '<i class="fa-solid fa-hashtag"></i> Foliar y descargar';
        }
    },

    resetFoliar() {
        this.folFile = null;
        this.folBase = null;
        if (this.folPdf) { this.folPdf.destroy(); this.folPdf = null; }
        document.getElementById('fol-label').classList.remove('hidden');
        document.getElementById('fol-panel').classList.add('hidden');
    },

    initFoliar() {
        document.getElementById('fol-input').addEventListener('change', async (e) => {
            const file = this.getFiles(e)?.[0];
            e.target.value = '';
            await this.folCargar(file);
        });
        document.getElementById('fol-cambiar').addEventListener('change', async (e) => {
            const file = this.getFiles(e)?.[0];
            e.target.value = '';
            if (file) { this.resetFoliar(); await this.folCargar(file); }
        });
        ['fol-inicio', 'fol-desde', 'fol-hasta', 'fol-pos', 'fol-formato', 'fol-tam', 'fol-fondo'].forEach(id => {
            const el = document.getElementById(id);
            el.addEventListener('input', () => this.folPintarVista(true));
            el.addEventListener('change', () => this.folPintarVista(true));
        });
        document.getElementById('fol-ant').addEventListener('click', () => this.folMoverVista(-1));
        document.getElementById('fol-sig').addEventListener('click', () => this.folMoverVista(1));
        document.getElementById('btn-foliar').addEventListener('click', () => this.folGenerar());
    },
});

app.inits.push(app.initFoliar);
app.resetters.push(app.resetFoliar);
