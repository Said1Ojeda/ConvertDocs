// arma la maqueta de una pagina escaneada con las cajas que da tesseract
// saca parrafos con alineacion tamano y negritas y busca logos firmas e imagenes
// no usa el dom para poder probarlo fuera del navegador
const Maqueta = {
    TAMANOS: [7, 8, 9, 10, 10.5, 11, 12, 13, 14, 15, 16, 18, 20, 22, 24, 26, 28, 32, 36],
    CELDA: 6,

    // el tsv de tesseract trae una fila por palabra con su caja y su confianza
    leerTsv(tsv) {
        const palabras = [];
        (tsv || '').split('\n').forEach(fila => {
            const c = fila.split('\t');
            if (c.length < 12 || c[0] !== '5') return;
            const texto = c.slice(11).join(' ').trim();
            if (!texto) return;
            palabras.push({
                bloque: +c[2], par: +c[3], linea: +c[4],
                x: +c[6], y: +c[7], w: +c[8], h: +c[9],
                conf: +c[10], texto,
            });
        });
        return palabras;
    },

    // gris de cada pixel, mas facil de recorrer que el rgba
    grises(img) {
        const { data, width, height } = img;
        const lum = new Uint8Array(width * height);
        const color = new Uint8Array(width * height);
        for (let i = 0, p = 0; p < lum.length; i += 4, p++) {
            const r = data[i], g = data[i + 1], b = data[i + 2];
            lum[p] = (r * 299 + g * 587 + b * 114) / 1000;
            color[p] = Math.max(r, g, b) - Math.min(r, g, b);
        }
        return { lum, color, width, height };
    },

    // palabras sueltas con su caja a renglones y parrafos, para los pdf que ya traen texto
    agruparPalabras(palabras) {
        const lineas = [];
        [...palabras].sort((a, b) => a.base - b.base || a.x - b.x).forEach(p => {
            const l = lineas.find(l => Math.abs(l.base - p.base) < p.h * 0.4 && p.x - l.x1 < p.h * 2.5 && l.x0 - (p.x + p.w) < p.h * 2.5);
            if (l) { l.ps.push(p); l.x0 = Math.min(l.x0, p.x); l.x1 = Math.max(l.x1, p.x + p.w); }
            else lineas.push({ base: p.base, x0: p.x, x1: p.x + p.w, ps: [p], h: p.h });
        });
        let par = 0;
        const abiertos = [];
        lineas.forEach((l, i) => {
            const u = abiertos.find(a => l.base - a.base > 0 && l.base - a.base < l.h * 2.1 && Math.abs(l.h - a.h) < l.h * 0.2 && Math.min(l.x1, a.x1) - Math.max(l.x0, a.x0) > 0);
            const n = u ? u.par : ++par;
            if (u) Object.assign(u, { base: l.base, x0: l.x0, x1: l.x1, h: l.h }); else abiertos.push({ par: n, base: l.base, x0: l.x0, x1: l.x1, h: l.h });
            l.ps.forEach(p => { p.bloque = n; p.par = 1; p.linea = i; });
        });
        return lineas.sort((a, b) => a.ps[0].bloque - b.ps[0].bloque || a.base - b.base).flatMap(l => l.ps.sort((a, b) => a.x - b.x));
    },

    // en una hoja derecha los renglones hacen subir y bajar la tinta de fila en fila
    // si brinca mas de columna en columna la hoja viene de lado
    acostada(g) {
        const filas = new Float64Array(g.height), cols = new Float64Array(g.width);
        for (let y = 0; y < g.height; y++)
            for (let x = 0; x < g.width; x++)
                if (g.lum[y * g.width + x] < 140) { filas[y]++; cols[x]++; }
        const brinco = (v, largo) => {
            let s = 0;
            for (let i = 1; i < v.length; i++) s += ((v[i] - v[i - 1]) / largo) ** 2;
            return s / v.length;
        };
        return brinco(cols, g.height) > brinco(filas, g.width) * 1.5;
    },

    mediana(nums) {
        if (!nums.length) return 0;
        const s = [...nums].sort((a, b) => a - b);
        return s[Math.floor(s.length / 2)];
    },

    // grosor del trazo con el largo de los tramos negros de cada fila
    // las negritas tienen el trazo mas grueso sin importar el tamano
    trazo(g, x, y, w, h) {
        const tramos = [];
        const x1 = Math.min(g.width, x + w), y1 = Math.min(g.height, y + h);
        for (let yy = Math.max(0, y); yy < y1; yy++) {
            const fila = yy * g.width;
            let n = 0;
            for (let xx = Math.max(0, x); xx <= x1; xx++) {
                if (xx < x1 && g.lum[fila + xx] < 140) n++;
                else if (n) { tramos.push(n); n = 0; }
            }
        }
        // el promedio sin las rayas largas no brinca de 2 a 3 pixeles como la mediana
        const tope = this.mediana(tramos) * 2.2;
        const cortos = tramos.filter(t => t <= tope);
        return cortos.length ? cortos.reduce((a, b) => a + b, 0) / cortos.length : 0;
    },

    pareceTexto(p) {
        const letras = (p.texto.match(/[A-Za-z0-9ÁÉÍÓÚÜÑáéíóúüñ]/g) || []).length;
        return letras >= Math.max(1, p.texto.length * 0.6);
    },

    // lo que tiene tinta y no es texto seguro se junta en manchas
    // las manchas grandes son logos firmas sellos o fotos
    buscarImagenes(g, palabras, tablas = []) {
        const C = this.CELDA;
        const gw = Math.ceil(g.width / C), gh = Math.ceil(g.height / C);
        const esTexto = new Uint8Array(gw * gh);
        palabras.forEach(p => {
            if (p.conf < 50 || !this.pareceTexto(p)) return;
            for (let cy = Math.floor((p.y - 2) / C); cy <= Math.floor((p.y + p.h + 2) / C); cy++)
                for (let cx = Math.floor((p.x - 2) / C); cx <= Math.floor((p.x + p.w + 2) / C); cx++)
                    if (cx >= 0 && cy >= 0 && cx < gw && cy < gh) esTexto[cy * gw + cx] = 1;
        });

        const tinta = new Uint8Array(gw * gh);
        for (let cy = 0; cy < gh; cy++) {
            for (let cx = 0; cx < gw; cx++) {
                if (esTexto[cy * gw + cx]) continue;
                let n = 0;
                for (let y = cy * C; y < Math.min(g.height, cy * C + C); y++)
                    for (let x = cx * C; x < Math.min(g.width, cx * C + C); x++) {
                        const p = y * g.width + x;
                        if (g.lum[p] < 170 || (g.color[p] > 70 && g.lum[p] < 235)) n++;
                    }
                if (n >= 3) tinta[cy * gw + cx] = 1;
            }
        }

        // lo que cae en una tabla ya se lee celda por celda
        tablas.forEach(t => {
            for (let cy = Math.max(0, Math.floor((t.y - 8) / C)); cy <= Math.min(gh - 1, Math.floor((t.y + t.h + 8) / C)); cy++)
                for (let cx = Math.max(0, Math.floor((t.x - 8) / C)); cx <= Math.min(gw - 1, Math.floor((t.x + t.w + 8) / C)); cx++)
                    tinta[cy * gw + cx] = 0;
        });

        // se engorda un poco para que las partes de un mismo logo queden juntas
        const R = 2;
        const gorda = new Uint8Array(gw * gh);
        for (let cy = 0; cy < gh; cy++)
            for (let cx = 0; cx < gw; cx++) {
                if (!tinta[cy * gw + cx]) continue;
                for (let dy = -R; dy <= R; dy++)
                    for (let dx = -R; dx <= R; dx++) {
                        const x = cx + dx, y = cy + dy;
                        if (x >= 0 && y >= 0 && x < gw && y < gh && !esTexto[y * gw + x]) gorda[y * gw + x] = 1;
                    }
            }

        const visto = new Uint8Array(gw * gh);
        const regiones = [];
        for (let i = 0; i < gw * gh; i++) {
            if (!gorda[i] || visto[i]) continue;
            let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1, celdas = 0;
            const pila = [i];
            visto[i] = 1;
            while (pila.length) {
                const k = pila.pop();
                const cx = k % gw, cy = (k - cx) / gw;
                if (tinta[k]) {
                    celdas++;
                    x0 = Math.min(x0, cx); y0 = Math.min(y0, cy);
                    x1 = Math.max(x1, cx); y1 = Math.max(y1, cy);
                }
                for (let dy = -1; dy <= 1; dy++)
                    for (let dx = -1; dx <= 1; dx++) {
                        const x = cx + dx, y = cy + dy;
                        if (x < 0 || y < 0 || x >= gw || y >= gh) continue;
                        const j = y * gw + x;
                        if (gorda[j] && !visto[j]) { visto[j] = 1; pila.push(j); }
                    }
            }
            if (!celdas) continue;
            const r = { x: x0 * C, y: y0 * C, w: (x1 - x0 + 1) * C, h: (y1 - y0 + 1) * C };
            r.densidad = celdas / ((x1 - x0 + 1) * (y1 - y0 + 1));
            regiones.push(r);
        }

        return regiones.filter(r => {
            // basura del escaner o motas
            if (r.w < 36 && r.h < 36) return false;
            // los bordes negros que deja el escaner pegados a la orilla
            if (r.x <= C || r.y <= C || r.x + r.w >= g.width - C || r.y + r.h >= g.height - C) return false;
            // rayitas cortas no valen la pena
            if (Math.min(r.w, r.h) < 12 && Math.max(r.w, r.h) < 120) return false;
            // si adentro hay mucho texto legible es un parrafo mal escaneado y no una imagen
            if (palabras.filter(p => p.conf >= 40 && this.pareceTexto(p) && this.dentro(p, r)).length >= 8) return false;
            // un marco que rodea casi toda la hoja no es imagen, es el borde del documento
            if (r.w * r.h > g.width * g.height * 0.45) return false;
            return true;
        });
    },

    dentro(p, r) {
        const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
        return cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h;
    },

    // tamano en puntos segun que letras trae la palabra
    // una palabra sin palos ni colas mide menos que una con mayusculas y la g
    tamanoPalabra(p, escala) {
        // en un pdf digital el tamano ya viene exacto
        if (p.tam) return p.tam;
        const t = p.texto;
        let arriba = 0.52;
        if (/[ÁÉÍÓÚÑÜ]/.test(t)) arriba = 0.9;
        else if (/[A-Z0-9bdfhklt¿¡!?áéíóú]/.test(t)) arriba = 0.73;
        else if (/[ij]/.test(t)) arriba = 0.7;
        // la coma baja menos que la g
        const abajo = /[gjpqyQ]/.test(t) ? 0.21 : /[,;]/.test(t) ? 0.13 : 0;
        // tesseract deja la caja un poquito holgada
        return p.h / escala / (arriba + abajo) * 0.95;
    },

    redondear(pt) {
        return this.TAMANOS.reduce((a, b) => Math.abs(b - pt) < Math.abs(a - pt) ? b : a);
    },

    analizarPagina({ tsv, img, escala, tablas = [], leidas = null }) {
        const g = this.grises(img);
        let palabras = leidas || this.leerTsv(tsv);
        palabras.forEach(p => { p.tinta = p.negrita !== undefined ? (p.negrita ? 0.3 : 0.2) : this.trazo(g, p.x, p.y, p.w, p.h) / Math.max(1, this.tamanoPalabra(p, escala) * escala); });

        palabras = palabras.filter(p => !tablas.some(t => this.dentro(p, t)));
        const regiones = this.buscarImagenes(g, palabras, tablas);

        // se quita lo que tesseract leyo adentro de un logo o una firma
        // pero no si el renglon sigue afuera, como texto con un sello encima
        const clave = p => `${p.bloque}.${p.par}.${p.linea}`;
        const porLinea = {};
        palabras.forEach(p => { (porLinea[clave(p)] = porLinea[clave(p)] || []).push(p); });
        const enImagen = p => regiones.some(r => this.dentro(p, r));
        palabras = palabras.filter(p => {
            if (!enImagen(p)) return p.conf >= 20 || this.pareceTexto(p);
            const linea = porLinea[clave(p)];
            const adentro = linea.filter(enImagen).length;
            return p.conf >= 75 && adentro < linea.length / 2;
        });

        const medTinta = this.mediana(palabras.filter(p => p.texto.length >= 3).map(p => p.tinta)) || 0.2;

        // renglones en el orden de tesseract
        const lineas = [];
        palabras.forEach(p => {
            const ult = lineas[lineas.length - 1];
            if (ult && ult.clave === clave(p)) ult.palabras.push(p);
            else lineas.push({ clave: clave(p), par: `${p.bloque}.${p.par}`, palabras: [p] });
        });
        lineas.forEach(l => {
            l.palabras.sort((a, b) => a.x - b.x);
            l.x0 = Math.min(...l.palabras.map(p => p.x));
            l.x1 = Math.max(...l.palabras.map(p => p.x + p.w));
            l.y0 = Math.min(...l.palabras.map(p => p.y));
            l.y1 = Math.max(...l.palabras.map(p => p.y + p.h));
        });
        if (!lineas.length) return { parrafos: [], regiones, medTinta, vacio: true };

        // las tablas tambien dicen hasta donde llega el texto
        const izq = Math.min(...lineas.map(l => l.x0), ...tablas.map(t => t.x));
        const der = Math.max(...lineas.map(l => l.x1), ...tablas.map(t => t.x + t.w));
        const ancho = Math.max(1, der - izq);
        const altoLinea = this.mediana(lineas.map(l => l.y1 - l.y0)) || 20;

        // parrafos de tesseract, partidos si hay mucho espacio entre renglones
        const grupos = [];
        lineas.forEach(l => {
            const ult = grupos[grupos.length - 1];
            const prev = ult && ult.lineas[ult.lineas.length - 1];
            if (ult && ult.par === l.par && l.y0 - prev.y1 < altoLinea * 1.2) ult.lineas.push(l);
            else grupos.push({ par: l.par, lineas: [l] });
        });

        const parrafos = grupos.map(gr => this.armarParrafo(gr.lineas, { izq, der, ancho, escala, medTinta }));
        // tesseract a veces entrega un bloque de arriba al final, se acomoda por altura
        // si dos comparten altura se respeta el orden que traian
        // con dos columnas no se toca porque tesseract ya las trae en orden
        const largos = parrafos.filter(p => p.renglones >= 3);
        const columnas = largos.some(a => largos.some(b => a.x1 < b.x0 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 0));
        if (!columnas) parrafos.sort((a, b) => Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 0 ? 0 : a.y0 - b.y0);
        return { parrafos, regiones, izq, der, medTinta };
    },

    // contenido de una celda con lo que leyo tesseract adentro de ella
    celda({ tsv, deCelda = null, c, g, escala, medTinta, fondo, oscura, aumento = 1 }) {
        const leidas = deCelda || this.leerTsv(tsv);
        leidas.forEach(p => { p.x = Math.round(p.x / aumento); p.y = Math.round(p.y / aumento); p.w = Math.round(p.w / aumento); p.h = Math.round(p.h / aumento); });
        const palabras = leidas.filter(p => p.conf >= 20 && /[A-Za-z0-9ÁÉÍÓÚÑáéíóúñ¿¡%$.,-]/.test(p.texto));
        // en fondo oscuro la letra es clara y el trazo se mide al reves
        palabras.forEach(p => { p.tinta = p.negrita !== undefined ? (p.negrita ? 0.3 : 0.2) : oscura ? medTinta * 1.3 : this.trazo(g, p.x, p.y, p.w, p.h) / Math.max(1, this.tamanoPalabra(p, escala) * escala); });
        const lineas = [];
        palabras.forEach(p => {
            const k = `${p.bloque}.${p.par}.${p.linea}`;
            const u = lineas[lineas.length - 1];
            if (u && u.clave === k) u.palabras.push(p); else lineas.push({ clave: k, palabras: [p] });
        });
        if (!lineas.length) return { fondo, oscura, parrafos: [] };
        lineas.forEach(l => {
            l.x0 = Math.min(...l.palabras.map(p => p.x)); l.x1 = Math.max(...l.palabras.map(p => p.x + p.w));
            l.y0 = Math.min(...l.palabras.map(p => p.y)); l.y1 = Math.max(...l.palabras.map(p => p.y + p.h));
        });
        const tams = palabras.filter(p => p.texto.length >= 2).map(p => this.tamanoPalabra(p, escala));
        const tam = this.redondear(this.mediana(tams.length ? tams : palabras.map(p => this.tamanoPalabra(p, escala))));
        // la alineacion sale de los huecos a cada lado
        const izq = Math.min(...lineas.map(l => l.x0)) - c.x, der = c.x + c.w - Math.max(...lineas.map(l => l.x1));
        let alin = 'left';
        if (Math.abs(izq - der) < Math.max(8, c.w * 0.06) && izq > 5 * escala + 6) alin = 'center';
        else if (izq > der * 2.5 && der < 12 * escala) alin = 'right';
        const negrita = this.mediana(palabras.map(p => p.tinta)) > medTinta * 1.15;
        return {
            fondo, oscura, conf: Math.min(...palabras.map(p => p.conf)), confMedia: this.mediana(palabras.map(p => p.conf)),
            parrafos: [{ tipo: 'p', alin, tam, interlineado: 240, runs: [{ texto: lineas.map(l => l.palabras.map(p => p.texto).join(' ')).join(' '), negrita }] }],
        };
    },

    armarParrafo(lineas, { izq, der, ancho, escala, medTinta }) {
        const palabras = lineas.flatMap(l => l.palabras);
        const tamanos = palabras.filter(p => p.texto.length >= 2).map(p => this.tamanoPalabra(p, escala));
        const tam = this.redondear(this.mediana(tamanos.length ? tamanos : palabras.map(p => this.tamanoPalabra(p, escala))));

        const x0 = Math.min(...lineas.map(l => l.x0));
        const tol = ancho * 0.02;
        const centro = (izq + der) / 2;
        const centrada = l => Math.abs((l.x0 + l.x1) / 2 - centro) < ancho * 0.03 && l.x0 - izq > ancho * 0.04;
        const aLaDerecha = l => Math.abs(l.x1 - der) < tol && l.x0 - izq > ancho * 0.15;
        const llena = l => l.x1 >= der - tol;

        let alin = 'left';
        if (lineas.every(centrada)) alin = 'center';
        else if (lineas.every(aLaDerecha)) alin = 'right';
        else if (lineas.length > 1 && lineas.slice(0, -1).every(llena)) alin = 'both';

        // la negrita se decide por renglon porque palabra por palabra brinca mucho
        // una palabra suelta solo si el trazo es claramente mas grueso
        lineas.forEach(l => {
            const largas = l.palabras.filter(p => p.texto.length >= 2);
            l.negrita = this.mediana((largas.length ? largas : l.palabras).map(p => p.tinta)) > medTinta * 1.15;
        });

        // los renglones que no llegan a la orilla se cortan con un salto
        const runs = [];
        lineas.forEach((l, i) => {
            // centrado y a la derecha cada renglon va por su cuenta
            const sigue = i < lineas.length - 1 && alin !== 'center' && alin !== 'right' &&
                (alin === 'both' || l.x1 >= x0 + (der - x0) * 0.85);
            l.palabras.forEach((p, j) => {
                const negrita = l.negrita || (p.texto.length >= 3 && p.tinta > medTinta * 1.4);
                let texto = p.texto;
                const ultimaDelRenglon = j === l.palabras.length - 1;
                if (ultimaDelRenglon && sigue && texto.endsWith('-') && /^[a-záéíóúñ]/.test(lineas[i + 1].palabras[0].texto))
                    texto = texto.slice(0, -1);
                else if (!ultimaDelRenglon || sigue) texto += ' ';
                runs.push({ texto, negrita, salto: false });
            });
            if (i < lineas.length - 1 && !sigue) runs.push({ texto: '', negrita: false, salto: true });
        });

        const juntos = [];
        runs.forEach(r => {
            const ult = juntos[juntos.length - 1];
            if (ult && !r.salto && !ult.salto && ult.negrita === r.negrita) ult.texto += r.texto;
            else juntos.push({ ...r });
        });
        if (juntos.length && !juntos[juntos.length - 1].salto)
            juntos[juntos.length - 1].texto = juntos[juntos.length - 1].texto.replace(/\s+$/, '');

        let interlineado = 240;
        if (lineas.length > 1) {
            const paso = this.mediana(lineas.slice(1).map((l, i) => l.y0 - lineas[i].y0)) / escala;
            interlineado = Math.round(Math.min(480, Math.max(220, paso / (tam * 1.15) * 240)));
        }

        const primera = lineas[0].x0;
        const resto = lineas.length > 1 ? Math.min(...lineas.slice(1).map(l => l.x0)) : primera;
        // diferencias de unos pixeles son del escaneo y no sangrias de verdad
        const poco = v => Math.abs(v) < 4 ? 0 : v;
        return {
            tipo: 'p', alin, tam, interlineado, runs: juntos, renglones: lineas.length,
            sangria: alin === 'left' || alin === 'both' ? poco(Math.max(0, (resto - izq) / escala)) : 0,
            primera: alin === 'left' || alin === 'both' ? poco((primera - resto) / escala) : 0,
            x0, x1: Math.max(...lineas.map(l => l.x1)),
            y0: Math.min(...lineas.map(l => l.y0)), y1: Math.max(...lineas.map(l => l.y1)),
        };
    },

    // en una tabla casi todo lleva el mismo tamano, solo cambia si la diferencia es clara
    emparejar(tabla) {
        const ps = tabla.celdas.flatMap(c => c.parrafos);
        const tam = this.mediana(ps.map(p => p.tam));
        ps.forEach(p => { if (p.tam < tam * 1.35 || p.runs[0].texto.length < 4) p.tam = tam; });
    },

    // junta parrafos e imagenes en el orden de la hoja y saca margenes y espacios
    // todo sale en puntos para el docx
    ordenar({ parrafos, regiones, tablas = [] }, { escala, anchoPt, altoPt }) {
        const pt = v => v / escala;
        const cajas = [...parrafos, ...tablas.map(t => ({ x0: t.x, x1: t.x + t.w }))];
        const izqT = cajas.length ? Math.min(...cajas.map(p => p.x0)) : 72 * escala;
        const derT = cajas.length ? Math.max(...cajas.map(p => p.x1)) : (anchoPt - 72) * escala;
        const anchoT = Math.max(1, derT - izqT);

        const imagenes = regiones.map((r, i) => {
            // si comparte altura con algun renglon va flotando a un lado, si no va en su propio renglon
            const vecino = parrafos.findIndex(p =>
                Math.min(p.y1, r.y + r.h) - Math.max(p.y0, r.y) > (p.y1 - p.y0) * 0.3 &&
                (p.x1 < r.x || p.x0 > r.x + r.w));
            return { i, r, flotante: vecino >= 0, ancla: vecino };
        });
        // firma y sello en la misma altura van flotando para que no quede uno abajo del otro
        imagenes.forEach(a => {
            if (a.flotante || !parrafos.length) return;
            const junto = imagenes.some(b => b !== a && Math.min(a.r.y + a.r.h, b.r.y + b.r.h) - Math.max(a.r.y, b.r.y) > Math.min(a.r.h, b.r.h) * 0.3);
            if (!junto) return;
            let k = 0;
            parrafos.forEach((p, i) => { if (p.y0 < a.r.y) k = i; });
            a.alLado = true;
            a.ancla = k;
        });
        imagenes.forEach(a => { if (a.alLado) a.flotante = true; });

        const elementos = parrafos.map(p => ({ ...p, flotantes: [] }));
        imagenes.filter(im => im.flotante).forEach(im => {
            elementos[im.ancla].flotantes.push({ imagen: im.i, xPt: pt(im.r.x), yPt: pt(im.r.y), anchoPt: pt(im.r.w), altoPt: pt(im.r.h) });
        });

        tablas.forEach(t => {
            const el = { ...t, tipo: 'tabla', alin: 'tabla', x0: t.x, x1: t.x + t.w, y0: t.y, y1: t.y + t.h, sangria: 0,
                cols: t.xs.slice(1).map((x, i) => pt(x - t.xs[i])), altos: t.ys.slice(1).map((y, i) => pt(y - t.ys[i])), izqPt: pt(t.x) };
            let k = elementos.findIndex(e => e.y0 >= t.y);
            if (k < 0) k = elementos.length;
            elementos.splice(k, 0, el);
        });

        imagenes.filter(im => !im.flotante).sort((a, b) => b.r.y - a.r.y).forEach(im => {
            const r = im.r;
            const c = r.x + r.w / 2;
            let alin = 'left';
            if (Math.abs(c - (izqT + derT) / 2) < anchoT * 0.08) alin = 'center';
            else if (Math.abs(r.x + r.w - derT) < anchoT * 0.05) alin = 'right';
            const el = {
                tipo: 'img', imagen: im.i, alin, anchoPt: pt(r.w), altoPt: pt(r.h),
                sangria: alin === 'left' ? Math.max(0, pt(r.x - izqT)) : 0,
                x0: r.x, x1: r.x + r.w, y0: r.y, y1: r.y + r.h,
            };
            let k = elementos.findIndex(e => e.y0 >= r.y);
            if (k < 0) k = elementos.length;
            elementos.splice(k, 0, el);
        });

        // espacio antes de cada cosa segun el hueco que habia en la hoja
        let fondo = null;
        elementos.forEach(e => {
            const hueco = fondo === null ? 0 : pt(e.y0 - fondo);
            const tam = e.tipo === 'p' ? e.tam : 0;
            e.antes = Math.max(0, Math.round(hueco - tam * 0.3));
            if (fondo === null || e.y1 > fondo) fondo = e.y1;
        });

        const limite = (v, a, b) => Math.min(b, Math.max(a, v));
        // las flotantes van pegadas a la hoja asi que no cuentan para el margen
        const todosX0 = elementos.map(e => e.x0);
        const todosX1 = elementos.map(e => e.x1);
        const margen = {
            izq: limite(pt(Math.min(izqT, ...todosX0)), 18, 144),
            der: limite(anchoPt - pt(Math.max(derT, ...todosX1)), 18, 144),
            arriba: limite(elementos.length ? pt(elementos[0].y0) - 2 : 72, 18, 144),
            abajo: 28,
        };
        // la sangria se mide desde el margen y no desde el texto
        const corrimiento = pt(izqT) - margen.izq;
        elementos.forEach(e => {
            if (e.alin !== 'left' && e.alin !== 'both') return;
            const s = Math.max(0, (e.sangria || 0) + corrimiento);
            e.sangria = s < 4 ? 0 : s;
        });
        return { ancho: anchoPt, alto: altoPt, margen, bloques: elementos };
    },
};

if (typeof module !== 'undefined') module.exports = Maqueta;
