// el ocr corre en un worker aparte porque tarda y si va en la pagina se congela todo
// usa el core de tesseract directo, sin tesseract.js, porque ese no se podia bajar sin internet

let api = null;
let Tess = null;

// mismo chequeo de simd que usa wasm-feature-detect
const tieneSimd = WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));

async function arrancar() {
    if (api) return;

    importScripts(tieneSimd
        ? '../vendor/tesseract/tesseract-core-simd-lstm.wasm.js'
        : '../vendor/tesseract/tesseract-core-lstm.wasm.js');

    Tess = await TesseractCore({
        TesseractProgress(pct) { postMessage({ tipo: 'avance', pct }); },
    });

    // el modelo va comprimido para que el repo no pese tanto
    const res = await fetch('../vendor/tesseract/spa.traineddata.gz');
    if (!res.ok) throw new Error('No se encontró el modelo de español');
    const datos = await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    Tess.FS.writeFile('spa.traineddata', new Uint8Array(datos));

    api = new Tess.TessBaseAPI();
    // 1 = solo lstm, es lo unico que trae este core
    if (api.Init(null, 'spa', 1, undefined) === -1) {
        api = null;
        throw new Error('No arrancó tesseract');
    }
}

// pedidos del modo con formato, cada uno trabaja sobre la misma imagen
const pedidos = {
    // inclinacion de la hoja en radianes
    angulo({ imagen }) {
        api.SetVariable('tessedit_pageseg_mode', '3');
        Tess.FS.writeFile('/input', new Uint8Array(imagen));
        if (api.SetImageFile(1, 0) === 1) throw new Error('No pudo leer la imagen');
        api.FindLines();
        return { angulo: api.GetGradient() || 0 };
    },
    // que tan seguro lee la hoja, para saber si esta al derecho
    confianza({ imagen }) {
        api.SetVariable('tessedit_pageseg_mode', '6');
        Tess.FS.writeFile('/input', new Uint8Array(imagen));
        if (api.SetImageFile(1, 0) === 1) throw new Error('No pudo leer la imagen');
        api.Recognize(null);
        return { confianza: api.MeanTextConf() };
    },
    // lee cada celda por separado
    zonas({ imagen, zonas, modos, letras }) {
        Tess.FS.writeFile('/input', new Uint8Array(imagen));
        api.SetVariable('tessedit_pageseg_mode', '6');
        if (api.SetImageFile(1, 0) === 1) throw new Error('No pudo leer la imagen');
        api.SetVariable('tessedit_char_whitelist', letras || '');
        return {
            tsvs: zonas.map((z, i) => {
                if (modos) api.SetVariable('tessedit_pageseg_mode', modos[i]);
                api.SetRectangle(z.x, z.y, z.w, z.h);
                api.Recognize(null);
                postMessage({ tipo: 'avance', pct: Math.round((i + 1) / zonas.length * 100) });
                return api.GetTSVText(0);
            }),
        };
    },
};

onmessage = async (e) => {
    const { id, imagen, formato, pedido } = e.data;
    if (pedido) {
        try {
            await arrancar();
            postMessage({ tipo: 'listo', id, ...pedidos[pedido](e.data) });
        } catch (err) {
            postMessage({ tipo: 'error', id, error: String(err && err.message || err) });
        } finally {
            if (api) { api.SetVariable('tessedit_pageseg_mode', '6'); api.SetVariable('tessedit_char_whitelist', ''); }
        }
        return;
    }
    try {
        await arrancar();
        // con formato se deja que tesseract busque bloques y parrafos por toda la hoja
        // al terminar se regresa al modo normal para no cambiar el ocr de siempre
        if (formato) api.SetVariable('tessedit_pageseg_mode', '3');
        try {
            Tess.FS.writeFile('/input', new Uint8Array(imagen));
            if (api.SetImageFile(1, 0) === 1) throw new Error('No pudo leer la imagen');
            api.Recognize(null);
            const texto = api.GetUTF8Text();
            const tsv = formato ? api.GetTSVText(0) : null;
            postMessage({ tipo: 'listo', id, texto, tsv });
        } finally {
            if (formato) api.SetVariable('tessedit_pageseg_mode', '6');
        }
    } catch (err) {
        postMessage({ tipo: 'error', id, error: String(err && err.message || err) });
    }
};
