// lo que hace falta para leer una hoja escaneada
// si viene de lado, que tan grueso es el trazo y donde hay logos firmas o fotos
// no usa el dom para poder probarlo fuera del navegador
const Maqueta = {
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
        // a media altura entre la tinta y el papel, asi una letra azul se mide igual que una negra
        let min = 255, max = 0;
        for (let yy = Math.max(0, y); yy < y1; yy++) for (let xx = Math.max(0, x); xx < x1; xx++) { const v = g.lum[yy * g.width + xx]; if (v < min) min = v; if (v > max) max = v; }
        const corte = (min + Math.min(max, 245)) / 2;
        for (let yy = Math.max(0, y); yy < y1; yy++) {
            const fila = yy * g.width;
            let n = 0;
            for (let xx = Math.max(0, x); xx <= x1; xx++) {
                if (xx < x1 && g.lum[fila + xx] < corte) n++;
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
        // una palabra dudosa del mismo alto que sus vecinas de renglon sigue siendo texto
        const renglon = {};
        palabras.forEach(p => { const k = `${p.bloque}.${p.par}.${p.linea}`; (renglon[k] = renglon[k] || []).push(p); });
        const sigue = p => {
            const v = renglon[`${p.bloque}.${p.par}.${p.linea}`].filter(o => o !== p && o.conf >= 70);
            return v.length >= 2 && p.conf >= 15 && p.h < Math.max(...v.map(o => o.h)) * 1.35;
        };
        palabras.forEach(p => {
            if (p.conf < 50 && !sigue(p) || !this.pareceTexto(p) || this.macizo(g, p)) return;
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
            // pero una franja de color de lado a lado es parte del membrete
            if ((r.x <= C || r.y <= C || r.x + r.w >= g.width - C || r.y + r.h >= g.height - C) && !this.deColor(g, r)) return false;
            // rayitas cortas no valen la pena
            if (Math.min(r.w, r.h) < 12 && Math.max(r.w, r.h) < 120) return false;
            // si adentro hay mucho texto legible es un parrafo mal escaneado y no una imagen
            if (palabras.filter(p => p.conf >= 40 && this.pareceTexto(p) && this.dentro(p, r)).length >= 8) return false;
            // un marco que rodea casi toda la hoja no es imagen, es el borde del documento
            if (r.w * r.h > g.width * g.height * 0.45) return false;
            return true;
        });
    },

    // una letra nunca llena su caja, un circulo o un cuadro relleno si
    macizo(g, p) {
        let n = 0, con = 0;
        for (let y = Math.floor(p.y); y < p.y + p.h && y < g.height; y++) for (let x = Math.floor(p.x); x < p.x + p.w && x < g.width; x++) { n++; const k = y * g.width + x; if (g.lum[k] < 170 || g.color[k] > 70) con++; }
        return p.h > 20 && con > n * 0.66;
    },

    deColor(g, r) {
        let n = 0, con = 0;
        for (let y = Math.floor(r.y); y < r.y + r.h && y < g.height; y += 3)
            for (let x = Math.floor(r.x); x < r.x + r.w && x < g.width; x += 3) { n++; if (g.color[y * g.width + x] > 60) con++; }
        return con > n * 0.4;
    },

    dentro(p, r) {
        const cx = p.x + p.w / 2, cy = p.y + p.h / 2;
        return cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h;
    },

    // separa las palabras de verdad de lo que el ocr creyo leer en un logo o una firma
    separar(leidas, g, tablas) {
        let palabras = leidas.filter(p => !tablas.some(t => this.dentro(p, t)));
        const regiones = this.buscarImagenes(g, palabras, tablas);
        const clave = p => `${p.bloque}.${p.par}.${p.linea}`;
        const porLinea = {};
        palabras.forEach(p => { (porLinea[clave(p)] = porLinea[clave(p)] || []).push(p); });
        const enImagen = p => regiones.some(r => this.dentro(p, r));
        palabras = palabras.filter(p => {
            if (!/[\p{L}\p{N}]/u.test(p.texto) && p.conf < 40) return false;
            if (this.macizo(g, p) && enImagen(p)) return false;
            if (!enImagen(p)) return p.conf >= 20 || this.pareceTexto(p);
            // no se quita si el renglon sigue afuera, como texto con un sello encima
            const linea = porLinea[clave(p)];
            const adentro = linea.filter(enImagen).length;
            return p.conf >= 75 && adentro < linea.length / 2;
        });
        return { palabras, regiones };
    },
};

if (typeof module !== 'undefined') module.exports = Maqueta;
