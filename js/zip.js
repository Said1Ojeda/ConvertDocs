// los .docx y .xlsx son un zip con xml adentro
// se comprime con lo que ya trae el navegador, y si es viejo va sin comprimir y abre igual
const Zip = {
    async encoger(datos) {
        if (typeof CompressionStream === 'undefined' || datos.length < 200) return null;
        try {
            const flujo = new Blob([datos]).stream().pipeThrough(new CompressionStream('deflate-raw'));
            const chico = new Uint8Array(await new Response(flujo).arrayBuffer());
            return chico.length < datos.length ? chico : null;
        } catch (e) {
            return null;
        }
    },

    async crear(archivos, mime) {
        const enc = new TextEncoder(), partes = [], central = [];
        let offset = 0;
        for (const [nombre, contenido] of Object.entries(archivos)) {
            const nom = enc.encode(nombre);
            const datos = typeof contenido === 'string' ? enc.encode(contenido) : contenido;
            const crc = Docx.crc32(datos);
            const chico = /\.(png|jpg)$/.test(nombre) ? null : await this.encoger(datos);
            const van = chico || datos, metodo = chico ? 8 : 0;

            const local = new DataView(new ArrayBuffer(30));
            local.setUint32(0, 0x04034b50, true);
            local.setUint16(4, 20, true);
            local.setUint16(6, 0x0800, true);
            local.setUint16(8, metodo, true);
            local.setUint32(14, crc, true);
            local.setUint32(18, van.length, true);
            local.setUint32(22, datos.length, true);
            local.setUint16(26, nom.length, true);
            partes.push(local.buffer, nom, van);

            const cd = new DataView(new ArrayBuffer(46));
            cd.setUint32(0, 0x02014b50, true);
            cd.setUint16(4, 20, true);
            cd.setUint16(6, 20, true);
            cd.setUint16(8, 0x0800, true);
            cd.setUint16(10, metodo, true);
            cd.setUint32(16, crc, true);
            cd.setUint32(20, van.length, true);
            cd.setUint32(24, datos.length, true);
            cd.setUint16(28, nom.length, true);
            cd.setUint32(42, offset, true);
            central.push(cd.buffer, nom);
            offset += 30 + nom.length + van.length;
        }
        const tam = central.reduce((s, b) => s + b.byteLength, 0);
        const fin = new DataView(new ArrayBuffer(22));
        fin.setUint32(0, 0x06054b50, true);
        fin.setUint16(8, central.length / 2, true);
        fin.setUint16(10, central.length / 2, true);
        fin.setUint32(12, tam, true);
        fin.setUint32(16, offset, true);
        return new Blob([...partes, ...central, fin.buffer], { type: mime });
    },
};
