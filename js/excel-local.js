// pdf a excel sin internet y sin api
Object.assign(app, {
    excelMode: 'local',

    setExcelMode(modo) {
        this.excelMode = modo;
        document.querySelectorAll('[data-excel-mode]').forEach(b => b.classList.toggle('active-view', b.dataset.excelMode === modo));
        document.getElementById('excel-api-info').classList.toggle('hidden', modo !== 'api');
        document.getElementById('excel-local-info').classList.toggle('hidden', modo !== 'local');
        if (modo === 'api') this.checkCredits();
    },

    async excelLocal(file) {
        const loader = document.getElementById('excel-loader');
        const status = document.getElementById('excel-status');
        loader.style.display = 'block';
        status.style.color = '';
        status.innerText = 'Leyendo el PDF...';
        try {
            const { hojas, conOcr } = await this.leerHojas(file, this.avisoHojas('excel-pf', 'excel-pw', status));
            const juntar = document.getElementById('excel-juntar').checked;
            const libro = Rejilla.libro(Acomodo.comunes(hojas), { juntar });
            this.progress('excel-pf', 'excel-pw', 100);
            this.download(await XlsxXml.crear(libro), file.name.replace(/\.pdf$/i, '') + '.xlsx');
            status.innerText = this.avisoOcr(hojas, conOcr);
            this.toast('PDF convertido a Excel ✓');
        } catch (err) {
            this.errorConversion('excel', err);
        } finally {
            loader.style.display = 'none';
            this._ocrAvance = null;
        }
    },
});
