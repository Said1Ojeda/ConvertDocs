// comprimir = volver a dibujar cada pagina como jpg mas liviano
// ojo que el texto deja de ser seleccionable, queda como imagen
// cada hoja sale con su mismo tamano y orientacion, carta, oficio o horizontal
Object.assign(app, {
    NIVELES_COMPRESION: {
        low:    { scale: 0.8, q: 0.35 },
        medium: { scale: 1.2, q: 0.70 },
        high:   { scale: 1.8, q: 0.90 },
    },

    initCompress() {
        document.getElementById('compress-input').addEventListener('change', async (e) => {
            const file = this.getFiles(e)?.[0];
            if (!file) return;

            const loader = document.getElementById('compress-loader');
            const status = document.getElementById('compress-status');
            const level = document.querySelector('input[name="compressionLevel"]:checked').value;
            const cfg = this.NIVELES_COMPRESION[level];

            loader.style.display = 'block';
            status.style.color = '';
            status.innerText = 'Optimizando... no cierres la pestaña.';

            try {
                const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
                let doc = null;

                for (let i = 1; i <= pdf.numPages; i++) {
                    this.progress('compress-pf', 'compress-pw', Math.round(i / pdf.numPages * 100));
                    status.innerText = `Procesando página ${i} de ${pdf.numPages}...`;
                    const page = await pdf.getPage(i);

                    // tamano real de la hoja en puntos, ya con el giro que traiga
                    const real = page.getViewport({ scale: 1 });
                    const W = real.width;
                    const H = real.height;
                    const orient = W > H ? 'l' : 'p';

                    const vp = page.getViewport({ scale: cfg.scale });
                    const canvas = document.createElement('canvas');
                    canvas.width = Math.round(vp.width);
                    canvas.height = Math.round(vp.height);
                    const ctx = canvas.getContext('2d');
                    // fondo blanco, si no las hojas transparentes salen negras en jpg
                    ctx.fillStyle = '#fff';
                    ctx.fillRect(0, 0, canvas.width, canvas.height);
                    await page.render({ canvasContext: ctx, viewport: vp }).promise;
                    const img = canvas.toDataURL('image/jpeg', cfg.q);

                    if (!doc) doc = new window.jspdf.jsPDF({ orientation: orient, unit: 'pt', format: [W, H] });
                    else doc.addPage([W, H], orient);
                    doc.addImage(img, 'JPEG', 0, 0, W, H);

                    // si no se suelta el canvas con pdfs de muchas paginas se acaba la memoria
                    canvas.width = 0; canvas.height = 0;
                    page.cleanup();
                    await new Promise(r => requestAnimationFrame(r));
                }

                const salida = doc.output('blob');
                if (salida.size >= file.size) {
                    // si el pdf ya venia liviano el comprimido pesa mas, mejor se queda el original
                    this.download(file, `optimizado_${file.name}`);
                    status.innerText = `Este PDF ya estaba liviano (${this.formatSize(file.size)}). Comprimido pesaba más, así que se descargó el original.`;
                    this.toast('Ya estaba liviano, se descargó el original', 'info');
                } else {
                    this.download(salida, `optimizado_${file.name}`);
                    const ahorro = Math.round((1 - salida.size / file.size) * 100);
                    status.innerText = `¡Listo! Pasó de ${this.formatSize(file.size)} a ${this.formatSize(salida.size)}, ${ahorro}% menos.`;
                    this.toast('PDF comprimido ✓');
                }
            } catch (err) {
                console.error(err);
                status.style.color = '#E5322D';
                status.innerText = err?.name === 'PasswordException'
                    ? 'El PDF tiene contraseña.'
                    : 'Error al procesar el documento.';
                this.toast('Error al comprimir', 'error');
            } finally {
                loader.style.display = 'none';
                e.target.value = '';
            }
        });
    },
});

app.inits.push(app.initCompress);
