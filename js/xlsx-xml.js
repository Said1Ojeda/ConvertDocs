// escribe el .xlsx a partir de lo que arma rejilla.js
const XlsxXml = {
    CABEZA: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    NS: 'http://schemas.openxmlformats.org/spreadsheetml/2006/main',
    REL: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',

    letra(c) { let s = ''; for (let n = c + 1; n; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; },
    ref(f, c) { return this.letra(c) + (f + 1); },
    argb: c => 'FF' + WordXml.hex(c),

    async crear(hojas) {
        this.fuentes = ['<font><sz val="11"/><name val="Calibri"/><family val="2"/></font>'];
        this.rellenos = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
        this.bordes = ['<border><left/><right/><top/><bottom/><diagonal/></border>'];
        this.formatos = []; this.xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
        this.textos = []; this.donde = new Map(); this.usos = 0;
        const archivos = {}, medios = [];
        const xmlHojas = hojas.map((h, i) => this.hoja(h, i, archivos, medios));
        const nombres = this.nombres(hojas);
        const u = '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">';
        const base = {
            '[Content_Types].xml': `${this.CABEZA}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/>` +
                '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>' +
                hojas.map((h, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>${h.imagenes.length ? `<Override PartName="/xl/drawings/drawing${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>` : ''}`).join('') + '</Types>',
            '_rels/.rels': `${this.CABEZA}${u}<Relationship Id="rId1" Type="${this.REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
            'xl/workbook.xml': `${this.CABEZA}<workbook xmlns="${this.NS}" xmlns:r="${this.REL}"><bookViews><workbookView xWindow="0" yWindow="0" windowWidth="24000" windowHeight="12000"/></bookViews><sheets>${nombres.map((n, i) => `<sheet name="${this.atributo(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
            'xl/_rels/workbook.xml.rels': `${this.CABEZA}${u}${hojas.map((h, i) => `<Relationship Id="rId${i + 1}" Type="${this.REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rIdE" Type="${this.REL}/styles" Target="styles.xml"/><Relationship Id="rIdT" Type="${this.REL}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`,
            'xl/styles.xml': this.estilos(),
            'xl/sharedStrings.xml': `${this.CABEZA}<sst xmlns="${this.NS}" count="${this.usos}" uniqueCount="${this.textos.length}">${this.textos.join('')}</sst>`,
        };
        xmlHojas.forEach((x, i) => { base[`xl/worksheets/sheet${i + 1}.xml`] = x; });
        Object.assign(base, archivos);
        medios.forEach(m => { base[`xl/media/${m.nombre}`] = m.bytes; });
        return Zip.crear(base, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    },

    atributo: t => Docx.escapar(t).replace(/"/g, '&quot;'),

    // excel no deja repetir nombres ni pasar de 31 letras
    nombres(hojas) {
        const vistos = new Set();
        return hojas.map(h => {
            let n = h.nombre.replace(/[\\/?*[\]:]/g, ' ').slice(0, 28), k = 2;
            while (vistos.has(n)) n = `${h.nombre.slice(0, 26)} ${k++}`;
            vistos.add(n);
            return n;
        });
    },

    indice(lista, xml) {
        const clave = `${lista === this.fuentes ? 'f' : lista === this.rellenos ? 'r' : lista === this.bordes ? 'b' : lista === this.xfs ? 'x' : 't'}${xml}`;
        if (this.donde.has(clave)) return this.donde.get(clave);
        let i = lista.indexOf(xml);
        if (i < 0) { lista.push(xml); i = lista.length - 1; }
        this.donde.set(clave, i);
        return i;
    },

    propiedades(r, fuente) {
        return `${r.negrita ? '<b/>' : ''}${r.cursiva ? '<i/>' : ''}${r.tacha ? '<strike/>' : ''}${r.sub ? '<u/>' : ''}${r.alza ? `<vertAlign val="${r.alza > 0 ? 'superscript' : 'subscript'}"/>` : ''}` +
            `<sz val="${r.tam || 11}"/>${r.color && Math.max(...r.color) > 8 ? `<color rgb="${this.argb(r.color)}"/>` : ''}<${fuente} val="${this.atributo(r.fuente || 'Calibri')}"/><family val="2"/>`;
    },

    borde(b) {
        if (!b || !(b.arriba || b.abajo || b.izq || b.der)) return 0;
        const lado = (n, q) => (q ? `<${n} style="${q.guiones ? 'dashed' : q.grueso > 2.2 ? 'thick' : q.grueso > 1.2 ? 'medium' : 'thin'}"><color rgb="${this.argb(q.color)}"/></${n}>` : `<${n}/>`);
        return this.indice(this.bordes, `<border>${lado('left', b.izq)}${lado('right', b.der)}${lado('top', b.arriba)}${lado('bottom', b.abajo)}<diagonal/></border>`);
    },

    formato(fmt) {
        const fijos = { 0: 1, '0.00': 2, '#,##0': 3, '#,##0.00': 4, '0%': 9, '0.00%': 10 };
        if (fijos[fmt]) return fijos[fmt];
        let i = this.formatos.indexOf(fmt);
        if (i < 0) { this.formatos.push(fmt); i = this.formatos.length - 1; }
        return 164 + i;
    },

    xf(c, borde) {
        const r = c.runs.find(q => q.fuente && q.texto && q.texto.trim()) || c.runs.find(q => q.fuente);
        const fuente = r ? this.indice(this.fuentes, `<font>${this.propiedades(r, 'name')}</font>`) : 0;
        const relleno = c.fondo ? this.indice(this.rellenos, `<fill><patternFill patternType="solid"><fgColor rgb="${this.argb(c.fondo)}"/><bgColor indexed="64"/></patternFill></fill>`) : 0;
        const num = c.valor ? this.formato(c.valor.fmt) : 0;
        const giro = c.gira === 'btLr' ? 90 : c.gira ? 180 : 0;
        const h = c.alin === 'left' && c.valor === null ? 'left' : c.alin || 'left';
        const al = `<alignment horizontal="${h}" vertical="${c.vertical || 'center'}"${c.ajusta && !c.valor ? ' wrapText="1"' : ''}${c.sangria && h === 'left' ? ` indent="${Math.min(15, c.sangria)}"` : ''}${giro ? ` textRotation="${giro}"` : ''}/>`;
        return this.indice(this.xfs, `<xf numFmtId="${num}" fontId="${fuente}" fillId="${relleno}" borderId="${this.borde(borde)}" xfId="0"${num ? ' applyNumberFormat="1"' : ''} applyFont="1"${relleno ? ' applyFill="1"' : ''} applyBorder="1" applyAlignment="1">${al}</xf>`);
    },

    texto(runs) {
        const van = [];
        runs.forEach(r => {
            const u = van[van.length - 1];
            if (u && (!r.fuente || Acomodo.mismo(u, r))) u.texto += r.texto; else van.push({ ...r });
        });
        const limpios = van.filter(r => r.texto);
        if (limpios.length) { limpios[0].texto = limpios[0].texto.replace(/^\s+/, ''); limpios[limpios.length - 1].texto = limpios[limpios.length - 1].texto.replace(/\s+$/, ''); }
        const con = limpios.filter(r => r.texto);
        if (!con.length) return -1;
        this.usos++;
        const t = r => `<t xml:space="preserve">${Docx.escapar(r.texto).slice(0, 32000)}</t>`;
        return this.indice(this.textos, con.length === 1 ? `<si>${t(con[0])}</si>` : `<si>${con.map(r => `<r>${r.fuente ? `<rPr>${this.propiedades(r, 'rFont')}</rPr>` : ''}${t(r)}</r>`).join('')}</si>`);
    },

    hoja(h, i, archivos, medios) {
        const filas = h.filas.map(() => new Map());
        const ocupada = new Set();
        const unidas = [];
        h.celdas.forEach(c => {
            // dos cosas en la misma celda, gana la primera y la otra se le pega
            const k = `${c.f},${c.c}`;
            if (ocupada.has(k)) {
                const v = filas[c.f].get(c.c);
                if (v && v.dato) { v.dato.runs = [...v.dato.runs, { texto: ' ' }, ...c.runs]; v.dato.valor = null; }
                return;
            }
            let { f1, c1 } = c;
            const libre = (a, b) => { for (let f = c.f; f <= a; f++) for (let q = c.c; q <= b; q++) if (ocupada.has(`${f},${q}`)) return false; return true; };
            while (c1 > c.c && !libre(f1, c1)) c1--;
            while (f1 > c.f && !libre(f1, c1)) f1--;
            const B = c.bordes || {};
            for (let f = c.f; f <= f1; f++) for (let q = c.c; q <= c1; q++) {
                ocupada.add(`${f},${q}`);
                const borde = { arriba: f === c.f && B.arriba, abajo: f === f1 && B.abajo, izq: q === c.c && B.izq, der: q === c1 && B.der };
                filas[f].set(q, { dato: f === c.f && q === c.c ? c : null, c, borde });
            }
            if (f1 > c.f || c1 > c.c) unidas.push(`${this.ref(c.f, c.c)}:${this.ref(f1, c1)}`);
        });
        const xmlFilas = h.filas.map((r, f) => {
            const cs = [...filas[f].entries()].sort((a, b) => a[0] - b[0]).map(([q, { dato, c, borde }]) => {
                const s = this.xf(c, borde), ref = this.ref(f, q);
                if (!dato) return `<c r="${ref}" s="${s}"/>`;
                if (dato.valor) return `<c r="${ref}" s="${s}"><v>${dato.valor.v}</v></c>`;
                const t = this.texto(dato.runs);
                return t < 0 ? `<c r="${ref}" s="${s}"/>` : `<c r="${ref}" s="${s}" t="s"><v>${t}</v></c>`;
            }).join('');
            return `<row r="${f + 1}" ht="${Math.round(r.alto * 100) / 100}" customHeight="1">${cs}</row>`;
        }).join('');
        // el ancho de excel va en letras de 7 pixeles
        const cols = h.cols.map((w, q) => `<col min="${q + 1}" max="${q + 1}" width="${Math.min(255, Math.max(0.5, Math.round((w * 96 / 72 - 5) / 7 * 100) / 100 + 0.71)).toFixed(2)}" customWidth="1"/>`).join('');
        const papel = (a, b) => { const [m, n] = [Math.min(a, b), Math.max(a, b)]; return Math.abs(m - 612) < 6 && Math.abs(n - 1008) < 12 ? 5 : Math.abs(m - 595) < 6 && Math.abs(n - 842) < 8 ? 9 : Math.abs(m - 842) < 8 && Math.abs(n - 1191) < 10 ? 8 : 1; };
        const m = v => (Math.max(0.2, Math.min(1, v / 72))).toFixed(2);
        const izq = h.xs[0], der = h.ancho - h.xs[h.xs.length - 1];
        let dibujo = '';
        if (h.imagenes.length) {
            dibujo = '<drawing r:id="rId1"/>';
            this.dibujos(h, i, archivos, medios);
        }
        return `${this.CABEZA}<worksheet xmlns="${this.NS}" xmlns:r="${this.REL}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:${this.ref(h.filas.length - 1, h.cols.length - 1)}"/><sheetViews><sheetView${i ? '' : ' tabSelected="1"'} showGridLines="0" workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/>` +
            `<cols>${cols}</cols><sheetData>${xmlFilas}</sheetData>${unidas.length ? `<mergeCells count="${unidas.length}">${unidas.map(u => `<mergeCell ref="${u}"/>`).join('')}</mergeCells>` : ''}` +
            `<pageMargins left="${m(izq)}" right="${m(der)}" top="0.5" bottom="0.5" header="0.2" footer="0.2"/><pageSetup paperSize="${papel(h.ancho, h.alto)}" orientation="${h.ancho > h.alto ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/>` +
            `<ignoredErrors><ignoredError sqref="A1:${this.ref(h.filas.length - 1, h.cols.length - 1)}" numberStoredAsText="1"/></ignoredErrors>${dibujo}</worksheet>`;
    },

    dibujos(h, i, archivos, medios) {
        const emu = WordXml.emu, rels = [];
        const xml = h.imagenes.map((im, k) => {
            let m = medios.find(q => im.clave && q.clave === im.clave);
            if (!m) { m = { nombre: `imagen${medios.length + 1}.${im.ext || 'png'}`, bytes: im.bytes, clave: im.clave }; medios.push(m); }
            rels.push(`<Relationship Id="rId${k + 1}" Type="${this.REL}/image" Target="../media/${m.nombre}"/>`);
            return `<xdr:oneCellAnchor><xdr:from><xdr:col>${im.c}</xdr:col><xdr:colOff>${emu(im.dx)}</xdr:colOff><xdr:row>${im.f}</xdr:row><xdr:rowOff>${emu(im.dy)}</xdr:rowOff></xdr:from><xdr:ext cx="${emu(im.w)}" cy="${emu(im.h)}"/>` +
                `<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${k + 2}" name="Imagen ${k + 1}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId${k + 1}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${emu(im.w)}" cy="${emu(im.h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`;
        }).join('');
        archivos[`xl/drawings/drawing${i + 1}.xml`] = `${this.CABEZA}<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${this.REL}">${xml}</xdr:wsDr>`;
        archivos[`xl/drawings/_rels/drawing${i + 1}.xml.rels`] = `${this.CABEZA}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>`;
        archivos[`xl/worksheets/_rels/sheet${i + 1}.xml.rels`] = `${this.CABEZA}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${this.REL}/drawing" Target="../drawings/drawing${i + 1}.xml"/></Relationships>`;
    },

    estilos() {
        return `${this.CABEZA}<styleSheet xmlns="${this.NS}">${this.formatos.length ? `<numFmts count="${this.formatos.length}">${this.formatos.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${this.atributo(f)}"/>`).join('')}</numFmts>` : ''}` +
            `<fonts count="${this.fuentes.length}">${this.fuentes.join('')}</fonts><fills count="${this.rellenos.length}">${this.rellenos.join('')}</fills><borders count="${this.bordes.length}">${this.bordes.join('')}</borders>` +
            `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${this.xfs.length}">${this.xfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
    },
};
