// insertar un pdf en medio de otro, despues de la pagina que se escoja
// el principal se carga tal cual con pdf-lib y solo se le meten las paginas nuevas
// asi no pierde marcadores ni datos del documento original
Object.assign(app, {
    insBase: null,          // documento principal, file doc y total
    insExtra: null,         // pdf que se va a meter
    insDespues: null,       // cuantas paginas del principal quedan antes de las nuevas
    insThumbs: new Map(),   // miniaturas ya dibujadas, la llave es base o extra mas el numero
    _insGen: { base: 0, extra: 0 },
    _insCola: Promise.resolve(),
    _insObserver: null,
    _insResultado: null,
    _insTimer: null,

    // si el pdf nuevo trae muchas paginas no se dibujan todas en la vista previa
    INS_NUEVAS_VISIBLES: 12,

    _insEsc(txt) {
        return String(txt).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    },

    _insPl(n, uno, varios) {
        return `${n} ${n === 1 ? uno : varios}`;
    },

    async insCargar(cual, file) {
        if (!file || file.type !== 'application/pdf') {
            this.toast('Solo se aceptan archivos PDF', 'error');
            return;
        }

        const zona = document.getElementById(`ins-${cual}-label`);
        zona.classList.add('ins-cargando');

        try {
            const doc = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
            const anterior = this[cual === 'base' ? 'insBase' : 'insExtra'];
            if (anterior) anterior.doc.destroy();

            const info = { file, doc, total: doc.numPages };
            if (cual === 'base') {
                this.insBase = info;
                // si ya habia una posicion se respeta mientras quepa en el nuevo
                this.insDespues = this.insDespues === null ? info.total : Math.min(this.insDespues, info.total);
            } else {
                this.insExtra = info;
                document.getElementById('ins-rango').value = '';
            }

            this._insOlvidarThumbs(cual);
            this._insResultado = null;
            this.insRender();
        } catch (err) {
            console.error('[insertar] no se pudo leer', err);
            const clave = err && err.name === 'PasswordException';
            this.toast(clave ? 'Ese PDF tiene contraseña, primero quítasela' : 'No se pudo leer el PDF, puede estar dañado', 'error');
        } finally {
            zona.classList.remove('ins-cargando');
        }
    },

    insQuitarExtra() {
        if (this.insExtra) this.insExtra.doc.destroy();
        this.insExtra = null;
        this._insOlvidarThumbs('extra');
        document.getElementById('ins-rango').value = '';
        this._insResultado = null;
        this.insRender();
    },

    // por si los soltaron al reves
    insIntercambiar() {
        if (!this.insBase || !this.insExtra) return;
        [this.insBase, this.insExtra] = [this.insExtra, this.insBase];
        this._insOlvidarThumbs('base');
        this._insOlvidarThumbs('extra');
        document.getElementById('ins-rango').value = '';
        this.insDespues = Math.min(this.insDespues, this.insBase.total);
        this._insResultado = null;
        this.insRender();
    },

    _insOlvidarThumbs(cual) {
        this._insGen[cual]++;
        for (const k of [...this.insThumbs.keys()]) {
            if (k.startsWith(cual + ':')) this.insThumbs.delete(k);
        }
    },

    // paginas del pdf nuevo que se van a meter, en el orden que las escribieron
    // vacio es todas y null es que el texto esta mal
    _insNuevas() {
        if (!this.insExtra) return [];
        const txt = document.getElementById('ins-rango').value.trim();
        if (!txt) return Array.from({ length: this.insExtra.total }, (_, i) => i + 1);
        const set = this._parseRangos(txt, this.insExtra.total);
        return set ? [...set] : null;
    },

    insPosicion(n, mover) {
        if (!this.insBase) return;
        const v = Math.max(0, Math.min(this.insBase.total, parseInt(n)));
        if (isNaN(v)) return;
        this.insDespues = v;
        this._insResultado = null;
        this.insRender();
        if (mover) this._insVerBloque();
    },

    _insVerBloque() {
        const el = document.querySelector('#ins-grid [data-bloque]');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    },

    // las miniaturas se dibujan de una en una y solo las que se ven
    _insPedirThumb(key) {
        const [cual, num] = key.split(':');
        const gen = this._insGen[cual];
        this._insCola = this._insCola.then(async () => {
            const info = cual === 'base' ? this.insBase : this.insExtra;
            if (!info || gen !== this._insGen[cual]) return;
            if (!this.insThumbs.has(key)) {
                if (!document.querySelector(`img[data-key="${key}"]`)) return;
                try {
                    const page = await info.doc.getPage(parseInt(num));
                    const vp = page.getViewport({ scale: info.total > 80 ? 0.3 : 0.4 });
                    const canvas = document.createElement('canvas');
                    canvas.width = vp.width;
                    canvas.height = vp.height;
                    await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
                    const webp = canvas.toDataURL('image/webp', 0.6);
                    const url = webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.65);
                    canvas.width = 0;
                    canvas.height = 0;
                    page.cleanup();
                    if (gen !== this._insGen[cual]) return;
                    this.insThumbs.set(key, url);
                } catch (err) {
                    console.warn(`[insertar] miniatura ${key}`, err);
                    return;
                }
            }
            document.querySelectorAll(`img[data-key="${key}"]`).forEach(img => {
                img.src = this.insThumbs.get(key);
                img.classList.add('listo');
            });
        });
    },

    _insObservar() {
        if (!this._insObserver) {
            this._insObserver = new IntersectionObserver(entries => {
                entries.forEach(e => {
                    if (!e.isIntersecting) return;
                    this._insObserver.unobserve(e.target);
                    this._insPedirThumb(e.target.dataset.key);
                });
            }, { rootMargin: '300px' });
        }
        this._insObserver.disconnect();
        document.querySelectorAll('#insert-pdf img[data-key]').forEach(img => {
            const url = this.insThumbs.get(img.dataset.key);
            if (url) { img.src = url; img.classList.add('listo'); }
            else this._insObserver.observe(img);
        });
    },

    _insThumbHtml(key, alt) {
        return `<div class="ins-thumb"><img data-key="${key}" alt="${alt}" draggable="false"><i class="fa-solid fa-spinner fa-spin"></i></div>`;
    },

    _insArchivoHtml(cual) {
        const info = cual === 'base' ? this.insBase : this.insExtra;
        const nombre = this._insEsc(info.file.name);
        const quitar = cual === 'extra'
            ? `<button type="button" class="ins-file-btn ins-file-del" onclick="app.insQuitarExtra()" title="Quitar"><i class="fa-solid fa-xmark"></i></button>`
            : '';
        return `
            <div class="ins-file-mini">${this._insThumbHtml(cual + ':1', 'Primera página')}</div>
            <div class="ins-file-info">
                <p class="ins-file-name" title="${nombre}">${nombre}</p>
                <p class="ins-file-meta">${this._insPl(info.total, 'página', 'páginas')} · ${this.formatSize(info.file.size)}</p>
            </div>
            <label for="ins-${cual}-input" class="ins-file-btn" title="Cambiar archivo"><i class="fa-solid fa-arrow-rotate-left"></i></label>
            ${quitar}`;
    },

    insRender() {
        ['base', 'extra'].forEach(cual => {
            const info = cual === 'base' ? this.insBase : this.insExtra;
            document.getElementById(`ins-${cual}-label`).classList.toggle('hidden', !!info);
            const card = document.getElementById(`ins-${cual}-file`);
            card.classList.toggle('hidden', !info);
            card.innerHTML = info ? this._insArchivoHtml(cual) : '';
        });
        document.getElementById('ins-swap').classList.toggle('hidden', !(this.insBase && this.insExtra));

        const hay = !!this.insBase;
        document.getElementById('ins-editor').classList.toggle('hidden', !hay);
        document.getElementById('ins-action-bar').classList.toggle('hidden', !hay);
        if (!hay) {
            this._insObservar();
            return;
        }

        const total = this.insBase.total;
        const d = this.insDespues;
        const nuevas = this._insNuevas();
        const k = nuevas ? nuevas.length : 0;

        const pos = document.getElementById('ins-pos');
        pos.max = total;
        if (document.activeElement !== pos) pos.value = d;
        document.getElementById('ins-pos-total').textContent = `de ${total}`;
        document.getElementById('ins-pos-menos').disabled = d <= 0;
        document.getElementById('ins-pos-mas').disabled = d >= total;

        const rango = document.getElementById('ins-rango');
        rango.disabled = !this.insExtra;
        rango.placeholder = this.insExtra ? `Todas (1-${this.insExtra.total}) o ej. 1-2, 5` : 'Primero escoge el PDF';
        rango.classList.toggle('ins-error', nuevas === null);
        document.getElementById('ins-rango-info').textContent = !this.insExtra ? ''
            : nuevas === null ? `Usa números del 1 al ${this.insExtra.total}`
            : `${k} de ${this.insExtra.total}`;

        this._insRenderGrid(nuevas);
        this._insRenderResumen(nuevas);
        this._insObservar();
    },

    _insRenderGrid(nuevas) {
        const grid = document.getElementById('ins-grid');
        const frag = document.createDocumentFragment();
        const total = this.insBase.total;
        const d = this.insDespues;
        const k = nuevas ? nuevas.length : 0;

        const cardBase = (n, final) => {
            const el = document.createElement('div');
            el.className = 'ins-card' + (n === d ? ' punto' : '');
            el.dataset.despues = n;
            el.title = `Insertar después de la página ${n}`;
            el.innerHTML = `${this._insThumbHtml('base:' + n, 'Página ' + n)}
                <span class="ins-num">${final}</span>
                <div class="ins-foot">${final === n ? `Pág. ${n}` : `Antes pág. ${n}`}</div>`;
            return el;
        };

        for (let n = 1; n <= d; n++) frag.appendChild(cardBase(n, n));

        if (!this.insExtra || nuevas === null || !k) {
            const hueco = document.createElement(this.insExtra ? 'div' : 'label');
            hueco.className = 'ins-card ins-hueco';
            hueco.dataset.bloque = '1';
            if (!this.insExtra) hueco.htmlFor = 'ins-extra-input';
            hueco.innerHTML = `<div class="ins-hueco-body">
                    <i class="fa-solid ${this.insExtra ? 'fa-triangle-exclamation' : 'fa-file-circle-plus'}"></i>
                    <span>${this.insExtra ? 'Revisa las páginas a insertar' : 'Aquí entran las páginas nuevas'}</span>
                </div>`;
            frag.appendChild(hueco);
        } else {
            const visibles = nuevas.length > this.INS_NUEVAS_VISIBLES ? nuevas.slice(0, this.INS_NUEVAS_VISIBLES - 1) : nuevas;
            visibles.forEach((p, i) => {
                const el = document.createElement('div');
                el.className = 'ins-card nueva';
                if (i === 0) el.dataset.bloque = '1';
                el.innerHTML = `${this._insThumbHtml('extra:' + p, 'Página nueva ' + p)}
                    <span class="ins-num">${d + i + 1}</span>
                    <span class="ins-tag">Nueva</span>
                    <div class="ins-foot">Pág. ${p} del nuevo</div>`;
                frag.appendChild(el);
            });
            if (visibles.length < k) {
                const mas = document.createElement('div');
                mas.className = 'ins-card nueva ins-hueco';
                mas.innerHTML = `<div class="ins-hueco-body"><i class="fa-solid fa-layer-group"></i>
                    <span>y ${k - visibles.length} nuevas más</span><small>hasta la ${d + k}</small></div>`;
                frag.appendChild(mas);
            }
        }

        for (let n = d + 1; n <= total; n++) frag.appendChild(cardBase(n, n + k));

        grid.innerHTML = '';
        grid.appendChild(frag);
    },

    _insRenderResumen(nuevas) {
        const total = this.insBase.total;
        const d = this.insDespues;
        const k = nuevas ? nuevas.length : 0;
        const listo = !!this.insExtra && k > 0;

        let donde;
        if (d === 0) donde = 'Al inicio, antes de la página 1';
        else if (d === total) donde = `Al final, después de la página ${total}`;
        else donde = `Entre la página ${d} y la ${d + 1}`;
        document.getElementById('ins-donde').textContent = donde;

        const resumen = document.getElementById('ins-resumen');
        if (!this.insExtra) {
            resumen.textContent = 'Escoge el PDF que vas a insertar';
        } else if (!listo) {
            resumen.textContent = 'Revisa las páginas a insertar';
        } else {
            const nuevasTxt = k === 1 ? `la ${d + 1} es la nueva` : `de la ${d + 1} a la ${d + k} son nuevas`;
            resumen.textContent = `Quedará de ${total + k} páginas, ${nuevasTxt}`;
        }

        document.getElementById('btn-insert').disabled = !listo;
        document.getElementById('btn-ins-seguir').classList.toggle('hidden', !this._insResultado);
    },

    async insGenerar() {
        const nuevas = this._insNuevas();
        if (!this.insBase || !this.insExtra || !nuevas || !nuevas.length) return;

        const btn = document.getElementById('btn-insert');
        const html = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> <span>Insertando...</span>';

        try {
            const base = await PDFLib.PDFDocument.load(await this.insBase.file.arrayBuffer());
            const extra = await PDFLib.PDFDocument.load(await this.insExtra.file.arrayBuffer());

            const d = this.insDespues;
            const copias = await base.copyPages(extra, nuevas.map(n => n - 1));
            copias.forEach((pg, i) => base.insertPage(d + i, pg));

            const bytes = await base.save();
            const nombre = this.insBase.file.name.replace(/\.pdf$/i, '') + '_insertado.pdf';
            this.download(new Blob([bytes], { type: 'application/pdf' }), nombre);
            this._insResultado = { bytes, nombre };

            const donde = d === 0 ? 'al inicio' : d === this.insBase.total ? 'al final' : `después de la página ${d}`;
            this.toast(`¡Listo! ${this._insPl(copias.length, 'página insertada', 'páginas insertadas')} ${donde} ✓`);
        } catch (err) {
            console.error('[insertar]', err);
            const cifrado = err && /encrypt/i.test(err.message || '');
            this.toast(cifrado ? 'Uno de los PDFs viene protegido, primero quítale la protección' : 'No se pudo insertar, revisa que los PDFs no estén dañados', 'error');
        } finally {
            btn.innerHTML = html;
            this.insRender();
        }
    },

    // el resultado pasa a ser el principal para meterle otra cosa en otro lado
    async insSeguir() {
        if (!this._insResultado) return;
        const { bytes, nombre } = this._insResultado;
        const file = new File([bytes], nombre, { type: 'application/pdf' });
        if (this.insExtra) this.insExtra.doc.destroy();
        this.insExtra = null;
        this._insOlvidarThumbs('extra');
        document.getElementById('ins-rango').value = '';
        await this.insCargar('base', file);
        this.toast('Ahora escoge el siguiente PDF a insertar', 'info');
        window.scrollTo({ top: 0, behavior: 'smooth' });
    },

    resetInsert() {
        if (this.insBase) this.insBase.doc.destroy();
        if (this.insExtra) this.insExtra.doc.destroy();
        this.insBase = null;
        this.insExtra = null;
        this.insDespues = null;
        this._insResultado = null;
        this._insOlvidarThumbs('base');
        this._insOlvidarThumbs('extra');
        const rango = document.getElementById('ins-rango');
        if (rango) rango.value = '';
        if (document.getElementById('ins-grid')) this.insRender();
    },

    initInsert() {
        ['base', 'extra'].forEach(cual => {
            document.getElementById(`ins-${cual}-input`).addEventListener('change', e => {
                // se copia antes de limpiar el input porque la lista se vacia sola
                const files = Array.from(this.getFiles(e) || []);
                e.target.value = '';
                if (!files.length) return;
                this.insCargar(cual, files[0]);
                // si sueltan dos de un solo en el principal el segundo va como el nuevo
                if (cual === 'base' && files.length > 1 && !this.insExtra) this.insCargar('extra', files[1]);
            });
        });

        const pos = document.getElementById('ins-pos');
        // mientras escribe no se mueve la pantalla, al dar enter o salir del campo si
        pos.addEventListener('input', () => {
            clearTimeout(this._insTimer);
            this._insTimer = setTimeout(() => {
                if (pos.value !== '') this.insPosicion(pos.value, false);
            }, 250);
        });
        pos.addEventListener('change', () => {
            clearTimeout(this._insTimer);
            if (pos.value !== '') this.insPosicion(pos.value, true);
        });
        pos.addEventListener('blur', () => { if (this.insBase) pos.value = this.insDespues; });
        pos.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); pos.blur(); } });

        document.getElementById('ins-pos-menos').addEventListener('click', () => this.insPosicion(this.insDespues - 1, true));
        document.getElementById('ins-pos-mas').addEventListener('click', () => this.insPosicion(this.insDespues + 1, true));
        document.getElementById('ins-pos-inicio').addEventListener('click', () => this.insPosicion(0, true));
        document.getElementById('ins-pos-final').addEventListener('click', () => this.insPosicion(this.insBase.total, true));

        const rango = document.getElementById('ins-rango');
        rango.addEventListener('input', () => {
            clearTimeout(this._insTimer);
            this._insTimer = setTimeout(() => { this._insResultado = null; this.insRender(); }, 300);
        });

        // tocar una pagina del principal pone las nuevas justo despues de esa
        document.getElementById('ins-grid').addEventListener('click', e => {
            const card = e.target.closest('.ins-card[data-despues]');
            if (card) this.insPosicion(card.dataset.despues, false);
        });

        document.getElementById('ins-swap').addEventListener('click', () => this.insIntercambiar());
        document.getElementById('btn-insert').addEventListener('click', () => this.insGenerar());
        document.getElementById('btn-ins-seguir').addEventListener('click', () => this.insSeguir());
    },
});

app.inits.push(app.initInsert);
app.resetters.push(app.resetInsert);
