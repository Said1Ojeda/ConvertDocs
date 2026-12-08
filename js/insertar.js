// insertar un pdf en medio de otro, despues de la pagina que se escoja
// el principal se carga tal cual con pdf-lib y solo se le meten las paginas nuevas
// asi no pierde marcadores ni datos del documento original
Object.assign(app, {
    insBase: null,          // documento principal, file doc y total
    insExtra: null,         // pdf que se va a meter
    insDespues: null,       // pagina del principal despues de la cual van las nuevas
    insOrden: [],           // como va a quedar, b es del principal y e del nuevo
    insThumbs: new Map(),   // miniaturas ya dibujadas, la llave es base o extra mas el numero
    _insGen: { base: 0, extra: 0 },
    _insCola: Promise.resolve(),
    _insObserver: null,
    _insResultado: null,
    _insTimer: null,
    _insDrag: null,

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
                this.insOrden = [];
                // si ya habia una posicion se respeta mientras quepa en el nuevo
                this.insDespues = this.insDespues === null ? info.total : Math.min(this.insDespues, info.total);
            } else {
                this.insExtra = info;
                document.getElementById('ins-rango').value = '';
            }

            this._insOlvidarThumbs(cual);
            this._insResultado = null;
            this._insColocarNuevas();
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
        this._insColocarNuevas();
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
        this.insOrden = [];
        this._insResultado = null;
        this._insColocarNuevas();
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

    // junta las nuevas en un bloque despues de la pagina escogida
    // las del principal se quedan en el orden que el usuario les haya dado
    _insColocarNuevas() {
        if (!this.insBase) { this.insOrden = []; return; }
        let bases = this.insOrden.filter(it => it.t === 'b');
        if (bases.length !== this.insBase.total) {
            bases = Array.from({ length: this.insBase.total }, (_, i) => ({ t: 'b', n: i + 1 }));
        }
        const d = this.insDespues;
        const i = d === 0 ? 0 : bases.findIndex(it => it.n === d) + 1;
        const nuevas = (this._insNuevas() || []).map(n => ({ t: 'e', n }));
        this.insOrden = [...bases.slice(0, i), ...nuevas, ...bases.slice(i)];
    },

    // donde quedaron las nuevas despues de moverlas a mano
    _insBloque() {
        const idx = [];
        this.insOrden.forEach((it, i) => { if (it.t === 'e') idx.push(i); });
        if (!idx.length) return null;
        const juntas = idx[idx.length - 1] - idx[0] + 1 === idx.length;
        return { desde: idx[0], hasta: idx[idx.length - 1], total: idx.length, juntas };
    },

    _insLeerPosicion() {
        const b = this._insBloque();
        if (!b || !b.juntas) return;
        const antes = this.insOrden[b.desde - 1];
        this.insDespues = antes ? antes.n : 0;
    },

    // si el orden es distinto al que sale de solo escoger la pagina, hubo movimientos a mano
    _insHayMovimientos() {
        const actual = this.insOrden.map(it => it.t + it.n).join(',');
        const guardado = this.insOrden;
        this.insOrden = [];
        this._insColocarNuevas();
        const limpio = this.insOrden.map(it => it.t + it.n).join(',');
        this.insOrden = guardado;
        return actual !== limpio;
    },

    insRestablecer() {
        this.insOrden = [];
        this._insColocarNuevas();
        this._insResultado = null;
        this.insRender();
        this.toast('Se regresó al orden original', 'info');
    },

    insPosicion(n, mover) {
        if (!this.insBase) return;
        const v = Math.max(0, Math.min(this.insBase.total, parseInt(n)));
        if (isNaN(v)) return;
        this.insDespues = v;
        this._insColocarNuevas();
        this._insResultado = null;
        this.insRender();
        if (mover) this._insVerBloque();
    },

    _insVerBloque() {
        const el = document.querySelector('#ins-grid [data-bloque]');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    },

    // mueve una pagina un lugar con las flechas de su tarjeta
    insMoverUno(i, paso) {
        const j = i + paso;
        if (j < 0 || j >= this.insOrden.length) return;
        const o = this.insOrden;
        [o[i], o[j]] = [o[j], o[i]];
        this._insLeerPosicion();
        this._insResultado = null;
        this.insRender();
        this._insResaltar(o[j]);
    },

    _insResaltar(it) {
        const card = document.querySelector(`#ins-grid [data-item="${it.t}:${it.n}"]`);
        if (!card) return;
        card.classList.remove('recien');
        void card.offsetWidth;
        card.classList.add('recien');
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
        const bloque = this._insBloque();
        const sueltas = bloque && !bloque.juntas;

        const pos = document.getElementById('ins-pos');
        pos.max = total;
        if (document.activeElement !== pos) pos.value = d;
        document.getElementById('ins-pos-total').textContent = `de ${total}`;
        document.getElementById('ins-pos-menos').disabled = d <= 0 && !sueltas;
        document.getElementById('ins-pos-mas').disabled = d >= total && !sueltas;

        const rango = document.getElementById('ins-rango');
        rango.disabled = !this.insExtra;
        rango.placeholder = this.insExtra ? `Todas (1-${this.insExtra.total}) o ej. 1-2, 5` : 'Primero escoge el PDF';
        rango.classList.toggle('ins-error', nuevas === null);
        document.getElementById('ins-rango-info').textContent = !this.insExtra ? ''
            : nuevas === null ? `Usa números del 1 al ${this.insExtra.total}`
            : `${nuevas.length} de ${this.insExtra.total}`;

        document.getElementById('ins-restablecer').classList.toggle('hidden', !this._insHayMovimientos());

        this._insRenderGrid();
        this._insRenderResumen(nuevas);
        this._insObservar();
    },

    _insRenderGrid() {
        const grid = document.getElementById('ins-grid');
        const frag = document.createDocumentFragment();
        const orden = this.insOrden;
        const ultimo = orden.length - 1;
        const bloque = this._insBloque();
        const flecha = (i, paso, icono, txt) =>
            `<button type="button" class="ins-mover" data-mover="${paso}" aria-label="${txt}" title="${txt}"${(i + paso < 0 || i + paso > ultimo) ? ' disabled' : ''}><i class="fa-solid ${icono}"></i></button>`;

        orden.forEach((it, i) => {
            const el = document.createElement('div');
            const nueva = it.t === 'e';
            el.className = 'ins-card' + (nueva ? ' nueva' : '');
            el.dataset.item = `${it.t}:${it.n}`;
            el.dataset.i = i;
            if (bloque && i === bloque.desde) el.dataset.bloque = '1';

            const final = i + 1;
            const texto = nueva ? `Pág. ${it.n} del nuevo` : final === it.n ? `Pág. ${it.n}` : `Era la ${it.n}`;
            el.innerHTML = `${this._insThumbHtml((nueva ? 'extra:' : 'base:') + it.n, texto)}
                <span class="ins-num">${final}</span>
                ${nueva ? '<span class="ins-tag">Nueva</span>' : ''}
                <div class="ins-foot">
                    ${flecha(i, -1, 'fa-chevron-left', 'Mover un lugar antes')}
                    <span>${texto}</span>
                    ${flecha(i, 1, 'fa-chevron-right', 'Mover un lugar después')}
                </div>`;
            frag.appendChild(el);
        });

        // si todavia no hay paginas nuevas se ensena el hueco donde van a caer
        if (!bloque) {
            const hueco = document.createElement(this.insExtra ? 'div' : 'label');
            hueco.className = 'ins-card ins-hueco';
            hueco.dataset.bloque = '1';
            if (!this.insExtra) hueco.htmlFor = 'ins-extra-input';
            hueco.innerHTML = `<div class="ins-hueco-body">
                    <i class="fa-solid ${this.insExtra ? 'fa-triangle-exclamation' : 'fa-file-circle-plus'}"></i>
                    <span>${this.insExtra ? 'Revisa las páginas a insertar' : 'Aquí entran las páginas nuevas'}</span>
                </div>`;
            const d = this.insDespues;
            const i = d === 0 ? 0 : orden.findIndex(it => it.t === 'b' && it.n === d) + 1;
            frag.insertBefore(hueco, frag.children[i] || null);
        }

        grid.innerHTML = '';
        grid.appendChild(frag);
    },

    _insRenderResumen(nuevas) {
        const total = this.insBase.total;
        const bloque = this._insBloque();
        const listo = !!this.insExtra && !!bloque && nuevas !== null;

        let donde;
        if (bloque && !bloque.juntas) {
            donde = 'Las páginas nuevas quedaron en distintas partes';
        } else {
            // se lee del orden real por si movieron paginas del principal
            const antes = bloque ? this.insOrden[bloque.desde - 1] : null;
            const despues = bloque ? this.insOrden[bloque.hasta + 1] : null;
            const d = this.insDespues;
            if (bloque ? !antes : d === 0) donde = 'Al inicio, antes de la página 1';
            else if (bloque ? !despues : d === total) donde = `Al final, después de la página ${bloque ? antes.n : total}`;
            else if (bloque) donde = `Entre la página ${antes.n} y la ${despues.n}`;
            else donde = `Entre la página ${d} y la ${d + 1}`;
        }
        document.getElementById('ins-donde').textContent = donde;

        const resumen = document.getElementById('ins-resumen');
        if (!this.insExtra) {
            resumen.textContent = 'Escoge el PDF que vas a insertar';
        } else if (!listo) {
            resumen.textContent = 'Revisa las páginas a insertar';
        } else {
            const k = bloque.total;
            const a = bloque.desde + 1;
            let nuevasTxt;
            if (!bloque.juntas) nuevasTxt = `con ${this._insPl(k, 'nueva', 'nuevas')} en distintas partes`;
            else if (k === 1) nuevasTxt = `la ${a} es la nueva`;
            else nuevasTxt = `de la ${a} a la ${a + k - 1} son nuevas`;
            resumen.textContent = `Quedará de ${total + k} páginas, ${nuevasTxt}`;
        }

        document.getElementById('btn-insert').disabled = !listo;
        document.getElementById('btn-ins-seguir').classList.toggle('hidden', !this._insResultado);
    },

    // arrastrar con mouse o con el dedo, en el cel hay que dejarlo presionado
    // para que no se confunda con bajar la pantalla
    _insCardArrastrable(target) {
        if (target.closest('button, label')) return null;
        return target.closest('#ins-grid .ins-card[data-item]');
    },

    _insDragIniciar(card, x, y) {
        const r = card.getBoundingClientRect();
        const fantasma = card.cloneNode(true);
        fantasma.classList.add('ins-fantasma');
        fantasma.querySelectorAll('[data-key]').forEach(img => img.removeAttribute('data-key'));
        fantasma.style.width = r.width + 'px';
        fantasma.style.height = r.height + 'px';
        document.body.appendChild(fantasma);

        card.classList.add('ins-hueco-drag');
        document.body.classList.add('ins-arrastrando');

        const navBottom = document.querySelector('nav').getBoundingClientRect().bottom;
        this._insDrag = { card, fantasma, dx: x - r.left, dy: y - r.top, x, y, navBottom, pendiente: false, quieto: 0 };
        this._insDragPintar();

        const paso = () => {
            const d = this._insDrag;
            if (!d) return;
            // si el dedo esta cerca de arriba o de abajo la pantalla se mueve sola
            const arriba = d.navBottom + 50;
            const abajo = window.innerHeight - 70;
            let v = 0;
            if (d.y < arriba) v = -Math.min(22, (arriba - d.y) / 3 + 3);
            else if (d.y > abajo) v = Math.min(22, (d.y - abajo) / 3 + 3);
            if (v) {
                window.scrollBy(0, v);
                d.pendiente = true;
            }
            if (d.pendiente && performance.now() > d.quieto) this._insDragUbicar();
            d.raf = requestAnimationFrame(paso);
        };
        this._insDrag.raf = requestAnimationFrame(paso);
    },

    _insDragPintar() {
        const d = this._insDrag;
        d.fantasma.style.transform = `translate3d(${d.x - d.dx}px, ${d.y - d.dy}px, 0) rotate(2deg) scale(1.05)`;
    },

    _insDragMover(x, y) {
        const d = this._insDrag;
        d.x = x;
        d.y = y;
        d.pendiente = true;
        this._insDragPintar();
    },

    _insDragUbicar() {
        const d = this._insDrag;
        d.pendiente = false;
        const el = document.elementFromPoint(d.x, d.y);
        const destino = el && el.closest('#ins-grid .ins-card');
        if (!destino || destino === d.card) return;

        const r = destino.getBoundingClientRect();
        const antes = d.x < r.left + r.width / 2;
        if (antes && destino.previousElementSibling === d.card) return;
        if (!antes && destino.nextElementSibling === d.card) return;

        const grid = destino.parentNode;
        this._insFlip(grid, () => grid.insertBefore(d.card, antes ? destino : destino.nextElementSibling));
        // un ratito sin recalcular mientras las tarjetas se acomodan, si no tiemblan
        d.quieto = performance.now() + 160;
        this._insNumerarDom();
    },

    // mientras se arrastra los numeros se van corrigiendo para ver como queda
    _insNumerarDom() {
        document.querySelectorAll('#ins-grid .ins-card[data-item]').forEach((c, i) => {
            const [t, n] = c.dataset.item.split(':');
            c.querySelector('.ins-num').textContent = i + 1;
            if (t === 'b') c.querySelector('.ins-foot span').textContent = i + 1 === parseInt(n) ? `Pág. ${n}` : `Era la ${n}`;
        });
        this._insNumerarFantasma();
    },

    _insNumerarFantasma() {
        const d = this._insDrag;
        if (d) d.fantasma.querySelector('.ins-num').textContent = d.card.querySelector('.ins-num').textContent;
    },

    // las tarjetas se deslizan a su lugar nuevo en vez de brincar
    _insFlip(grid, cambiar) {
        const alto = window.innerHeight;
        const hijos = [...grid.children].filter(h => {
            const r = h.getBoundingClientRect();
            return r.bottom > -300 && r.top < alto + 300;
        });
        const antes = new Map(hijos.map(h => [h, h.getBoundingClientRect()]));
        cambiar();
        const movidos = [];
        hijos.forEach(h => {
            const a = antes.get(h);
            const b = h.getBoundingClientRect();
            const dx = a.left - b.left;
            const dy = a.top - b.top;
            if (!dx && !dy) return;
            h.style.transition = 'none';
            h.style.transform = `translate(${dx}px, ${dy}px)`;
            movidos.push(h);
        });
        if (!movidos.length) return;
        void grid.offsetHeight;
        movidos.forEach(h => {
            h.style.transition = 'transform .18s ease';
            h.style.transform = '';
        });
        setTimeout(() => movidos.forEach(h => { h.style.transition = ''; }), 200);
    },

    _insDragTerminar(guardar) {
        const d = this._insDrag;
        if (!d) return;
        this._insDrag = null;
        cancelAnimationFrame(d.raf);
        document.body.classList.remove('ins-arrastrando');

        const item = d.card.dataset.item;
        if (guardar) {
            const orden = [...document.querySelectorAll('#ins-grid .ins-card[data-item]')].map(c => {
                const [t, n] = c.dataset.item.split(':');
                return { t, n: parseInt(n) };
            });
            const cambio = orden.map(it => it.t + it.n).join() !== this.insOrden.map(it => it.t + it.n).join();
            this.insOrden = orden;
            if (cambio) {
                this._insLeerPosicion();
                this._insResultado = null;
            }
        }
        this.insRender();

        // el fantasma vuela a donde quedo la pagina y luego se quita
        const llegada = document.querySelector(`#ins-grid [data-item="${item}"]`);
        if (!llegada) { d.fantasma.remove(); return; }
        const r = llegada.getBoundingClientRect();
        llegada.classList.add('ins-llegando');
        d.fantasma.style.transition = 'transform .18s ease';
        d.fantasma.style.transform = `translate3d(${r.left}px, ${r.top}px, 0)`;
        setTimeout(() => {
            d.fantasma.remove();
            llegada.classList.remove('ins-llegando');
            this._insResaltar({ t: item[0], n: item.slice(2) });
        }, 190);
    },

    _insDragEventos() {
        const grid = document.getElementById('ins-grid');

        // que no salga el menu de guardar imagen al dejar presionado
        grid.addEventListener('contextmenu', e => { if (e.target.closest('.ins-card')) e.preventDefault(); });
        grid.addEventListener('dragstart', e => e.preventDefault());

        // mouse y lapiz
        grid.addEventListener('pointerdown', e => {
            if (e.pointerType === 'touch' || e.button !== 0) return;
            const card = this._insCardArrastrable(e.target);
            if (!card) return;
            e.preventDefault();
            const x0 = e.clientX;
            const y0 = e.clientY;
            const mover = ev => {
                if (!this._insDrag) {
                    if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
                    this._insDragIniciar(card, x0, y0);
                }
                this._insDragMover(ev.clientX, ev.clientY);
            };
            const fin = ev => {
                window.removeEventListener('pointermove', mover);
                window.removeEventListener('pointerup', fin);
                window.removeEventListener('pointercancel', fin);
                this._insDragTerminar(ev.type === 'pointerup');
            };
            window.addEventListener('pointermove', mover);
            window.addEventListener('pointerup', fin);
            window.addEventListener('pointercancel', fin);
        });

        // dedo, se deja presionado un momento y ya se puede arrastrar
        grid.addEventListener('touchstart', e => {
            if (e.touches.length !== 1 || this._insDrag) return;
            const card = this._insCardArrastrable(e.target);
            if (!card) return;
            const t = e.touches[0];
            const x0 = t.clientX;
            const y0 = t.clientY;
            let x = x0;
            let y = y0;
            card.classList.add('presionando');

            const timer = setTimeout(() => {
                card.classList.remove('presionando');
                if (navigator.vibrate) navigator.vibrate(15);
                this._insDragIniciar(card, x, y);
            }, 320);

            const quitar = () => {
                clearTimeout(timer);
                card.classList.remove('presionando');
                document.removeEventListener('touchmove', mover);
                document.removeEventListener('touchend', fin);
                document.removeEventListener('touchcancel', fin);
            };
            const mover = ev => {
                const p = ev.touches[0];
                x = p.clientX;
                y = p.clientY;
                if (this._insDrag) {
                    ev.preventDefault();
                    this._insDragMover(x, y);
                } else if (Math.hypot(x - x0, y - y0) > 10) {
                    // se movio antes de tiempo, estaba bajando la pantalla
                    quitar();
                }
            };
            const fin = ev => {
                quitar();
                if (!this._insDrag) return;
                if (ev.cancelable) ev.preventDefault();
                this._insDragTerminar(ev.type === 'touchend');
            };
            document.addEventListener('touchmove', mover, { passive: false });
            document.addEventListener('touchend', fin, { passive: false });
            document.addEventListener('touchcancel', fin);
        }, { passive: true });

        document.addEventListener('keydown', e => {
            if (e.key === 'Escape' && this._insDrag) this._insDragTerminar(false);
        });

        // flechas de cada tarjeta
        grid.addEventListener('click', e => {
            const btn = e.target.closest('[data-mover]');
            if (!btn) return;
            const card = btn.closest('.ins-card[data-item]');
            this.insMoverUno(parseInt(card.dataset.i), parseInt(btn.dataset.mover));
        });
    },

    async insGenerar() {
        const bloque = this._insBloque();
        if (!this.insBase || !this.insExtra || !bloque) return;

        const btn = document.getElementById('btn-insert');
        const html = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> <span>Insertando...</span>';

        try {
            const base = await PDFLib.PDFDocument.load(await this.insBase.file.arrayBuffer());
            const extra = await PDFLib.PDFDocument.load(await this.insExtra.file.arrayBuffer());

            const numsNuevas = this.insOrden.filter(it => it.t === 'e').map(it => it.n);
            const copias = await base.copyPages(extra, numsNuevas.map(n => n - 1));
            const nuevas = new Map(numsNuevas.map((n, i) => [n, copias[i]]));
            const propias = base.getPages();

            // se sacan todas y se vuelven a meter en el orden de la vista previa
            // las paginas son las mismas, solo cambia su lugar
            for (let i = base.getPageCount() - 1; i >= 0; i--) base.removePage(i);
            this.insOrden.forEach((it, i) => {
                base.insertPage(i, it.t === 'b' ? propias[it.n - 1] : nuevas.get(it.n));
            });

            const bytes = await base.save();
            const nombre = this.insBase.file.name.replace(/\.pdf$/i, '') + '_insertado.pdf';
            this.download(new Blob([bytes], { type: 'application/pdf' }), nombre);
            this._insResultado = { bytes, nombre };

            this.toast(`¡Listo! ${this._insPl(copias.length, 'página insertada', 'páginas insertadas')}, quedó de ${this.insOrden.length} ✓`);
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
        if (this._insDrag) this._insDragTerminar(false);
        if (this.insBase) this.insBase.doc.destroy();
        if (this.insExtra) this.insExtra.doc.destroy();
        this.insBase = null;
        this.insExtra = null;
        this.insDespues = null;
        this.insOrden = [];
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

        // el texto de ayuda cambia si es pantalla tactil
        const tactil = window.matchMedia('(pointer: coarse)').matches;
        document.getElementById('ins-hint-txt').textContent = tactil
            ? 'Deja presionada una página y arrástrala a donde quieras, o usa las flechitas'
            : 'Arrastra cualquier página para cambiarla de lugar, o usa las flechitas';

        // mientras escribe no se mueve la pantalla, al dar enter o salir del campo si
        const pos = document.getElementById('ins-pos');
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

        // si estaban repartidas el primer toque solo las junta otra vez
        const paso = n => {
            const b = this._insBloque();
            this.insPosicion(b && !b.juntas ? this.insDespues : this.insDespues + n, true);
        };
        document.getElementById('ins-pos-menos').addEventListener('click', () => paso(-1));
        document.getElementById('ins-pos-mas').addEventListener('click', () => paso(1));
        document.getElementById('ins-pos-inicio').addEventListener('click', () => this.insPosicion(0, true));
        document.getElementById('ins-pos-final').addEventListener('click', () => this.insPosicion(this.insBase.total, true));

        const rango = document.getElementById('ins-rango');
        rango.addEventListener('input', () => {
            clearTimeout(this._insTimer);
            this._insTimer = setTimeout(() => {
                this._insResultado = null;
                this._insColocarNuevas();
                this.insRender();
            }, 300);
        });

        this._insDragEventos();
        document.getElementById('ins-restablecer').addEventListener('click', () => this.insRestablecer());
        document.getElementById('ins-swap').addEventListener('click', () => this.insIntercambiar());
        document.getElementById('btn-insert').addEventListener('click', () => this.insGenerar());
        document.getElementById('btn-ins-seguir').addEventListener('click', () => this.insSeguir());
    },
});

app.inits.push(app.initInsert);
app.resetters.push(app.resetInsert);
