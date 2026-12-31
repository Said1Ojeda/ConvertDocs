// lo que hace falta saber de las letras para que el word salga igual
// que nombre tienen en windows, cuanto mide un renglon y cuanto mide cada letra
const Fuentes = {
    // alto del renglon y lo que sube arriba de la linea, en proporcion al tamano
    MEDIDAS: {
        'Arial': [1.149, 0.905], 'Times New Roman': [1.149, 0.891], 'Calibri': [1.2207, 0.952], 'Calibri Light': [1.2207, 0.952],
        'Cambria': [1.172, 0.95], 'Courier New': [1.133, 0.833], 'Verdana': [1.215, 1.005], 'Tahoma': [1.207, 1.0],
        'Georgia': [1.136, 0.917], 'Trebuchet MS': [1.161, 0.939], 'Segoe UI': [1.33, 1.079], 'Arial Narrow': [1.148, 0.936],
        'Century Gothic': [1.226, 1.006], 'Garamond': [1.125, 0.862], 'Consolas': [1.172, 0.884], 'Candara': [1.2207, 0.952],
        'Comic Sans MS': [1.394, 1.102], 'Impact': [1.22, 1.009], 'Symbol': [1.225, 1.005], 'Wingdings': [1.11, 0.898],
    },

    // como se llaman adentro del pdf y como se llaman en word
    // liberation, carlito y caladea son las gemelas libres de arial, calibri y cambria
    NOMBRES: [
        [/^(arial|helvetica|liberationsans|nimbussan|arimo|freesans|texgyreheros|albany)(narrow|condensed|nl-?narrow)/, 'Arial Narrow'],
        [/^(arialblack)/, 'Arial Black'],
        [/^(arial|helvetica|liberationsans|nimbussan|arimo|freesans|texgyreheros|albany|sansserif)/, 'Arial'],
        [/^(timesnewroman|times|liberationserif|nimbusrom|tinos|freeserif|texgyretermes|thorndale)/, 'Times New Roman'],
        [/^(couriernew|courier|liberationmono|nimbusmon|cousine|freemono|texgyrecursor|cumberland)/, 'Courier New'],
        [/^calibrilight/, 'Calibri Light'], [/^(calibri|carlito)/, 'Calibri'], [/^cambriamath/, 'Cambria Math'], [/^(cambria|caladea)/, 'Cambria'],
        [/^(verdana|dejavusans|bitstreamvera)/, 'Verdana'], [/^tahoma/, 'Tahoma'], [/^(georgia|gelasio)/, 'Georgia'],
        [/^trebuchet/, 'Trebuchet MS'], [/^segoeui/, 'Segoe UI'], [/^(centurygothic|avantgarde|texgyreadventor|urwgothic)/, 'Century Gothic'],
        [/^(garamond|ebgaramond|agaramond)/, 'Garamond'], [/^(bookantiqua|palatino|texgyrepagella|urwpalladio)/, 'Book Antiqua'],
        [/^(bookman|texgyrebonum|urwbookman)/, 'Bookman Old Style'], [/^(centuryschool|newcentury|texgyreschola)/, 'Century Schoolbook'],
        [/^(symbol|opensymbol|starsymbol|standardsymbols)/, 'Symbol'], [/^wingdings/, 'Wingdings'], [/^consolas/, 'Consolas'], [/^candara/, 'Candara'], [/^comicsans/, 'Comic Sans MS'],
        [/^gillsans/, 'Gill Sans MT'], [/^franklingothic/, 'Franklin Gothic Book'], [/^aptos/, 'Aptos'], [/^impact/, 'Impact'],
    ],

    LETRAS: ' !"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~áéíóúüñÁÉÍÓÚÜÑ¿¡°ºª–—“”‘’•€',
    // ancho de cada letra en milesimas, normal y negrita
    ANCHOS: {
        'Arial': ['278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584 556 556 278 556 556 556 556 667 667 278 778 722 722 722 611 333 400 365 370 556 1000 333 333 222 222 350 556',
            '278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584 556 556 278 611 611 611 611 722 667 278 778 722 722 722 611 333 400 365 370 556 1000 500 500 278 278 350 556'],
        'Times New Roman': ['250 333 408 500 500 833 778 180 333 333 500 564 250 333 250 278 500 500 500 500 500 500 500 500 500 500 278 278 564 564 564 444 921 722 667 667 722 611 556 722 722 333 389 722 611 889 722 722 556 722 667 556 611 722 722 944 722 722 611 333 278 333 469 500 333 444 500 444 500 444 333 500 500 278 278 500 278 778 500 500 500 500 333 389 278 500 500 722 500 500 444 480 200 480 541 444 444 278 500 500 500 500 722 611 333 722 722 722 722 444 333 400 310 276 500 1000 444 444 333 333 350 500',
            '250 333 555 500 500 1000 833 278 333 333 500 570 250 333 250 278 500 500 500 500 500 500 500 500 500 500 333 333 570 570 570 500 930 722 667 722 722 667 611 778 778 389 500 778 667 944 722 778 611 778 722 556 667 722 722 1000 722 722 667 333 278 333 581 500 333 500 556 444 556 444 333 500 556 278 333 556 278 833 556 500 556 556 444 389 333 556 500 722 500 500 444 394 220 394 520 500 444 278 500 556 556 556 722 667 389 778 722 722 722 500 333 400 330 300 500 1000 500 500 333 333 350 500'],
        'Calibri': ['226 326 401 498 507 715 682 221 303 303 498 498 250 306 252 386 507 507 507 507 507 507 507 507 507 507 268 268 498 498 498 463 894 579 544 533 615 488 459 631 623 252 319 520 420 855 646 662 517 673 543 459 487 642 567 890 519 487 468 307 386 307 498 498 291 479 525 423 525 498 305 471 525 229 239 455 229 799 525 527 525 525 349 391 335 525 452 715 433 453 395 314 460 314 498 479 498 229 527 525 525 525 579 488 252 662 642 642 646 463 326 339 422 402 498 905 418 418 250 250 498 507',
            '226 326 438 498 507 729 705 233 312 312 498 498 258 306 267 430 507 507 507 507 507 507 507 507 507 507 276 276 498 498 498 463 898 606 561 529 630 488 459 637 631 267 331 547 423 874 659 676 532 686 563 473 495 653 591 906 551 520 478 325 430 325 498 498 300 494 537 418 537 503 316 474 537 246 255 480 246 813 537 538 537 537 355 399 347 537 473 745 459 474 397 344 475 344 498 494 503 246 538 537 537 537 606 488 267 676 653 653 659 463 326 342 435 416 498 905 435 435 258 258 498 507'],
        'Cambria': ['220 286 393 619 506 890 687 237 382 382 427 554 205 332 205 490 554 554 554 554 554 554 554 554 554 554 264 264 554 554 554 422 885 623 611 562 662 575 537 611 687 324 307 629 537 815 681 653 568 653 621 496 593 648 604 921 571 570 538 350 490 350 554 371 285 488 547 441 555 488 303 494 552 278 266 524 271 832 558 531 556 547 414 430 338 552 504 774 483 504 455 387 316 387 712 488 488 278 531 552 552 558 623 575 324 653 648 648 681 422 286 375 428 417 500 1000 375 375 221 221 443 628',
            '220 335 422 618 543 976 740 251 408 408 453 592 232 337 232 505 592 592 592 592 592 592 592 592 592 592 280 280 592 592 592 452 921 652 651 573 705 578 551 646 722 350 341 682 551 846 679 695 614 695 662 513 639 676 634 961 619 604 566 368 505 368 592 371 285 535 591 469 597 531 326 520 597 314 302 592 308 890 604 569 597 591 461 459 365 597 531 798 525 531 479 393 320 393 592 535 531 314 569 597 597 604 652 578 350 695 676 676 679 452 335 378 436 420 500 1000 398 398 235 235 443 640'],
        'Arial Narrow': ['228 228 291 456 456 729 547 157 273 273 319 479 228 273 228 228 456 456 456 456 456 456 456 456 456 456 228 228 479 479 479 456 832 547 547 592 592 547 501 638 592 228 410 547 456 683 592 638 547 638 592 547 501 592 547 774 547 547 501 228 228 228 385 456 273 456 456 410 456 456 228 456 456 182 182 410 182 683 456 456 456 456 273 410 228 456 410 592 410 410 410 274 213 274 479 456 456 228 456 456 456 456 547 547 228 638 592 592 592 501 273 400 299 303 456 820 273 273 182 182 287 456',
            '228 273 389 456 456 729 592 195 273 273 319 479 228 273 228 228 456 456 456 456 456 456 456 456 456 456 273 273 479 479 479 501 800 592 592 592 592 547 501 638 592 228 456 592 501 683 592 638 547 638 592 547 501 592 547 774 547 547 501 273 228 273 479 456 273 456 501 456 501 456 273 501 501 228 228 456 228 729 501 501 501 501 319 456 273 501 456 638 456 456 410 319 230 319 479 456 456 228 501 501 501 501 592 547 228 638 592 592 592 501 273 400 299 303 456 820 410 410 228 228 287 456'],
        'Courier New': ['600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600',
            '600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600 600'],
        'Century Gothic': ['277 295 309 554 554 775 757 198 368 368 430 720 277 332 277 513 554 554 554 554 554 554 554 554 554 554 277 277 730 720 730 591 867 740 574 813 744 536 485 872 683 226 482 591 462 919 740 869 592 871 607 498 426 655 702 960 609 592 480 348 513 348 606 500 375 683 682 647 685 650 314 673 610 200 203 502 200 938 610 655 682 682 301 388 339 608 554 831 480 536 425 368 234 368 606 683 650 200 655 608 608 610 740 536 226 869 655 655 740 591 295 400 369 369 500 1000 502 484 351 351 520 554',
            '280 280 360 560 560 860 680 220 424 424 492 720 280 420 280 570 560 560 560 560 560 560 560 560 560 560 280 280 735 720 735 560 740 740 580 780 700 520 480 840 680 280 480 620 440 900 740 840 560 840 580 520 420 640 700 900 680 620 500 404 570 404 600 500 420 660 660 640 660 640 280 660 600 240 260 580 240 940 600 640 660 660 320 440 300 600 560 800 560 580 460 424 288 424 600 660 640 240 640 600 600 600 740 520 280 840 640 640 740 560 280 400 360 360 500 1000 480 480 280 280 580 560'],
        'Georgia': ['241 331 412 643 610 817 710 215 375 375 472 643 270 374 270 469 614 430 559 552 565 528 566 502 596 566 312 312 643 643 643 479 929 671 654 642 749 653 599 725 815 390 518 694 604 927 767 744 610 744 702 561 619 756 667 976 710 615 602 375 469 375 643 643 500 504 560 454 574 483 325 509 582 293 292 536 286 881 591 539 571 560 410 432 345 575 497 737 505 492 444 430 375 430 643 504 483 293 539 575 575 591 671 653 390 744 756 756 767 479 331 419 500 500 643 857 410 410 227 227 393 642',
            '254 376 510 703 641 879 799 269 447 447 482 703 328 379 328 472 701 490 626 625 649 599 648 554 676 648 367 367 703 703 703 548 967 758 757 715 834 721 671 807 913 446 595 817 686 1023 839 820 701 820 797 649 684 833 762 1126 809 732 689 447 472 447 703 703 500 596 646 531 663 572 393 577 680 354 346 632 344 1016 690 636 658 648 520 513 397 677 567 863 588 562 525 500 388 500 703 596 572 354 636 677 677 690 758 721 446 820 833 833 839 548 376 420 552 552 703 928 519 519 269 269 438 715'],
    },

    // las que ya vienen con windows y office, esas se dejan con su nombre
    OFFICE: new Set(['Arial Black', 'Calibri Light', 'Cambria Math', 'Verdana', 'Tahoma', 'Trebuchet MS', 'Segoe UI', 'Garamond', 'Book Antiqua', 'Bookman Old Style',
        'Century Schoolbook', 'Century', 'Symbol', 'Wingdings', 'Webdings', 'Consolas', 'Candara', 'Corbel', 'Constantia', 'Comic Sans MS', 'Gill Sans MT', 'Franklin Gothic Book',
        'Aptos', 'Impact', 'Perpetua', 'Rockwell', 'Tw Cen MT', 'Palatino Linotype', 'Lucida Sans', 'Lucida Sans Unicode', 'Lucida Console', 'Bodoni MT', 'Footlight MT Light', 'Sylfaen', 'Bahnschrift']),

    vistas: new Map(),
    _hay: new Map(),
    // para saber si esta en esta compu se mide contra dos letras distintas
    instalada(familia) {
        if (typeof document === 'undefined') return false;
        if (this._hay.has(familia)) return this._hay.get(familia);
        const x = document.createElement('canvas').getContext('2d'), t = 'mmmwwwiilñ0123WQ';
        const mide = f => { x.font = `40px ${f}`; return x.measureText(t).width; };
        const si = ['monospace', 'serif', 'sans-serif'].filter(r => Math.abs(mide(`"${familia.replace(/"/g, '')}", ${r}`) - mide(r)) > 0.5).length >= 2;
        this._hay.set(familia, si);
        return si;
    },

    // hay pdfs que dicen que la fi pegada es una i sola, se nota porque mide de mas
    PEGADAS: { i: 'fi', l: 'fl', h: 'Th' },
    ligaduras(letras) {
        const minimo = new Map();
        letras.forEach(l => {
            if (!this.PEGADAS[l.t] || !l.fuente || l.fijo) return;
            const w = (l.x1 - l.x) / l.tam, k = minimo.get(l.fuente) || minimo.set(l.fuente, {}).get(l.fuente);
            k[l.t] = Math.min(k[l.t] || 9, w);
        });
        letras.forEach(l => {
            const k = this.PEGADAS[l.t] && minimo.get(l.fuente);
            if (!k) return;
            const w = (l.x1 - l.x) / l.tam, f = this.traducir(l.fuente);
            const sola = Math.min(k[l.t], this.ancho(l.t, f.familia, f.negrita) || 9);
            if (w > sola * 1.6 && w > sola + 0.18 && w < 1.3) l.t = this.PEGADAS[l.t];
        });
    },

    // si la letra del pdf no la tiene nadie se usa la mas parecida
    // y se le suma o quita un pelito entre letra y letra para que mida lo mismo
    ajustar(letras) {
        const porFuente = new Map();
        letras.forEach(l => {
            if (l.espacio || l.fijo || !l.fuente) return;
            if (!porFuente.has(l.fuente)) porFuente.set(l.fuente, []);
            const v = porFuente.get(l.fuente);
            if (v.length < 1500) v.push(l);
        });
        porFuente.forEach((ls, fuente) => {
            const f = this.traducir(fuente);
            if (f.segura === undefined) f.segura = !!this.ANCHOS[f.familia] || !this.soloSeguras && (this.OFFICE.has(f.familia) || this.instalada(f.familia)) || /^(Symbol|Wingdings|Webdings)$/.test(f.familia);
            if (f.segura || f.muestra >= 200 || f.muestra >= ls.length) return;
            const grupo = fuente.fallbackName === 'monospace' ? ['Courier New'] : fuente.fallbackName === 'serif' ? ['Times New Roman', 'Cambria', 'Georgia'] : ['Arial', 'Calibri', 'Arial Narrow', 'Century Gothic'];
            let mejor = null;
            grupo.forEach(c => {
                const difs = [];
                ls.forEach(l => { const w = this.ancho(l.t, c, f.negrita); if (w !== null) difs.push((l.x1 - l.x) / l.tam - w); });
                if (difs.length < Math.min(5, ls.length)) return;
                const aire = difs.reduce((a, b) => a + b, 0) / difs.length;
                const error = Math.sqrt(difs.reduce((a, b) => a + (b - aire) ** 2, 0) / difs.length) + Math.abs(aire) * 1.2;
                if (!mejor || error < mejor.error) mejor = { familia: c, aire, error };
            });
            f.muestra = ls.length;
            if (mejor) f.parecida = { familia: mejor.familia, aire: Math.max(-0.08, Math.min(0.12, mejor.aire)) };
        });
    },

    // del nombre del pdf a familia, negrita y cursiva
    traducir(fuente) {
        const crudo = (fuente && fuente.name) || '';
        const clave = crudo + (fuente && fuente.bold ? 1 : 0) + (fuente && fuente.italic ? 1 : 0) + (fuente && fuente.fallbackName);
        if (this.vistas.has(clave)) return this.vistas.get(clave);
        const sinSubset = crudo.replace(/^[A-Z]{6}\+/, '').replace(/^\*/, '');
        const negrita = /bold|black|heavy|semibold|demi(?!light)|,b/i.test(sinSubset.replace(/arial-?black/i, '')) || !!(fuente && (fuente.bold || fuente.black) && !/arial-?black/i.test(sinSubset));
        const cursiva = /italic|oblique|slanted|inclined/i.test(sinSubset) || /-(It|BdIt|BoldIt|Ital)$/.test(sinSubset) || !!(fuente && fuente.italic);
        const plano = sinSubset.toLowerCase().replace(/[^a-z0-9]/g, '');
        const hallada = this.NOMBRES.find(([re]) => re.test(plano));
        let familia = hallada && hallada[1];
        if (!familia) {
            // las de tex no existen en word, lo mas parecido es times
            const tex = /^(cm|sf|ec|lm|tt|pl)(r|b|t|m|s|bx|ti|sl|csc|ss|roman)\w*\d+$/i.test(sinSubset) || /^lmroman/i.test(plano);
            const nombre = sinSubset.split(/[-,]/)[0].replace(/(PS|MT|PSMT|OT|LT)$/g, '')
                .replace(/(Bold|Italic|Oblique|Regular|Roman|Light|Medium|SemiBold|Black|Book)+$/i, '')
                .replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').trim();
            const generica = !nombre || nombre.length < 3 || /^(f|t|tt|font|c\d*_|cid)\W?\d+/i.test(nombre) || /^[A-Z]?\d+$/.test(nombre);
            const respaldo = fuente && fuente.fallbackName === 'serif' ? 'Times New Roman' : fuente && fuente.fallbackName === 'monospace' ? 'Courier New' : 'Arial';
            familia = tex ? (/^(cm|sf|ec|lm)?(ss|tt)/i.test(sinSubset) ? 'Arial' : 'Times New Roman') : generica ? respaldo : nombre;
        }
        const r = { familia, negrita, cursiva };
        this.vistas.set(clave, r);
        return r;
    },

    // alto de renglon sencillo y subida, null si no se conoce la fuente
    medida(familia) { return this.MEDIDAS[familia] || null; },

    // las que no estan en la tabla se miden con la que tenga instalada esta compu
    medirla(familia) {
        if (this._tablas[familia] !== undefined) return this._tablas[familia];
        this._tablas[familia] = null;
        if (this.instalada(familia)) {
            const x = document.createElement('canvas').getContext('2d');
            this._tablas[familia] = ['normal', 'bold'].map(p => { x.font = `${p} 200px "${familia}"`; return [...this.LETRAS].map(c => x.measureText(c).width * 5); });
            x.font = `200px "${familia}"`;
            this.ALTAS[familia] = [...'dHx'].map(c => x.measureText(c).actualBoundingBoxAscent / 200);
        }
        return this._tablas[familia];
    },

    // alto de las letras con palo como la d, de las mayusculas y de las bajitas como la x
    ALTAS: {
        'Arial': [0.722, 0.705, 0.524], 'Times New Roman': [0.69, 0.66, 0.456], 'Calibri': [0.692, 0.643, 0.474], 'Cambria': [0.698, 0.668, 0.468], 'Georgia': [0.758, 0.692, 0.484],
        'Century Gothic': [0.738, 0.725, 0.545], 'Arial Narrow': [0.722, 0.705, 0.524], 'Courier New': [0.65, 0.6, 0.45],
    },
    // cuanto deberia medir de alto la caja de una palabra, null si no se puede saber
    alto(texto, familia) {
        const a = this.ALTAS[familia];
        if (!a || /[gjpqyQ,;()ÁÉÍÓÚÑÜáéíóúüñ$/\\@\[\]{}|]/.test(texto)) return null;
        return /[bdfhkl]/.test(texto) ? a[0] : /[A-Z0-9]/.test(texto) ? a[1] : /^[acemnorsuvwxz]+$/.test(texto) ? a[2] : null;
    },

    _indice: null,
    // cuanto mide una palabra a tamano 1, null si trae letras raras
    ancho(texto, familia, negrita) {
        if (!this._indice) {
            this._indice = new Map([...this.LETRAS].map((c, i) => [c, i]));
            this._tablas = {};
            for (const [f, dos] of Object.entries(this.ANCHOS)) this._tablas[f] = dos.map(s => s.split(' ').map(Number));
        }
        const t = this._tablas[familia] || this.medirla(familia);
        if (!t) return null;
        let n = 0;
        for (const c of texto) {
            const i = this._indice.get(c);
            if (i === undefined) return null;
            n += t[negrita ? 1 : 0][i];
        }
        return n / 1000;
    },

    // letras de symbol y wingdings que se usan como vinetas
    VINETAS: { '\uF0B7': '\u2022', '\uF0A7': '\u25AA', '\uF0D8': '\u27A2', '\uF0FC': '\u2713', '\uF0A8': '\u25FB', '\uF06E': '\u25A0', '\uF06C': '\u25CF', '\uF076': '\u2756', '\uF0E0': '\u2192', '\uF02D': '\u2212', '\uF0A3': '\u2264', '\uF0B3': '\u2265' },
    // word dibuja estas con su propia fuente, asi la vineta sale del mismo tamano
    simbolo(c, familia) {
        if (familia !== 'Symbol' && familia !== 'Wingdings') return null;
        if (/[\uF000-\uF0FF]/.test(c)) return c.charCodeAt(0).toString(16).toUpperCase();
        const par = familia === 'Symbol' && c === '\u2022' ? 'F0B7' : familia === 'Wingdings' && c === '\u25AA' ? 'F0A7' : null;
        return par || (familia === 'Wingdings' ? (Object.entries(this.VINETAS).find(([, v]) => v === c) || [])[0]?.charCodeAt(0).toString(16).toUpperCase() : null);
    },

    limpiar(t) {
        const v = this.VINETAS[t];
        if (v) return v;
        // las ligaduras como fi vienen en una sola letra
        return /[\uFB00-\uFB06\u00A0\u00AD]/.test(t) ? t.replace(/\u00AD/g, '-').normalize('NFKC') : t;
    },
};
if (typeof module !== 'undefined') module.exports = Fuentes;
