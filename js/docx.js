// arma un .docx sencillo sin librerias, solo parrafos y saltos de pagina
// un docx es un zip con unos xml adentro, el zip va sin comprimir porque word lo abre igual
const Docx = {
    escapar(t) {
        return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            // caracteres de control que a veces trae el pdf y hacen que word diga que el archivo esta malo
            .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
    },

    // paginas es un array de arrays de parrafos
    documentXml(paginas) {
        const cuerpo = paginas.map((parrafos, i) => {
            const ps = parrafos.map(p =>
                `<w:p><w:r><w:t xml:space="preserve">${this.escapar(p)}</w:t></w:r></w:p>`).join('');
            const salto = i < paginas.length - 1 ? '<w:p><w:r><w:br w:type="page"/></w:r></w:p>' : '';
            return ps + salto;
        }).join('');

        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
            '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
            cuerpo +
            '<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>' +
            '</w:body></w:document>';
    },

    archivos(paginas) {
        return {
            '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>',
            '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
            'word/_rels/document.xml.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
            // calibri 11 y un poco de espacio entre parrafos, como un word normal
            'word/styles.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:lang w:val="es-GT"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults></w:styles>',
            'word/document.xml': this.documentXml(paginas),
        };
    },

    crcTabla: null,
    crc32(bytes) {
        if (!this.crcTabla) {
            this.crcTabla = new Uint32Array(256);
            for (let n = 0; n < 256; n++) {
                let c = n;
                for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
                this.crcTabla[n] = c >>> 0;
            }
        }
        let crc = 0xFFFFFFFF;
        for (let i = 0; i < bytes.length; i++) crc = this.crcTabla[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
        return (crc ^ 0xFFFFFFFF) >>> 0;
    },

    // zip sin compresion (metodo 0), lo justo para que word lo abra
    zip(archivos) {
        const enc = new TextEncoder();
        const partes = [];
        const central = [];
        let offset = 0;

        for (const [nombre, contenido] of Object.entries(archivos)) {
            const nom = enc.encode(nombre);
            const datos = typeof contenido === 'string' ? enc.encode(contenido) : contenido;
            const crc = this.crc32(datos);

            const local = new DataView(new ArrayBuffer(30));
            local.setUint32(0, 0x04034b50, true);
            local.setUint16(4, 20, true);
            local.setUint16(6, 0x0800, true); // nombres en utf8
            local.setUint32(14, crc, true);
            local.setUint32(18, datos.length, true);
            local.setUint32(22, datos.length, true);
            local.setUint16(26, nom.length, true);
            partes.push(local.buffer, nom, datos);

            const cd = new DataView(new ArrayBuffer(46));
            cd.setUint32(0, 0x02014b50, true);
            cd.setUint16(4, 20, true);
            cd.setUint16(6, 20, true);
            cd.setUint16(8, 0x0800, true);
            cd.setUint32(16, crc, true);
            cd.setUint32(20, datos.length, true);
            cd.setUint32(24, datos.length, true);
            cd.setUint16(28, nom.length, true);
            cd.setUint32(42, offset, true);
            central.push(cd.buffer, nom);

            offset += 30 + nom.length + datos.length;
        }

        const tamCentral = central.reduce((s, b) => s + b.byteLength, 0);
        const fin = new DataView(new ArrayBuffer(22));
        fin.setUint32(0, 0x06054b50, true);
        fin.setUint16(8, Object.keys(archivos).length, true);
        fin.setUint16(10, Object.keys(archivos).length, true);
        fin.setUint32(12, tamCentral, true);
        fin.setUint32(16, offset, true);

        return new Blob([...partes, ...central, fin.buffer], {
            type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        });
    },

    crear(paginas) {
        return this.zip(this.archivos(paginas));
    },

    // version con formato para el ocr de escaneos
    // cada pagina trae tamano margenes bloques de texto e imagenes recortadas
    NS: 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
        'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ' +
        'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
        'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"',

    tw(pt) { return Math.round(pt * 20); },
    emu(pt) { return Math.round(pt * 12700); },

    grafico(rid, id, ancho, alto) {
        return '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic>' +
            `<pic:nvPicPr><pic:cNvPr id="${id}" name="imagen${id}.png"/><pic:cNvPicPr/></pic:nvPicPr>` +
            `<pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
            `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${ancho}" cy="${alto}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
            '</pic:pic></a:graphicData></a:graphic>';
    },

    enLinea(rid, id, anchoPt, altoPt) {
        const cx = this.emu(anchoPt), cy = this.emu(altoPt);
        return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/>` +
            `<wp:docPr id="${id}" name="Imagen ${id}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>` +
            this.grafico(rid, id, cx, cy) + '</wp:inline></w:drawing></w:r>';
    },

    // va pegada a la hoja en la misma posicion que tenia y el texto le da la vuelta
    flotante(rid, id, f) {
        const cx = this.emu(f.anchoPt), cy = this.emu(f.altoPt);
        return `<w:r><w:drawing><wp:anchor distT="0" distB="0" distL="57150" distR="57150" simplePos="0" relativeHeight="${251658240 + id}" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1">` +
            '<wp:simplePos x="0" y="0"/>' +
            `<wp:positionH relativeFrom="page"><wp:posOffset>${this.emu(f.xPt)}</wp:posOffset></wp:positionH>` +
            `<wp:positionV relativeFrom="page"><wp:posOffset>${this.emu(f.yPt)}</wp:posOffset></wp:positionV>` +
            `<wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapSquare wrapText="bothSides"/>` +
            `<wp:docPr id="${id}" name="Imagen ${id}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>` +
            this.grafico(rid, id, cx, cy) + '</wp:anchor></w:drawing></w:r>';
    },

    propiedades(b) {
        const ind = b.sangria || b.primera
            ? `<w:ind w:left="${this.tw(b.sangria || 0)}"${b.primera > 0 ? ` w:firstLine="${this.tw(b.primera)}"` : b.primera < 0 ? ` w:hanging="${this.tw(-b.primera)}"` : ''}/>`
            : '';
        return `<w:pPr><w:spacing w:before="${this.tw(b.antes || 0)}" w:after="0" w:line="${b.interlineado || 240}" w:lineRule="${b.chico ? 'exact' : 'auto'}"/>${ind}<w:jc w:val="${b.alin || 'left'}"/></w:pPr>`;
    },

    seccion(p) {
        const m = p.margen;
        const orient = p.ancho > p.alto ? ' w:orient="landscape"' : '';
        return `<w:sectPr><w:pgSz w:w="${this.tw(p.ancho)}" w:h="${this.tw(p.alto)}"${orient}/>` +
            `<w:pgMar w:top="${this.tw(m.arriba)}" w:right="${this.tw(m.der)}" w:bottom="${this.tw(m.abajo)}" w:left="${this.tw(m.izq)}" w:header="360" w:footer="360" w:gutter="0"/></w:sectPr>`;
    },

    color(rgb) { return rgb.map(v => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('').toUpperCase(); },

    // tabla de word con sus anchos, celdas combinadas y color de fondo
    tabla(t, margenIzq, parrafo, foto) {
        const cols = t.cols.map(c => this.tw(c));
        const total = cols.reduce((a, b) => a + b, 0);
        const borde = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']
            .map(b => `<w:${b} w:val="single" w:sz="6" w:space="0" w:color="000000"/>`).join('');
        const filas = t.altos.map((alto, f) => {
            const tcs = t.celdas.filter(c => c.f0 <= f && c.f1 >= f).sort((a, b) => a.c0 - b.c0).map(c => {
                const ancho = cols.slice(c.c0, c.c1 + 1).reduce((a, b) => a + b, 0);
                const span = c.c1 > c.c0 ? `<w:gridSpan w:val="${c.c1 - c.c0 + 1}"/>` : '';
                const vm = c.f1 > c.f0 ? (f === c.f0 ? '<w:vMerge w:val="restart"/>' : '<w:vMerge/>') : '';
                const claro = !c.fondo || Math.min(...c.fondo) > 232;
                const shd = claro ? '' : `<w:shd w:val="clear" w:color="auto" w:fill="${this.color(c.fondo)}"/>`;
                const dentro = f === c.f0 && c.imagen ? foto(c.imagen) : f === c.f0 && c.parrafos.length ? c.parrafos.map(p => parrafo(p, c.oscura)).join('') : '<w:p><w:pPr><w:spacing w:after="0"/></w:pPr></w:p>';
                return `<w:tc><w:tcPr><w:tcW w:w="${ancho}" w:type="dxa"/>${span}${vm}${shd}<w:vAlign w:val="center"/></w:tcPr>${dentro}</w:tc>`;
            }).join('');
            return `<w:tr><w:trPr><w:cantSplit/><w:trHeight w:val="${this.tw(alto)}" w:hRule="atLeast"/></w:trPr>${tcs}</w:tr>`;
        }).join('');
        return `<w:tbl><w:tblPr><w:tblW w:w="${total}" w:type="dxa"/><w:tblInd w:w="${this.tw(t.izqPt - margenIzq)}" w:type="dxa"/><w:tblBorders>${borde}</w:tblBorders><w:tblLayout w:type="fixed"/>` +
            '<w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar></w:tblPr>' +
            `<w:tblGrid>${cols.map(c => `<w:gridCol w:w="${c}"/>`).join('')}</w:tblGrid>${filas}</w:tbl>`;
    },

    crearConFormato(paginas) {
        const media = [];
        let id = 0;
        // cada imagen se guarda una vez y se pide por su rId
        const meter = (bytes) => {
            media.push(bytes);
            return { rid: `rId${media.length + 1}`, id: ++id };
        };

        const cuerpo = paginas.map((p, n) => {
            const bloques = p.bloques.length ? p.bloques : [{ tipo: 'p', runs: [] }];
            // word pide un parrafo despues de cada tabla y ese carga la seccion si es la ultima
            const lista = bloques.flatMap((b, k) => b.tipo === 'tabla' && (k === bloques.length - 1 || bloques[k + 1].tipo === 'tabla')
                ? [b, { tipo: 'p', runs: [], tam: 1, chico: true, antes: 0, interlineado: 20 }] : [b]);
            const xml = lista.map((b, k) => {
                if (b.tipo === 'tabla') {
                    // el hueco de arriba va en un parrafo chiquito porque la tabla no lleva espacio antes
                    const aire = b.antes > 2 && k > 0 ? `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="${this.tw(b.antes)}" w:lineRule="exact"/></w:pPr></w:p>` : '';
                    return aire + this.tabla(b, p.margen.izq, (q, oscura) => `<w:p>${this.propiedades(q)}${q.runs.map(r => `<w:r><w:rPr>${r.negrita ? '<w:b/><w:bCs/>' : ''}${oscura ? '<w:color w:val="FFFFFF"/>' : ''}<w:sz w:val="${Math.round(q.tam * 2)}"/><w:szCs w:val="${Math.round(q.tam * 2)}"/></w:rPr><w:t xml:space="preserve">${this.escapar(r.texto)}</w:t></w:r>`).join('')}</w:p>`, (f) => {
                        const im = meter(p.imagenes[f.i]);
                        return `<w:p><w:pPr><w:spacing w:after="0"/><w:jc w:val="center"/></w:pPr>${this.enLinea(im.rid, im.id, f.anchoPt, f.altoPt)}</w:p>`;
                    });
                }
                let contenido = '';
                if (b.tipo === 'img') {
                    const m = meter(p.imagenes[b.imagen]);
                    contenido = this.enLinea(m.rid, m.id, b.anchoPt, b.altoPt);
                } else {
                    (b.flotantes || []).forEach(f => {
                        const m = meter(p.imagenes[f.imagen]);
                        contenido += this.flotante(m.rid, m.id, f);
                    });
                    contenido += (b.runs || []).map(r => {
                        if (r.salto) return '<w:r><w:br/></w:r>';
                        const rpr = `<w:rPr>${r.negrita ? '<w:b/><w:bCs/>' : ''}<w:sz w:val="${Math.round((b.tam || 11) * 2)}"/><w:szCs w:val="${Math.round((b.tam || 11) * 2)}"/></w:rPr>`;
                        return `<w:r>${rpr}<w:t xml:space="preserve">${this.escapar(r.texto)}</w:t></w:r>`;
                    }).join('');
                }
                // la ultima de cada hoja lleva su seccion para que cada hoja tenga su tamano y margenes
                let ppr = this.propiedades(b);
                if (k === lista.length - 1 && n < paginas.length - 1)
                    ppr = ppr.replace('</w:pPr>', this.seccion(p) + '</w:pPr>');
                return `<w:p>${ppr}${contenido}</w:p>`;
            }).join('');
            return xml;
        }).join('');

        const ultima = paginas[paginas.length - 1];
        const documento = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
            `<w:document ${this.NS}><w:body>${cuerpo}${this.seccion(ultima)}</w:body></w:document>`;

        const archivos = this.archivos([[]]);
        archivos['word/document.xml'] = documento;
        archivos['[Content_Types].xml'] = archivos['[Content_Types].xml'].replace(
            '<Default Extension="xml"', '<Default Extension="png" ContentType="image/png"/><Default Extension="xml"');
        archivos['word/_rels/document.xml.rels'] =
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
            media.map((_, i) => `<Relationship Id="rId${i + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/imagen${i + 1}.png"/>`).join('') +
            '</Relationships>';
        // arial y sin espacio extra entre parrafos, el espacio ya viene medido de la hoja
        archivos['word/styles.xml'] = archivos['word/styles.xml']
            .replace(/w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/, 'w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"')
            .replace('<w:spacing w:after="120" w:line="264" w:lineRule="auto"/>', '<w:spacing w:after="0" w:line="240" w:lineRule="auto"/>');
        media.forEach((bytes, i) => { archivos[`word/media/imagen${i + 1}.png`] = bytes; });
        return this.zip(archivos);
    },
};

if (typeof module !== 'undefined') module.exports = Docx;
