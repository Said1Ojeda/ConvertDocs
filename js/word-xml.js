// escribe el .docx a partir de los bloques de parrafos.js
// todo va en medidas de word, 20 por punto para el texto y 12700 para las imagenes
const WordXml = {
    NS: 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
        'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
        'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" ' +
        'xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"',
    CABEZA: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',

    tw: pt => Math.round(pt * 20),
    emu: pt => Math.round(pt * 12700),
    hex: c => c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase(),

    async crear(paginas) {
        this.medios = []; this.partes = []; this.id = 0;
        this.normal = this.letraNormal(paginas);
        // si una hoja trae encabezado las demas llevan el suyo aunque sea vacio, si no word copia el anterior
        this.hay = { header: paginas.some(p => p.encabezado), footer: paginas.some(p => p.pie) };
        this.version = Parrafos.encoge(paginas) ? 15 : 14;
        const cuerpo = paginas.map((p, i) => this.hoja(p, i === paginas.length - 1)).join('');
        const rels = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
        const relImagenes = this.medios.map(m => `<Relationship Id="${m.rid}" Type="${rels}/image" Target="media/${m.nombre}"/>`).join('');
        const uno = '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">';
        const archivos = {
            '[Content_Types].xml': this.CABEZA + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
                '<Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="xml" ContentType="application/xml"/>' +
                '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
                '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
                '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>' +
                this.partes.map(q => `<Override PartName="/word/${q.nombre}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${q.tipo}+xml"/>`).join('') + '</Types>',
            '_rels/.rels': `${this.CABEZA}${uno}<Relationship Id="rId1" Type="${rels}/officeDocument" Target="word/document.xml"/></Relationships>`,
            'word/_rels/document.xml.rels': `${this.CABEZA}${uno}<Relationship Id="rId1" Type="${rels}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${rels}/settings" Target="settings.xml"/>` +
                this.partes.map(q => `<Relationship Id="${q.rid}" Type="${rels}/${q.tipo}" Target="${q.nombre}"/>`).join('') + relImagenes + '</Relationships>',
            'word/styles.xml': this.estilos(),
            // sin esto word lo abre en modo de compatibilidad y mide distinto las tablas
            'word/settings.xml': `${this.CABEZA}<w:settings ${this.NS}><w:defaultTabStop w:val="720"/><w:characterSpacingControl w:val="doNotCompress"/><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="${this.version}"/></w:compat></w:settings>`,
            'word/document.xml': `${this.CABEZA}<w:document ${this.NS} mc:Ignorable=""><w:body>${cuerpo}</w:body></w:document>`.replace(' mc:Ignorable=""', ''),
        };
        this.partes.forEach(q => {
            archivos[`word/${q.nombre}`] = q.xml;
            if (relImagenes) archivos[`word/_rels/${q.nombre}.rels`] = `${this.CABEZA}${uno}${relImagenes}</Relationships>`;
        });
        this.medios.forEach(m => { archivos[`word/media/${m.nombre}`] = m.bytes; });
        return Zip.crear(archivos, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    },

    // la letra que mas se usa queda como la normal del documento
    letraNormal(paginas) {
        const pares = [];
        const ver = bs => bs.forEach(b => {
            if (b.tipo === 'tabla') b.celdas.forEach(c => ver(c.bloques));
            else (b.runs || []).forEach(r => { if (r.texto) pares.push([`${r.fuente}|${r.tam}`, r.texto.length]); });
        });
        paginas.forEach(p => ver(p.bloques));
        const [fuente, tam] = (Acomodo.moda(pares) || 'Arial|11').split('|');
        return { fuente, tam: +tam };
    },

    estilos() {
        const f = Docx.escapar(this.normal.fuente).replace(/"/g, '&quot;');
        return `${this.CABEZA}<w:styles ${this.NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:cs="${f}" w:eastAsia="${f}"/><w:sz w:val="${this.normal.tam * 2}"/><w:szCs w:val="${this.normal.tam * 2}"/><w:lang w:val="es-GT"/></w:rPr></w:rPrDefault>` +
            '<w:pPrDefault><w:pPr><w:widowControl w:val="0"/><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
            '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
            '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:unhideWhenUsed/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style></w:styles>';
    },

    hoja(p, esUltima) {
        const anclas = this.anclas(p);
        const lista = this.repartir(p.bloques, p.primero, anclas);
        const sec = this.seccion(p);
        // la seccion va en el ultimo parrafo de la hoja y despues de una tabla hace falta uno
        if (!esUltima || !lista.length || lista[lista.length - 1].tipo === 'tabla') {
            const u = lista[lista.length - 1];
            if (!u || u.tipo === 'tabla') lista.push({ tipo: 'hueco', alto: 1 });
            if (!esUltima) lista[lista.length - 1].seccion = sec;
        }
        return lista.map(b => this.bloque(b)).join('') + (esUltima ? sec : '');
    },

    // reparte los espacios entre bloques para que cada uno caiga en su altura
    repartir(bloques, desde, anclas = '') {
        const bs = bloques.map(b => ({ ...b }));
        const tope = b => (b.tipo === 'p' ? b.arriba : b.y);
        const dom = Acomodo.moda(bs.filter(b => b.tipo === 'p' && b.n > 1 && !b.exacto).map(b => [Math.round(b.mult * 100) / 100, b.n]));
        bs.forEach((b, i) => {
            if (b.tipo !== 'p' || b.img || b.n !== 1 || b.exacto || !dom || dom <= 1) return;
            const fin = b.arriba + b.medida.alto * dom, sig = bs[i + 1];
            if (!sig || tope(sig) >= fin - 0.2) { b.mult = dom; b.fin = fin; }
        });
        // renglones que casi se enciman, como un logo con su nombre a la par del titulo, van mas apretados para no empujar lo de abajo
        const solo = b => b && b.tipo === 'p' && !b.img && b.n === 1 && !b.exacto && b.lineas && b.lineas.length;
        const apretar = (b, alto) => {
            b.exacto = Math.max(b.tam, alto); b.mult = 1; b.alto = b.exacto;
            b.arriba = b.lineas[0].base - b.exacto * 0.8; b.fin = b.arriba + b.exacto;
        };
        bs.forEach((b, i) => {
            const a = bs[i - 1];
            if (!solo(b) || !solo(a) || a.flota || b.flota || tope(b) - a.fin > -0.6) return;
            const encima = a.fin - tope(b);
            apretar(a, a.fin - a.arriba - encima); apretar(b, b.fin - b.arriba - encima);
        });
        const out = [];
        let y = desde;
        bs.forEach((b, i) => {
            if (b.flota) { out.push(b); return; }
            const falta = tope(b) - y, u = out[out.length - 1];
            if (b.tipo === 'p') { b.antes = Math.max(0, falta); y = Math.max(y, tope(b)) + b.fin - tope(b); }
            else {
                if (u && u.tipo === 'p') { if (falta > 0) u.despues = falta; }
                else if (u || falta > 1.5) out.push({ tipo: 'hueco', alto: Math.max(1, falta) });
                y = Math.max(y, b.y) + b.fin - b.y;
            }
            out.push(b);
        });
        if (anclas) {
            if (!out.length || out[0].tipo === 'tabla') out.unshift({ tipo: 'hueco', alto: 1 });
            out[0].anclas = anclas;
        }
        return out;
    },

    bloque(b) {
        if (b.tipo === 'tabla') return this.tabla(b);
        const sec = b.seccion || '';
        if (b.tipo === 'hueco') return `<w:p><w:pPr><w:spacing w:line="${Math.max(20, this.tw(b.alto))}" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr>${sec}</w:pPr>${b.anclas || ''}</w:p>`;
        const ind = b.izq || b.der || b.primera
            ? `<w:ind w:left="${this.tw(b.izq)}" w:right="${this.tw(b.der)}"${b.primera > 0 ? ` w:firstLine="${this.tw(b.primera)}"` : b.primera < 0 ? ` w:hanging="${this.tw(-b.primera)}"` : ''}/>` : '';
        const jc = b.alin && b.alin !== 'left' ? `<w:jc w:val="${b.alin}"/>` : '';
        const linea = b.exacto ? `w:line="${this.tw(b.exacto)}" w:lineRule="exact"` : `w:line="${Math.round(240 * (b.mult || 1))}" w:lineRule="auto"`;
        const esp = `<w:spacing w:before="${this.tw(b.antes || 0)}" w:after="${this.tw(b.despues || 0)}" ${linea}/>`;
        if (b.img) return `<w:p><w:pPr>${esp}${ind}${jc}<w:rPr><w:sz w:val="2"/></w:rPr>${sec}</w:pPr>${b.anclas || ''}${this.enLinea(b.img)}</w:p>`;
        const tabs = b.tabs && b.tabs.length ? `<w:tabs>${b.tabs.map(t => `<w:tab w:val="${t.alin}"${t.puntos ? ' w:leader="dot"' : ''} w:pos="${this.tw(t.pos)}"/>`).join('')}</w:tabs>` : '';
        // la marca del parrafo tambien tiene tamano y si es mas grande estira el renglon
        const primero = (b.runs || []).find(r => r.texto);
        const marca = primero ? this.letra(primero, true) : '';
        return `<w:p><w:pPr>${tabs}${esp}${ind}${jc}${marca}${sec}</w:pPr>${b.anclas || ''}${(b.runs || []).map(r => this.pedazo(r)).join('')}</w:p>`;
    },

    letra(r, soloTam) {
        let x = '';
        if (r.fuente !== this.normal.fuente) { const f = Docx.escapar(r.fuente).replace(/"/g, '&quot;'); x += `<w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:cs="${f}" w:eastAsia="${f}"/>`; }
        if (!soloTam) {
            if (r.negrita) x += '<w:b/><w:bCs/>';
            if (r.cursiva) x += '<w:i/><w:iCs/>';
            if (r.tacha) x += '<w:strike/>';
            if (r.color && Math.max(...r.color) > 8) x += `<w:color w:val="${this.hex(r.color)}"/>`;
        }
        if (!soloTam && r.aire) x += `<w:spacing w:val="${this.tw(r.aire)}"/>`;
        if (!soloTam && r.escala && r.escala !== 100) x += `<w:w w:val="${Math.max(10, Math.min(300, r.escala))}"/>`;
        if (r.tam !== this.normal.tam) x += `<w:sz w:val="${Math.round(r.tam * 2)}"/><w:szCs w:val="${Math.round(r.tam * 2)}"/>`;
        if (!soloTam) {
            if (r.sub) x += '<w:u w:val="single"/>';
            if (r.resalta) x += `<w:shd w:val="clear" w:color="auto" w:fill="${this.hex(r.resalta)}"/>`;
            if (r.alza) x += `<w:vertAlign w:val="${r.alza > 0 ? 'superscript' : 'subscript'}"/>`;
        }
        return x ? `<w:rPr>${x}</w:rPr>` : '';
    },

    pedazo(r) {
        if (r.salto) return '<w:r><w:br/></w:r>';
        if (r.guion) return '<w:r><w:softHyphen/></w:r>';
        if (r.campos) {
            // el numero de pagina va como campo y lo demas como texto
            const out = [], base = { ...r, campos: null };
            let k = 0;
            r.campos.sort((a, b) => a.i - b.i).forEach(c => { if (c.i > k) out.push({ ...base, texto: r.texto.slice(k, c.i) }); out.push({ ...base, texto: c.t, campo: c.campo }); k = c.i + c.t.length; });
            if (k < r.texto.length) out.push({ ...base, texto: r.texto.slice(k) });
            return out.map(q => this.pedazo(q)).join('');
        }
        const rpr = this.letra(r);
        if (r.campo) return `<w:r>${rpr}<w:fldChar w:fldCharType="begin"/></w:r><w:r>${rpr}<w:instrText xml:space="preserve"> ${r.campo} </w:instrText></w:r><w:r>${rpr}<w:fldChar w:fldCharType="separate"/></w:r><w:r>${rpr}<w:t>${Docx.escapar(r.texto)}</w:t></w:r><w:r>${rpr}<w:fldChar w:fldCharType="end"/></w:r>`;
        const sim = r.texto.trim().length === 1 && Fuentes.simbolo(r.texto.trim(), r.fuente);
        if (sim) return `<w:r>${this.letra(r)}<w:sym w:font="${r.fuente}" w:char="${sim}"/>${/\s$/.test(r.texto) ? '<w:t xml:space="preserve"> </w:t>' : ''}</w:r>`;
        const partes = r.texto.split('\t').map(t => (t ? `<w:t xml:space="preserve">${Docx.escapar(t)}</w:t>` : ''));
        return `<w:r>${rpr}${partes.join('<w:tab/>')}</w:r>`;
    },

    medio(img) {
        if (!img.rid) {
            const n = this.medios.length + 1;
            const igual = this.medios.find(m => m.clave && m.clave === img.clave);
            if (igual) return igual.rid;
            img.rid = `rIdImg${n}`;
            this.medios.push({ rid: img.rid, nombre: `imagen${n}.${img.ext || 'png'}`, bytes: img.bytes, clave: img.clave });
        }
        return img.rid;
    },

    grafico(img, id, cx, cy) {
        return '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic>' +
            `<pic:nvPicPr><pic:cNvPr id="${id}" name="Imagen ${id}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${this.medio(img)}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
            `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic>`;
    },

    enLinea(img) {
        if (!img.bytes) return '';
        const id = ++this.id, cx = this.emu(img.w), cy = this.emu(img.h);
        return `<w:r><w:rPr><w:sz w:val="2"/></w:rPr><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Imagen ${id}"/>` +
            `<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>${this.grafico(img, id, cx, cy)}</wp:inline></w:drawing></w:r>`;
    },

    // pegado a la hoja en su lugar exacto, atras del texto
    ancla(x, y, w, h, dentro, atras, orden) {
        const id = ++this.id;
        return '<wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" ' +
            `relativeHeight="${1000 + (orden || id)}" behindDoc="${atras ? 1 : 0}" locked="0" layoutInCell="0" allowOverlap="1"><wp:simplePos x="0" y="0"/>` +
            `<wp:positionH relativeFrom="page"><wp:posOffset>${this.emu(x)}</wp:posOffset></wp:positionH><wp:positionV relativeFrom="page"><wp:posOffset>${this.emu(y)}</wp:posOffset></wp:positionV>` +
            `<wp:extent cx="${this.emu(w)}" cy="${this.emu(h)}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="${id}" name="Figura ${id}"/><wp:cNvGraphicFramePr/>${dentro(id)}</wp:anchor>`;
    },

    anclas(p) {
        const todo = [
            ...(p.adornos || []).map(a => ({ a, orden: a.orden || 0 })),
            ...(p.flotantes || []).filter(f => f.bytes).map(f => ({ f, orden: f.orden || 0 })),
        ].sort((q, z) => q.orden - z.orden);
        return todo.map(({ a, f }, i) => {
            if (f) return `<w:r><w:drawing>${this.ancla(f.x, f.y, f.w, f.h, id => this.grafico(f, id, this.emu(f.w), this.emu(f.h)), f.atras, i)}</w:drawing></w:r>`;
            return this.figura(a, i);
        }).join('');
    },

    figura(a, orden) {
        const color = `<a:solidFill><a:srgbClr val="${this.hex(a.color)}"/></a:solidFill>`;
        const r = a.tipo === 'cuadro' ? a : a.horizontal ? { x: a.a, y: a.f, w: a.b - a.a, h: 0 } : { x: a.f, y: a.a, w: 0, h: a.b - a.a };
        const forma = a.tipo === 'cuadro'
            ? `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${color}<a:ln><a:noFill/></a:ln>`
            : `<a:prstGeom prst="line"><a:avLst/></a:prstGeom><a:ln w="${this.emu(Math.max(0.25, a.grueso))}">${color}${a.guiones ? '<a:prstDash val="dash"/>' : ''}</a:ln>`;
        const xml = () => '<a:graphic><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:wsp>' +
            `${a.tipo === 'cuadro' ? '<wps:cNvSpPr/>' : '<wps:cNvCnPr/>'}<wps:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${this.emu(r.w)}" cy="${this.emu(r.h)}"/></a:xfrm>${forma}</wps:spPr><wps:bodyPr/></wps:wsp></a:graphicData></a:graphic>`;
        return `<w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing>${this.ancla(r.x, r.y, r.w, r.h, xml, true, orden)}</w:drawing></mc:Choice></mc:AlternateContent></w:r>`;
    },

    borde(lado, b) {
        if (!b) return `<w:${lado} w:val="nil"/>`;
        // word mide las rayas en octavos de punto
        const sz = Math.max(2, Math.min(96, Math.round(b.grueso * 8)));
        return `<w:${lado} w:val="${b.guiones ? 'dashed' : 'single'}" w:sz="${sz}" w:space="0" w:color="${this.hex(b.color)}"/>`;
    },

    tabla(t) {
        const cols = t.xs.slice(1).map((x, i) => Math.max(1, this.tw(x) - this.tw(t.xs[i])));
        const filas = t.ys.slice(1).map((y, f) => {
            const tcs = t.celdas.filter(c => c.f0 <= f && c.f1 >= f).sort((a, b) => a.c0 - b.c0).map(c => {
                const ancho = cols.slice(c.c0, c.c1 + 1).reduce((a, b) => a + b, 0);
                const span = c.c1 > c.c0 ? `<w:gridSpan w:val="${c.c1 - c.c0 + 1}"/>` : '';
                const vm = c.f1 > c.f0 ? (f === c.f0 ? '<w:vMerge w:val="restart"/>' : '<w:vMerge/>') : '';
                const B = c.bordes || {};
                const bordes = B.arriba || B.abajo || B.izq || B.der
                    ? `<w:tcBorders>${this.borde('top', f === c.f0 && B.arriba)}${this.borde('left', B.izq)}${this.borde('bottom', f === c.f1 && B.abajo)}${this.borde('right', B.der)}</w:tcBorders>` : '';
                const shd = c.fondo ? `<w:shd w:val="clear" w:color="auto" w:fill="${this.hex(c.fondo)}"/>` : '';
                const giro = c.gira ? `<w:textDirection w:val="${c.gira}"/>` : '';
                const va = c.vertical && c.vertical !== 'top' ? `<w:vAlign w:val="${c.vertical}"/>` : '';
                return `<w:tc><w:tcPr><w:tcW w:w="${ancho}" w:type="dxa"/>${span}${vm}${bordes}${shd}${giro}${va}</w:tcPr>${f === c.f0 ? this.enCelda(c) : this.vacia()}</w:tc>`;
            }).join('');
            const alto = y - t.ys[f];
            // en las columnas de texto la altura la pone el mismo texto, si no la fila entera brinca de hoja
            const suelta = t.libre && (f === t.ys.length - 2 || alto > 250);
            const trp = (t.libre ? '' : '<w:cantSplit/>') + (suelta ? '' : `<w:trHeight w:val="${Math.max(1, this.tw(alto))}" w:hRule="${alto < 9 ? 'exact' : 'atLeast'}"/>`);
            return `<w:tr>${trp ? `<w:trPr>${trp}</w:trPr>` : ''}${tcs}</w:tr>`;
        }).join('');
        return `<w:tbl><w:tblPr>${t.flota ? `<w:tblpPr w:leftFromText="0" w:rightFromText="0" w:vertAnchor="page" w:horzAnchor="page" w:tblpX="${this.tw(t.x)}" w:tblpY="${this.tw(t.y)}"/><w:tblOverlap w:val="overlap"/>` : ''}<w:tblW w:w="${cols.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:tblInd w:w="${this.tw(t.x - this.L + (this.version < 15 ? t.padIzq : 0))}" w:type="dxa"/><w:tblLayout w:type="fixed"/>` +
            `<w:tblCellMar><w:left w:w="${this.tw(t.padIzq)}" w:type="dxa"/><w:right w:w="${this.tw(t.padDer)}" w:type="dxa"/></w:tblCellMar></w:tblPr>` +
            `<w:tblGrid>${cols.map(c => `<w:gridCol w:w="${c}"/>`).join('')}</w:tblGrid>${filas}</w:tbl>`;
    },

    vacia: () => '<w:p><w:pPr><w:spacing w:line="20" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr></w:p>',

    enCelda(c) {
        if (!c.bloques.length) return this.vacia();
        const tope = b => (b.tipo === 'p' ? b.arriba : b.y);
        const ini = Math.min(...c.bloques.map(tope));
        const lista = this.repartir(c.bloques, ini);
        if (c.antes > 0.3) {
            if (lista[0].tipo === 'p') lista[0].antes = (lista[0].antes || 0) + c.antes;
            else lista.unshift({ tipo: 'hueco', alto: Math.max(1, c.antes) });
        }
        if (lista[lista.length - 1].tipo === 'tabla') lista.push({ tipo: 'hueco', alto: 1 });
        const L = this.L;
        this.L = c.x + (c.padIzq || 0);
        const xml = lista.map(b => this.bloque(b)).join('');
        this.L = L;
        return xml;
    },

    seccion(p) {
        this.L = p.L;
        const ref = (parte, tipo) => {
            if (!parte && !this.hay[tipo]) return '';
            parte = parte || { bloques: [], primero: 0, adornos: [], flotantes: [] };
            const xml = this.parte(parte, tipo, p);
            let q = this.partes.find(o => o.xml === xml);
            if (!q) { const n = this.partes.length + 1; q = { rid: `rIdParte${n}`, nombre: `${tipo}${n}.xml`, tipo, xml }; this.partes.push(q); }
            return `<w:${tipo}Reference w:type="default" r:id="${q.rid}"/>`;
        };
        const cab = ref(p.encabezado, 'header'), pie = ref(p.pie, 'footer');
        const abajo = p.pie ? Math.max(10, p.alto - p.pie.primero) : Math.max(12, Math.min(72, p.alto - p.ultimo - 26));
        const orient = p.ancho > p.alto ? ' w:orient="landscape"' : '';
        // si el encabezado no cabe arriba del texto se sube un poco, asi no empuja toda la hoja
        let subir = 0;
        if (p.encabezado) {
            const usa = this.repartir(p.encabezado.bloques, p.encabezado.primero).filter(b => !b.flota)
                .reduce((y, b) => y + (b.antes || 0) + (b.despues || 0) + (b.tipo === 'hueco' ? b.alto : b.fin - (b.tipo === 'p' ? b.arriba : b.y)), p.encabezado.primero);
            if (usa - p.primero > 0.3) subir = Math.min(usa - p.primero, 8, Math.max(0, p.encabezado.primero - 6));
        }
        return `<w:sectPr>${cab}${pie}<w:pgSz w:w="${Math.min(31680, this.tw(p.ancho))}" w:h="${Math.min(31680, this.tw(p.alto))}"${orient}/>` +
            `<w:pgMar w:top="${this.tw(p.primero)}" w:right="${this.tw(p.ancho - p.R)}" w:bottom="${this.tw(abajo)}" w:left="${this.tw(p.L)}" w:header="${this.tw(p.encabezado ? p.encabezado.primero - subir : 20)}" w:footer="${this.tw(p.pie ? Math.max(5, p.alto - p.pie.ultimo) : 20)}" w:gutter="0"/>${p.desde ? `<w:pgNumType w:start="${p.desde}"/>` : ''}</w:sectPr>`;
    },

    // encabezado o pie de pagina de verdad
    parte(q, tipo) {
        const et = tipo === 'header' ? 'hdr' : 'ftr';
        const guardado = this.id;
        this.id = 5000;
        const lista = this.repartir(q.bloques, q.primero, this.anclas(q));
        if (!lista.length || lista[lista.length - 1].tipo === 'tabla') lista.push({ tipo: 'hueco', alto: 1 });
        const xml = `${this.CABEZA}<w:${et} ${this.NS}>${lista.map(b => this.bloque(b)).join('')}</w:${et}>`;
        this.id = guardado;
        return xml;
    },
};
if (typeof module !== 'undefined') module.exports = WordXml;
