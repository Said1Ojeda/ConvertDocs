# ConvertDocs

Herramientas para PDFs que corren en el navegador. Las hice porque en la oficina siempre había que andar subiendo documentos a páginas de internet para unirlos, comprimirlos o pasarlos a Word, y no todos esos documentos deberían salir de la compu.

Casi todo funciona **sin internet**: el procesamiento pasa en el navegador y los archivos no se suben a ningún lado.

**Úsalo aquí:** https://said1ojeda.github.io/ConvertDocs/

Gratis, sin registrarse y sin límite de archivos. Como todo corre en tu navegador, ni yo ni nadie ve lo que conviertes.

![Inicio](docs/inicio.png)

## Qué hace

| Herramienta | Sin internet | Cómo |
|---|---|---|
| Comprimir PDF | Sí | Vuelve a dibujar cada página como imagen más liviana. Tiene tres niveles y cada hoja conserva su tamaño y orientación. |
| PDF a Word | Sí | Deja el Word como la hoja original, con su letra, tamaños, colores, tablas, imágenes, encabezados y pies. Los escaneados los lee con OCR. |
| PDF a Word, solo texto | Sí | Saca el texto corrido, sin formato. |
| PDF a Excel | Sí | Saca las tablas con sus celdas combinadas, bordes y colores. Los números, montos, porcentajes y fechas quedan como valores. |
| PDF a Word y Excel con ConvertAPI | No | Queda como otra opción para quien tenga clave. |
| Unir PDF | Sí | Se arrastran las miniaturas para escoger el orden. |
| Insertar páginas | Sí | Mete un PDF en medio de otro, después de la página que se escoja. |
| Editar / separar PDF | Sí | Se escogen las páginas que se quedan o las que se van, se giran, se ponen en vertical u horizontal y se cambian de orden. |
| Foliar PDF | Sí | Le pone número a cada hoja donde se escoja y puede sacar el reporte de foliación. |
| JPG / PNG a PDF | Sí | Cada imagen queda como una página. |

### Editar PDF

- Cada página se gira con las flechas de su tarjeta, o se gira toda la selección de un solo.
- Los botones Vertical y Horizontal acomodan solas las hojas que estén al revés de lo que se pide.
- Las páginas se arrastran para cambiarlas de orden.
- Se pueden escoger por rango, por ejemplo `1-3, 5, 8-10`.
- La lupa abre la página en grande y ahí también se puede girar.
- Guardar todo descarga el PDF completo con los giros y el orden nuevo.

### Insertar páginas

- Se sube el documento principal y el PDF que va en medio.
- Se escribe después de qué página van y todas entran juntas ahí.
- Se puede meter el PDF completo o solo algunas páginas, por ejemplo `1-2` o `3, 1` para cambiarles el orden.
- La vista previa enseña cómo queda el documento y qué número le toca a cada página.
- Cualquier página se puede arrastrar a otro lugar con el mouse. En el cel se deja presionada un momento y luego se arrastra, y si se lleva hasta arriba o abajo la pantalla se mueve sola.
- Cada página también tiene flechitas para moverla un lugar, y "Deshacer movimientos" regresa todo al orden original.
- Con "Insertar otro en este" el resultado pasa a ser el principal, para meterle más cosas en otras partes.
- El documento principal no se arma de nuevo, solo se le agregan las páginas, así que no pierde sus marcadores.

### Foliar PDF

- Se escoge el primer número y en qué página empieza y termina, por si la carátula no lleva.
- El número puede ir en seis posiciones, y si ahí estorba se arrastra en la vista previa a donde quede mejor.
- Sale como `7`, `0007`, `7 (siete)`, `Folio 7` o `Página 7 de 20`, en cuatro tamaños y en negro, azul o rojo.
- Se puede numerar de la última página a la primera, para expedientes que se folian de atrás para adelante.
- Si se escaneó por los dos lados, se puede numerar solo el frente de cada hoja.
- Se pueden dejar páginas sin número, por ejemplo `5, 8-10`.
- Al final se le puede agregar una hoja con el reporte: primer y último folio, total, páginas sin número y espacio para la firma.
- Si el expediente viene en varios PDFs, al terminar uno se puede seguir la numeración en el otro.
- Si el PDF trae firma electrónica avisa antes, porque al escribirle encima la firma deja de ser válida.
- Tiene la opción de ponerle fondo blanco al número para que se lea bien en hojas escaneadas.
- La vista previa enseña cómo queda cada página antes de descargar.
- El número sale derecho aunque la hoja venga girada, y el PDF no pierde sus marcadores.

### Comprimir PDF

- Cada hoja sale con su mismo tamaño, sea carta, oficio u horizontal.
- Si el PDF ya venía liviano y comprimido pesaría más, se descarga el original.

### PDF a Word

![PDF a Word](docs/pdf-a-word.png)

Es la opción **Igual al PDF**. Si el PDF trae texto no se adivina nada, se lee por dentro qué letra, tamaño, color y posición tiene cada cosa:

- El tipo de letra sale con su nombre. Si es una que no trae Windows ni Office y tampoco está instalada, se usa la más parecida y se ajusta el espacio entre letras para que mida lo mismo.
- Los renglones se cortan en el mismo lugar, con su alineación, sangrías, interlineado y espacio entre párrafos.
- Las tablas llevan sus celdas combinadas, bordes, colores de fondo y el alto de cada fila. También las que solo traen rayas horizontales o ninguna.
- Los textos en columnas, los índices con puntitos, las notas en superíndice, los subrayados y las viñetas se respetan.
- Lo que se repite arriba y abajo de cada hoja queda como encabezado y pie de página de Word, y el número de página se cuenta solo.
- Los logos, fotos, gráficas y membretes van en su lugar.

Si la hoja es escaneada:

- Se endereza, se lee con OCR en español a 300 puntos y pasa por el mismo acomodo.
- El tipo de letra se reconoce comparando lo que mide cada palabra contra las letras más usadas.
- Las firmas, sellos y logos se recortan y se pegan en su lugar.
- Los números de las tablas que se leen con duda se vuelven a leer, y al final se avisa cuáles hay que revisar.
- Si una celda de plano no se pudo leer va el pedazo original como imagen, para que el dato no se pierda.

La opción **Solo texto** saca el texto corrido, sin tablas ni formato.

Lo que todavía no hace:

- Los PDF con un diseño muy cargado, como revistas o folletos, no siempre quedan calcados.
- El texto en curva o girado que no está en una tabla sale como imagen.
- En un escaneado no se distinguen las cursivas.
- El OCR se puede equivocar, sobre todo con letra muy chica o copias borrosas. Los números siempre hay que revisarlos contra el original.

La primera vez que se usa el OCR tarda unos segundos más, porque tiene que cargar el motor y el modelo de español (unos 5 MB).

### PDF a Excel

- Cada tabla queda en su cuadrícula, con celdas combinadas, bordes, colores y tipo de letra.
- `Q 1,234.50`, `12.5%`, `(350.00)` y `30/12/2026` quedan como números y fechas con ese mismo formato, listos para sumar u ordenar.
- Los DPI, NIT, teléfonos y códigos como `0045` se quedan como texto para no perder ceros ni dígitos.
- Si una tabla sigue en varias páginas se junta en una sola hoja y el título repetido solo va una vez. Se puede quitar esa opción para tener una hoja por página.
- También sirve con escaneados.

## Cómo correrlo

Si solo lo quieres usar, entra al enlace de arriba. Si lo quieres tener en tu compu o en el servidor de tu oficina:

Tiene que abrirse desde un servidor, no con doble clic al `index.html`, porque el OCR corre en un Web Worker y el navegador no los deja correr desde `file://`.

**Con XAMPP**

1. Copia la carpeta a `C:\xampp\htdocs\convertdocs`.
2. Abre `http://localhost/convertdocs`.

**En un servidor sin internet**

Se copia la carpeta tal cual. Todas las librerías vienen en `vendor/`, así que no pide nada de afuera.

**Para probar rápido**

```bash
python -m http.server 8000
```

## Clave de ConvertAPI

Es opcional. Solo hace falta si se quiere usar ConvertAPI en lugar de la conversión del navegador.

- Se pone desde el engrane de arriba y se guarda en el navegador.
- Si quieres que ya venga puesta en un servidor, copia `config.example.js` como `config.local.js` y pon la clave ahí. Ese archivo está en el `.gitignore`.

La clave nunca va en el código.

## Cómo está armado

```
index.html          todas las pantallas
css/
  estilos.css       estilos propios
  tailwind.css      tailwind ya generado
js/
  app.js            navegación, toasts, clave de la API
  comprimir.js
  convertapi.js     pdf a word y excel con la API
  hojas.js          lee el pdf hoja por hoja para word y excel
  lector.js         saca letras, rayas e imágenes de un pdf con texto
  escaneo.js        lo mismo pero de una hoja escaneada, con ocr
  ocr-worker.js     el ocr, corre aparte para no congelar la página
  maqueta.js        busca logos y firmas en una hoja escaneada
  tablas.js         busca las rayas de las tablas en una hoja escaneada
  fuentes.js        nombres y medidas de los tipos de letra
  acomodo.js        arma renglones, tablas, encabezados y pies
  parrafos.js       arma párrafos, columnas y alineación
  word-formato.js   pdf a word
  word-xml.js       escribe el .docx
  word-local.js     pdf a word, solo texto
  docx.js           el .docx de solo texto
  excel-local.js    pdf a excel
  rejilla.js        acomoda todo en filas y columnas y reconoce los números
  xlsx-xml.js       escribe el .xlsx
  zip.js            los .docx y .xlsx son un zip
  unir.js
  separar.js
  insertar.js       meter un pdf en medio de otro
  foliar.js         numerar las hojas
  imagenes.js
vendor/             librerías locales
```

Cada herramienta se registra sola en `app` con `Object.assign`, así que para agregar una nueva basta con un archivo en `js/` y su `<script>` en el `index.html`.

### Si cambias clases de Tailwind

El CSS ya va generado. Si agregas clases nuevas en el HTML o en los JS, hay que regenerarlo:

```bash
npx tailwindcss -i css/tailwind.src.css -o css/tailwind.css --minify
```

## Librerías

Todas van en `vendor/` para que funcione sin conexión.

- [pdf.js](https://github.com/mozilla/pdf.js) 3.11.174, para leer y dibujar PDFs
- [pdf-lib](https://github.com/Hopding/pdf-lib), para unir, separar y crear PDFs
- [jsPDF](https://github.com/parallax/jsPDF) 2.5.1, para comprimir
- [tesseract.js-core](https://github.com/naptha/tesseract.js-core) y el modelo `spa` de [tessdata](https://github.com/naptha/tessdata), para el OCR
- [Tailwind CSS](https://tailwindcss.com), [Font Awesome](https://fontawesome.com) y [Animate.css](https://animate.style)

Cada librería conserva su propia licencia (pdf.js y tesseract son Apache 2.0, las demás MIT, Font Awesome Free con la suya).

## Licencia

MIT. Lo puedes usar, copiar y modificar, también en tu trabajo. Solo deja el aviso de la licencia. Ver [LICENSE](LICENSE).

Si te sirvió o le encontraste un fallo, abre un issue.

---

Hecho por [Said Ojeda](https://github.com/Said1Ojeda).
