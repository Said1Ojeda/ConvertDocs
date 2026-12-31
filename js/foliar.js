// foliar = ponerle numero a cada hoja en la esquina que se escoja
// se le escribe encima al mismo pdf, asi no pierde marcadores ni calidad
// el numero siempre sale derecho aunque la hoja venga girada
Object.assign(app, {
    folFile: null,
    folPdf: null,
    folVista: 1,
    folBase: null,
    folFuente: null,
    folCaja: null,
    folTurno: 0,
    folSiguiente: 1,
    FOL_MARGEN: 28,
    FOL_COLORES: { negro: [0, 0, 0], azul: [0.09, 0.2, 0.6], rojo: [0.78, 0.1, 0.1] },
    // que tan lejos de la orilla va el numero, cambia cuando se arrastra
    folAjuste: null,

    folOpciones() {
        const total = this.folPdf ? this.folPdf.numPages : 1;
        const val = id => document.getElementById(id).value;
        const num = (id, def) => {
            const n = parseInt(val(id), 10);
            return isNaN(n) ? def : n;
        };
        const desde = Math.min(Math.max(num('fol-desde', 1), 1), total);
        const hasta = Math.min(Math.max(num('fol-hasta', total), desde), total);
        const saltar = val('fol-saltar').trim();
        return {
            inicio: Math.max(num('fol-inicio', 1), 0),
            desde,
            hasta,
            pos: val('fol-pos'),
            formato: val('fol-formato'),
            tam: num('fol-tam', 12),
            color: this.FOL_COLORES[val('fol-color')],
            alReves: val('fol-orden') === 'reves',
            soloFrente: val('fol-caras') === 'frente',
            // null es que lo escribieron mal
            saltar: saltar ? this._parseRangos(saltar, total) : new Set(),
            fondo: document.getElementById('fol-fondo').checked,
            reporte: document.getElementById('fol-reporte').checked,
        };
    },

    // que numero le toca a cada pagina, las que no estan en el mapa van sin numero
    folPlan(op) {
        const paginas = [];
        for (let p = op.desde; p <= op.hasta; p++) {
            if (op.soloFrente && (p - op.desde) % 2) continue;
            if (op.saltar?.has(p)) continue;
            paginas.push(p);
        }
        if (op.alReves) paginas.reverse();
        return new Map(paginas.map((p, i) => [p, op.inicio + i]));
    },

    folTexto(n, op, ultimo) {
        if (op.formato === 'ceros') return String(n).padStart(4, '0');
        if (op.formato === 'letras') return `${n} (${this.folEnLetras(n)})`;
        if (op.formato === 'pagina') return `Página ${n} de ${ultimo}`;
        if (op.formato === 'folio') return `Folio ${n}`;
        return String(n);
    },

    folEnLetras(n) {
        const hasta29 = ('cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince '
            + 'dieciséis diecisiete dieciocho diecinueve veinte veintiuno veintidós veintitrés veinticuatro '
            + 'veinticinco veintiséis veintisiete veintiocho veintinueve').split(' ');
        const decenas = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];
        const centenas = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos',
            'seiscientos', 'setecientos', 'ochocientos', 'novecientos'];
        if (n < 30) return hasta29[n];
        if (n < 100) return decenas[Math.floor(n / 10)] + (n % 10 ? ' y ' + hasta29[n % 10] : '');
        if (n === 100) return 'cien';
        if (n < 1000) return centenas[Math.floor(n / 100)] + (n % 100 ? ' ' + this.folEnLetras(n % 100) : '');
        if (n >= 1000000) return String(n);
        // veintiuno mil no se dice, es veintiun mil
        const miles = this.folEnLetras(Math.floor(n / 1000)).replace(/veintiuno$/, 'veintiún').replace(/uno$/, 'un');
        const resto = n % 1000 ? ' ' + this.folEnLetras(n % 1000) : '';
        return (miles === 'un' ? 'mil' : miles + ' mil') + resto;
    },

    // donde va el texto en la hoja como se ve, con y hacia arriba como en el pdf
    folUbicar(vw, vh, tw, tam, pos) {
        const [vert, horiz] = pos.split('-');
        const aj = this.folAjuste || { x: horiz === 'centro' ? 0 : this.FOL_MARGEN, y: this.FOL_MARGEN };
        let vx = aj.x;
        if (horiz === 'der') vx = vw - aj.x - tw;
        else if (horiz === 'centro') vx = (vw - tw) / 2 + aj.x;
        const vy = vert === 'sup' ? vh - aj.y - tam : aj.y;
        return this.folDentro(vx, vy, vw, vh, tw, tam);
    },

    // para que nunca se salga de la hoja
    folDentro(vx, vy, vw, vh, tw, tam) {
        return {
            vx: Math.max(4, Math.min(vx, vw - tw - 4)),
            vy: Math.max(4 + tam * 0.25, Math.min(vy, vh - tam - 4)),
        };
    },

    // guarda el lugar contra la esquina mas cercana, asi queda bien aunque haya carta y oficio
    folPonerEn(vx, vy) {
        const c = this.folCaja;
        if (!c) return;
        const p = this.folDentro(vx, vy, c.vw, c.vh, c.tw, c.tam);
        const cx = (p.vx + c.tw / 2) / c.vw;
        const horiz = cx < 1 / 3 ? 'izq' : cx > 2 / 3 ? 'der' : 'centro';
        const vert = p.vy + c.tam / 2 > c.vh / 2 ? 'sup' : 'inf';
        const x = { izq: p.vx, der: c.vw - c.tw - p.vx, centro: p.vx - (c.vw - c.tw) / 2 }[horiz];
        this.folAjuste = { x, y: vert === 'sup' ? c.vh - c.tam - p.vy : p.vy };
        document.getElementById('fol-pos').value = `${vert}-${horiz}`;
        this.folPintarVista(true);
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
        let firmado = false;

        try {
            const buf = await file.arrayBuffer();
            // se revisa de una vez si esta protegido, para no enterarse hasta el final
            const doc = await PDFLib.PDFDocument.load(buf.slice(0));
            firmado = this.folTieneFirma(doc);
            // solo para medir el texto igual que como va a salir
            const aparte = await PDFLib.PDFDocument.create();
            this.folFuente = await aparte.embedFont(PDFLib.StandardFonts.HelveticaBold);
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
        document.getElementById('fol-saltar').value = '';
        document.getElementById('fol-firmado').classList.toggle('hidden', !firmado);
        document.getElementById('fol-otro').classList.add('hidden');
        document.getElementById('fol-label').classList.add('hidden');
        document.getElementById('fol-panel').classList.remove('hidden');
        status.innerText = '';
        this.folVista = 1;
        await this.folPintarVista();
    },

    folTieneFirma(doc) {
        const tipo = PDFLib.PDFName.of('Type');
        const rango = PDFLib.PDFName.of('ByteRange');
        const sig = PDFLib.PDFName.of('Sig');
        return doc.context.enumerateIndirectObjects()
            .some(([, o]) => o instanceof PDFLib.PDFDict && (o.get(tipo) === sig || o.has(rango)));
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
        const agarre = document.getElementById('fol-agarre');

        if (!soloNumero || !this.folBase || this.folBase.pagina !== this.folVista) {
            // si le dan rapido a las flechas solo cuenta la ultima
            const turno = ++this.folTurno;
            const pagina = this.folVista;
            const page = await this.folPdf.getPage(pagina);
            const vp1 = page.getViewport({ scale: 1 });
            const ancho = vp1.width * Math.min(328 / vp1.width, 430 / vp1.height);
            const escala = ancho / vp1.width * Math.min(window.devicePixelRatio || 1, 2);
            const vp = page.getViewport({ scale: escala });
            const base = document.createElement('canvas');
            base.width = Math.round(vp.width);
            base.height = Math.round(vp.height);
            const bctx = base.getContext('2d');
            bctx.fillStyle = '#fff';
            bctx.fillRect(0, 0, base.width, base.height);
            await page.render({ canvasContext: bctx, viewport: vp }).promise;
            if (turno !== this.folTurno || !this.folPdf) return;
            page.cleanup();
            this.folBase = { pagina, canvas: base, ancho, escala, vw: vp1.width, vh: vp1.height };
        }

        const b = this.folBase;
        const ctx = canvas.getContext('2d');
        canvas.width = b.canvas.width;
        canvas.height = b.canvas.height;
        canvas.style.width = b.ancho + 'px';
        ctx.drawImage(b.canvas, 0, 0);

        const op = this.folOpciones();
        const plan = this.folPlan(op);
        const n = plan.get(b.pagina);
        const texto = n === undefined ? null : this.folTexto(n, op, op.inicio + plan.size - 1);
        document.getElementById('fol-saltar').classList.toggle('fol-mal', op.saltar === null);
        document.getElementById('fol-vista-num').textContent = `Página ${b.pagina} de ${this.folPdf.numPages}`;
        document.getElementById('fol-ant').disabled = this.folVista <= 1;
        document.getElementById('fol-sig').disabled = this.folVista >= this.folPdf.numPages;
        document.getElementById('fol-vista-nota').textContent = texto
            ? 'Arrastra el número para ponerlo donde no estorbe' : 'Esta página queda sin número';
        document.getElementById('fol-regresar').classList.toggle('hidden', !this.folAjuste);
        agarre.classList.toggle('hidden', !texto);
        this.folCaja = null;
        if (!texto) return;

        const s = b.escala;
        const tw = this.folFuente.widthOfTextAtSize(texto, op.tam);
        const { vx, vy } = this.folUbicar(b.vw, b.vh, tw, op.tam, op.pos);
        this.folCaja = { vx, vy, tw, tam: op.tam, vw: b.vw, vh: b.vh };
        const caja = { x: vx - 3, y: b.vh - vy - op.tam - 2, w: tw + 6, h: op.tam * 1.25 + 4 };
        if (op.fondo) {
            ctx.fillStyle = '#fff';
            ctx.fillRect(caja.x * s, caja.y * s, caja.w * s, caja.h * s);
        }
        ctx.font = `bold ${op.tam * s}px Helvetica, Arial, sans-serif`;
        ctx.fillStyle = `rgb(${op.color.map(c => Math.round(c * 255)).join(',')})`;
        ctx.fillText(texto, vx * s, (b.vh - vy) * s, tw * s);

        agarre.style.left = caja.x / b.vw * 100 + '%';
        agarre.style.top = caja.y / b.vh * 100 + '%';
        agarre.style.width = caja.w / b.vw * 100 + '%';
        agarre.style.height = caja.h / b.vh * 100 + '%';
    },

    async folGenerar() {
        if (!this.folFile) return;
        const btn = document.getElementById('btn-foliar');
        const status = document.getElementById('fol-status');
        const op = this.folOpciones();
        const plan = this.folPlan(op);
        if (op.saltar === null) {
            this.toast(`Las páginas sin número van entre 1 y ${this.folPdf.numPages}, por ejemplo 5, 8-10`, 'error');
            document.getElementById('fol-mas').open = true;
            document.getElementById('fol-saltar').focus();
            return;
        }
        if (!plan.size) { this.toast('Así ninguna página lleva número', 'error'); return; }
        const ultimo = op.inicio + plan.size - 1;
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Foliando...';
        status.style.color = '';

        try {
            // se lee de nuevo cada vez para no ponerle dos numeros si se descarga otra vez
            const doc = await PDFLib.PDFDocument.load(await this.folFile.arrayBuffer());
            const fuente = await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
            const paginas = doc.getPages();

            paginas.forEach((pg, i) => {
                if (!plan.has(i + 1)) return;
                const texto = this.folTexto(plan.get(i + 1), op, ultimo);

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
                    size: op.tam, font: fuente, color: PDFLib.rgb(...op.color), rotate: rot,
                });
            });

            if (op.reporte) await this.folHojaReporte(doc, fuente, op, plan);

            const out = await doc.save();
            const nombre = this.folFile.name.replace(/\.pdf$/i, '') + '_foliado.pdf';
            this.download(new Blob([out], { type: 'application/pdf' }), nombre);
            const n = plan.size;
            status.innerText = `¡Listo! Se numeraron ${n} página${n !== 1 ? 's' : ''}, del ${op.inicio} al ${ultimo}.`;
            this.folSiguiente = ultimo + 1;
            document.getElementById('fol-otro-num').textContent = ultimo + 1;
            document.getElementById('fol-otro').classList.remove('hidden');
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

    // 1, 2, 3, 7 queda como 1-3, 7
    folJuntar(paginas) {
        const tramos = [];
        paginas.forEach(p => {
            const t = tramos[tramos.length - 1];
            if (t && p === t[1] + 1) t[1] = p;
            else tramos.push([p, p]);
        });
        return tramos.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(', ');
    },

    // hoja carta al final con el resumen de lo que se folio
    async folHojaReporte(doc, negrita, op, plan) {
        const total = doc.getPageCount();
        const normal = await doc.embedFont(PDFLib.StandardFonts.Helvetica);
        const hoja = doc.addPage([612, 792]);
        const gris = PDFLib.rgb(0.45, 0.45, 0.45);
        const linea = PDFLib.rgb(0.8, 0.8, 0.8);
        const izq = 64;
        const der = 612 - 64;
        const colDato = 220;

        // el nombre del archivo puede traer emojis o letras que la fuente no tiene
        const limpio = txt => [...txt.normalize('NFC')].map(c => {
            try { normal.encodeText(c); return c; } catch (e) { return '?'; }
        }).join('');

        const partir = (txt, ancho) => {
            const renglones = [''];
            for (let palabra of txt.split(/(?<=[\s_-])/)) {
                const cabe = t => normal.widthOfTextAtSize(t.trimEnd(), 11) <= ancho;
                if (!cabe(renglones[renglones.length - 1] + palabra) && renglones[renglones.length - 1]) renglones.push('');
                while (!cabe(palabra)) {
                    let k = palabra.length - 1;
                    while (!cabe(palabra.slice(0, k))) k--;
                    renglones[renglones.length - 1] = palabra.slice(0, k);
                    renglones.push('');
                    palabra = palabra.slice(k);
                }
                renglones[renglones.length - 1] += palabra;
            }
            return renglones;
        };

        const ultimo = op.inicio + plan.size - 1;
        const num = n => (op.formato === 'ceros' ? String(n).padStart(4, '0') : String(n));
        const sinNumero = [];
        for (let p = 1; p <= total; p++) {
            const reverso = op.soloFrente && p > op.desde && p <= op.hasta && (p - op.desde) % 2;
            if (!plan.has(p) && !reverso) sinNumero.push(p);
        }

        const datos = [
            ['Documento', limpio(this.folFile.name)],
            ['Fecha', limpio(new Date().toLocaleDateString('es-GT', { day: 'numeric', month: 'long', year: 'numeric' }))],
            ['Páginas del documento', String(total)],
            ['Primer folio', `${num(op.inicio)} (${this.folEnLetras(op.inicio)})`],
            ['Último folio', `${num(ultimo)} (${this.folEnLetras(ultimo)})`],
            ['Total de folios', `${plan.size} (${this.folEnLetras(plan.size)})`],
            ['Orden', op.alReves ? 'De la última página a la primera' : 'De la primera página a la última'],
            ['Numeración', op.soloFrente ? 'Solo el frente de cada hoja' : 'Todas las páginas'],
            ['Páginas sin número', sinNumero.length ? this.folJuntar(sinNumero) : 'Ninguna'],
        ];

        hoja.drawText('Reporte de foliación', { x: izq, y: 708, size: 20, font: negrita });
        let y = 672;
        datos.forEach(([titulo, dato]) => {
            hoja.drawLine({ start: { x: izq, y: y + 18 }, end: { x: der, y: y + 18 }, thickness: 0.5, color: linea });
            hoja.drawText(titulo, { x: izq, y, size: 11, font: negrita });
            let renglones = partir(dato, der - colDato);
            // que no se coma la firma si hay demasiadas paginas salteadas
            if (renglones.length > 8) renglones = [...renglones.slice(0, 7), `y otras más, ${sinNumero.length} en total`];
            renglones.forEach((r, i) => hoja.drawText(r.trimEnd(), { x: colDato, y: y - i * 15, size: 11, font: normal }));
            y -= renglones.length * 15 + 15;
        });
        hoja.drawLine({ start: { x: izq, y: y + 18 }, end: { x: der, y: y + 18 }, thickness: 0.5, color: linea });

        hoja.drawLine({ start: { x: 186, y: 130 }, end: { x: 426, y: 130 }, thickness: 0.8 });
        const pie = 'Nombre y firma de quien folió';
        hoja.drawText(pie, { x: (612 - normal.widthOfTextAtSize(pie, 10)) / 2, y: 114, size: 10, font: normal, color: gris });
    },

    resetFoliar() {
        this.folFile = null;
        this.folBase = null;
        this.folCaja = null;
        this.folAjuste = null;
        this.folTurno++;
        if (this.folPdf) { this.folPdf.destroy(); this.folPdf = null; }
        document.getElementById('fol-label').classList.remove('hidden');
        document.getElementById('fol-panel').classList.add('hidden');
        document.getElementById('fol-otro').classList.add('hidden');
    },

    folArrastre() {
        const agarre = document.getElementById('fol-agarre');
        const canvas = document.getElementById('fol-canvas');
        let ini = null;

        agarre.addEventListener('pointerdown', (e) => {
            if (!this.folCaja) return;
            e.preventDefault();
            agarre.focus({ preventScroll: true });
            agarre.setPointerCapture(e.pointerId);
            ini = { px: e.clientX, py: e.clientY, vx: this.folCaja.vx, vy: this.folCaja.vy };
        });
        agarre.addEventListener('pointermove', (e) => {
            if (!ini || !this.folCaja) return;
            const esc = canvas.clientWidth / this.folCaja.vw;
            this.folPonerEn(ini.vx + (e.clientX - ini.px) / esc, ini.vy - (e.clientY - ini.py) / esc);
        });
        ['pointerup', 'pointercancel'].forEach(ev => agarre.addEventListener(ev, () => { ini = null; }));

        // con las flechas del teclado se acomoda de a poquito
        agarre.addEventListener('keydown', (e) => {
            const paso = { ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, 2], ArrowDown: [0, -2] }[e.key];
            if (!paso || !this.folCaja) return;
            e.preventDefault();
            this.folPonerEn(this.folCaja.vx + paso[0], this.folCaja.vy + paso[1]);
        });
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
        // sigue la numeracion en otro pdf, para expedientes que vienen en varios archivos
        document.getElementById('fol-otro-input').addEventListener('change', async (e) => {
            const file = this.getFiles(e)?.[0];
            e.target.value = '';
            if (!file) return;
            const ajuste = this.folAjuste;
            this.resetFoliar();
            this.folAjuste = ajuste;
            document.getElementById('fol-inicio').value = this.folSiguiente;
            await this.folCargar(file);
        });

        // va antes que los demas para que la vista ya salga en la esquina nueva
        document.getElementById('fol-pos').addEventListener('input', () => { this.folAjuste = null; });
        ['fol-inicio', 'fol-desde', 'fol-hasta', 'fol-pos', 'fol-formato', 'fol-tam', 'fol-color',
            'fol-orden', 'fol-caras', 'fol-saltar', 'fol-fondo'].forEach(id => {
            const el = document.getElementById(id);
            el.addEventListener('input', () => this.folPintarVista(true));
            el.addEventListener('change', () => this.folPintarVista(true));
        });
        document.getElementById('fol-ant').addEventListener('click', () => this.folMoverVista(-1));
        document.getElementById('fol-sig').addEventListener('click', () => this.folMoverVista(1));
        document.getElementById('fol-regresar').addEventListener('click', () => {
            this.folAjuste = null;
            this.folPintarVista(true);
        });
        document.getElementById('btn-foliar').addEventListener('click', () => this.folGenerar());
        this.folArrastre();
    },
});

app.inits.push(app.initFoliar);
app.resetters.push(app.resetFoliar);
