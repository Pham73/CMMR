
'use strict';

// ======================================================
// CMMR - ESTADÍSTICAS DE SERVICIOS POR TS
// Reporte mensual: columnas por día
// Acumulado anual: columnas por mes
// ======================================================

// 1. CONEXIÓN SUPABASE

const SUPABASE_URL =
    'https://quqpxsxwieqievqkccpn.supabase.co';

const SUPABASE_PUBLIC_KEY =
    'sb_publishable_ClvmTbRa6ursKGP0tnYgpw_9V9fe-nB';

const db = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_PUBLIC_KEY
);

// 2. CONFIGURACIÓN

const $ = id => document.getElementById(id);

const MESES = [
    'Enero', 'Febrero', 'Marzo', 'Abril',
    'Mayo', 'Junio', 'Julio', 'Agosto',
    'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

const HOY = new Date();

function normalizar(valor) {
    return String(valor ?? '')
        .trim()
        .toUpperCase()
        .replace(/[\s_-]+/g, '');
}

function escapar(valor) {
    return String(valor ?? '').replace(
        /[&<>"']/g,
        c => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        }[c])
    );
}

function mostrarEstado(mensaje, tipo = 'secondary') {
    const elemento = $('estado');

    elemento.className = 'alert alert-' + tipo;
    elemento.textContent = mensaje;
}

function numeroTS(ts) {
    return Number(
        String(ts ?? '').match(/\d+/)?.[0] ?? 99999
    );
}

// 3. CLASIFICACIÓN POR PRIORIDAD

function obtenerGrupo(tipo) {
    const zona = normalizar(tipo.zona);
    const prioridad = Number(tipo.prioridad);

    if (zona === 'RURAL') return 4;

    if ([1, 2, 3].includes(prioridad)) {
        return prioridad;
    }

    return 0;
}

function nombreGrupo(grupo) {
    if (grupo === 4) return 'PRIORIDAD 1 RURAL';

    return 'PRIORIDAD ' + grupo;
}

// 4. CARGAR AÑOS Y MESES

function inicializarFiltros() {
    const selectorAnio = $('anio');
    const selectorMes = $('mes');

    selectorAnio.innerHTML = '';
    selectorMes.innerHTML = '';

    for (
        let anio = HOY.getFullYear();
        anio >= 2026;
        anio--
    ) {
        selectorAnio.add(new Option(anio, anio));
    }

    // Acumulado anual
    selectorMes.add(
        new Option('Acumulado anual', 'acumulado')
    );

    // Meses individuales
    MESES.forEach((nombre, indice) => {
        selectorMes.add(
            new Option(nombre, String(indice + 1))
        );
    });

    selectorAnio.value = String(HOY.getFullYear());

    // Mostrar inicialmente el mes actual
    selectorMes.value = String(HOY.getMonth() + 1);
}

// 5. CONSULTAR SUPABASE CON PAGINACIÓN

async function consultarTodo(
    tabla,
    columnas,
    configurarConsulta
) {
    const registros = [];

    for (let desde = 0; ; desde += 1000) {
        let consulta = db
            .from(tabla)
            .select(columnas)
            .range(desde, desde + 999);

        if (configurarConsulta) {
            consulta = configurarConsulta(consulta);
        }

        const { data, error } = await consulta;

        if (error) {
            throw error;
        }

        registros.push(...(data || []));

        if (!data || data.length < 1000) {
            break;
        }
    }

    return registros;
}

// 6. CALCULAR PERIODO

function obtenerPeriodo() {
    const anio = Number($('anio').value);
    const valorMes = $('mes').value;

    const acumulado = valorMes === 'acumulado';

    if (acumulado) {
        return {
            anio,
            acumulado: true,
            mes: null,
            inicio: `${anio}-01-01`,
            fin: `${anio + 1}-01-01`,
            columnas: 12,
            titulo: `Acumulado anual ${anio}`
        };
    }

    const mes = Number(valorMes);

    const dias = new Date(anio, mes, 0).getDate();

    const inicio =
        `${anio}-${String(mes).padStart(2, '0')}-01`;

    const fin = mes === 12
        ? `${anio + 1}-01-01`
        : `${anio}-${String(mes + 1).padStart(2, '0')}-01`;

    return {
        anio,
        acumulado: false,
        mes,
        inicio,
        fin,
        columnas: dias,
        titulo: `${MESES[mes - 1]} ${anio}`
    };
}

// 7. CREAR ENCABEZADO

function crearEncabezado(periodo) {
    const encabezados = [];

    if (periodo.acumulado) {
        for (let i = 0; i < 12; i++) {
            encabezados.push(
                `<th>${MESES[i].slice(0, 3)}</th>`
            );
        }
    } else {
        for (let dia = 1; dia <= 31; dia++) {
            encabezados.push(`<th>${dia}</th>`);
        }
    }

    $('cabeceraTS').innerHTML = `
        <tr>
            <th class="codigo">TS</th>
            <th class="descripcion">TIPO DE SERVICIO</th>
            ${encabezados.join('')}
            <th>TOTAL</th>
        </tr>
    `;
}

// 8. CREAR CELDAS DE CONTEO

function crearCeldas(valores, periodo) {
    const cantidad = periodo.acumulado ? 12 : 31;

    let html = '';

    for (let i = 0; i < cantidad; i++) {
        if (
            !periodo.acumulado &&
            i >= periodo.columnas
        ) {
            html += '<td class="fuera-mes">—</td>';
        } else {
            html += `
                <td class="numero">
                    ${valores[i] || ''}
                </td>
            `;
        }
    }

    return html;
}

// 9. ACTUALIZAR ESTADÍSTICAS

let consultaEnCurso = false;

async function actualizarEstadisticas() {
    if (consultaEnCurso) return;

    consultaEnCurso = true;
    $('actualizar').disabled = true;

    try {
        const periodo = obtenerPeriodo();

        mostrarEstado(
            'Consultando servicios de emergencia...'
        );

        // Consultar catálogo TS y vista pública
        const [catalogo, registros] = await Promise.all([

            consultarTodo(
                'tipos_servicio',
                'ts,servicios,prioridad,zona',
                q => q.order('ts')
            ),

            consultarTodo(
                'servicios_mapa_publico',
                'OBJECTID,FECHA,TS,NO_ESTACION',
                q => q
                    .gte('FECHA', periodo.inicio)
                    .lt('FECHA', periodo.fin)
                    .order('OBJECTID')
            )

        ]);

        if (catalogo.length === 0) {
            throw new Error(
                'No se encontraron tipos de servicio.'
            );
        }

        // Filtros
        const estacion = normalizar(
            $('estacion').value
        );

        const zona = normalizar(
            $('zona').value
        );

        // Catálogo por código TS
        const catalogoPorTS = new Map();

        catalogo.forEach(tipo => {
            catalogoPorTS.set(
                normalizar(tipo.ts),
                tipo
            );
        });

        // Contadores
        const longitud = periodo.acumulado ? 12 : 31;

        const conteos = new Map();
        const subtotales = new Map();

        const totalesColumnas =
            Array(longitud).fill(0);

        let total = 0;
        let sinClasificar = 0;
        let registrosFiltrados = 0;

        // 10. PROCESAR REGISTROS

        for (const registro of registros) {

            // Filtrar estación
            if (
                estacion &&
                normalizar(registro.NO_ESTACION) !== estacion
            ) {
                continue;
            }

            registrosFiltrados++;

            // Identificar tipo de servicio
            const tipo = catalogoPorTS.get(
                normalizar(registro.TS)
            );

            if (!tipo || !obtenerGrupo(tipo)) {
                sinClasificar++;
                continue;
            }

            // Filtrar zona
            if (
                zona &&
                normalizar(tipo.zona) !== zona
            ) {
                continue;
            }

            const fecha = String(
                registro.FECHA ?? ''
            );

            const mesRegistro = Number(
                fecha.slice(5, 7)
            );

            const diaRegistro = Number(
                fecha.slice(8, 10)
            );

            // Acumulado: índice del mes
            // Mensual: índice del día
            const indice = periodo.acumulado
                ? mesRegistro - 1
                : diaRegistro - 1;

            if (
                !Number.isInteger(indice) ||
                indice < 0 ||
                indice >= longitud
            ) {
                continue;
            }

            const codigo = normalizar(tipo.ts);
            const grupo = obtenerGrupo(tipo);

            if (!conteos.has(codigo)) {
                conteos.set(
                    codigo,
                    Array(longitud).fill(0)
                );
            }

            if (!subtotales.has(grupo)) {
                subtotales.set(
                    grupo,
                    Array(longitud).fill(0)
                );
            }

            conteos.get(codigo)[indice]++;

            subtotales.get(grupo)[indice]++;

            totalesColumnas[indice]++;

            total++;
        }

        // 11. RESUMEN GENERAL

        $('periodo').textContent = periodo.titulo;

        $('total').textContent =
            total.toLocaleString('es-MX');

        $('sinClasificar').textContent =
            sinClasificar > 0
                ? `· ${sinClasificar} registros sin TS reconocido`
                : '';

        // 12. ENCABEZADO DE TABLA

        crearEncabezado(periodo);

        // 13. GENERAR FILAS POR PRIORIDAD

        let html = '';

        for (let grupo = 1; grupo <= 4; grupo++) {

            const tipos = catalogo
                .filter(tipo => {
                    return (
                        obtenerGrupo(tipo) === grupo &&
                        (
                            !zona ||
                            normalizar(tipo.zona) === zona
                        )
                    );
                })
                .sort(
                    (a, b) =>
                        numeroTS(a.ts) - numeroTS(b.ts)
                );

            if (tipos.length === 0) continue;

            // Cada tipo de servicio
            for (const tipo of tipos) {

                const codigo = normalizar(tipo.ts);

                const valores =
                    conteos.get(codigo) ||
                    Array(longitud).fill(0);

                const suma = valores.reduce(
                    (a, b) => a + b,
                    0
                );

                html += `
                    <tr class="grupo-${grupo}">

                        <td class="codigo">
                            ${escapar(tipo.ts)}
                        </td>

                        <td class="descripcion">
                            ${escapar(tipo.servicios)}
                        </td>

                        ${crearCeldas(valores, periodo)}

                        <td>
                            <strong>${suma}</strong>
                        </td>

                    </tr>
                `;
            }

            // Subtotal por prioridad
            const valoresGrupo =
                subtotales.get(grupo) ||
                Array(longitud).fill(0);

            const sumaGrupo = valoresGrupo.reduce(
                (a, b) => a + b,
                0
            );

            html += `
                <tr class="subtotal">

                    <td colspan="2" class="descripcion">
                        TOTAL ${nombreGrupo(grupo)}
                    </td>

                    ${crearCeldas(valoresGrupo, periodo)}

                    <td>${sumaGrupo}</td>

                </tr>
            `;
        }

        // 14. TOTAL GENERAL

        html += `
            <tr class="gran-total">

                <td colspan="2" class="descripcion">
                    TOTAL GENERAL
                </td>

                ${crearCeldas(
                    totalesColumnas,
                    periodo
                )}

                <td>${total}</td>

            </tr>
        `;

        $('cuerpoTS').innerHTML = html;

        // 15. ESTADO FINAL

        mostrarEstado(
            `Consulta completa: ${catalogo.length} tipos TS; ` +
            `${registros.length} registros consultados; ` +
            `${total} servicios contabilizados.`,
            'success'
        );

    } catch (error) {

        console.error(
            'Error en estadísticas CMMR:',
            error
        );

        mostrarEstado(
            'Error al consultar Supabase: ' +
            error.message,
            'danger'
        );

    } finally {

        $('actualizar').disabled = false;
        consultaEnCurso = false;

    }
}

// 16. EVENTOS

document.addEventListener('DOMContentLoaded', () => {

    inicializarFiltros();

    $('actualizar').addEventListener(
        'click',
        actualizarEstadisticas
    );

    ['anio', 'mes', 'estacion', 'zona'].forEach(id => {

        $(id).addEventListener(
            'change',
            actualizarEstadisticas
        );

    });

    actualizarEstadisticas();

});

// ======================================================
// 17. REGISTRO INDIVIDUAL DE SERVICIOS Y DESCARGA CSV
// Consulta independiente del resumen mensual/anual.
// ======================================================
const CAMPOS_DETALLE = [
    ['OBJECTID', 'ID'],
    ['FECHA', 'Fecha'],
    ['NO_ESTACION', 'Estación'],
    ['TS', 'TS'],
    ['tipo_servicio', 'Tipo de servicio'],
    ['prioridad_servicio', 'Prioridad'],
    ['zona_servicio', 'Zona'],
    ['SUBCOMANDANTE', 'Subcomandante'],
    ['HORA_SALIDA_UNIDAD', 'Hora salida'],
    ['HORA_LLEGADA_UNIDAD', 'Hora llegada'],
    ['TERMINO_SERVICIO', 'Término servicio'],
    ['NARRATIVA_HECHOS', 'Narrativa de los hechos'],
    ['x', 'Longitud'],
    ['y', 'Latitud']
];
const TAMANO_PAGINA_DETALLE = 50;
let registrosDetalle = [];
let paginaActualDetalle = 0;
let consultaDetalleVersion = 0;
let periodoDetalleConsultado = null;

function fechaLocalISO(fecha) {
    return [
        fecha.getFullYear(),
        String(fecha.getMonth() + 1).padStart(2, '0'),
        String(fecha.getDate()).padStart(2, '0')
    ].join('-');
}

function estadoDetalle(mensaje, tipo = 'secondary') {
    $('estadoDetalle').className = 'alert alert-' + tipo;
    $('estadoDetalle').textContent = mensaje;
}

function renderizarDetalle() {
    const total = registrosDetalle.length;
    const inicio = paginaActualDetalle * TAMANO_PAGINA_DETALLE;
    const fin = Math.min(inicio + TAMANO_PAGINA_DETALLE, total);

    $('cuerpoDetalle').innerHTML = total
        ? registrosDetalle.slice(inicio, fin).map(registro =>
            '<tr>' + CAMPOS_DETALLE.map(([campo]) => {

                const valor = escapar(registro[campo] ?? '');

                // Narrativa limitada a tres líneas
                if (campo === 'NARRATIVA_HECHOS') {
                    return `
                        <td class="detalle-narrativa">
                            <div class="narrativa-resumen">${valor}</div>
                        </td>
                    `;
                }

                // Descripción del tipo de servicio
                if (campo === 'tipo_servicio') {
                    return `<td class="detalle-descripcion">${valor}</td>`;
                }

                return `<td>${valor}</td>`;

            }).join('') + '</tr>'
        ).join('')
        : '<tr><td colspan="' + CAMPOS_DETALLE.length +
          '" class="text-center text-muted py-3">Sin registros para mostrar</td></tr>';

    $('paginaDetalle').textContent = total
        ? 'Mostrando ' + (inicio + 1).toLocaleString('es-MX') + '–' +
          fin.toLocaleString('es-MX') + ' de ' + total.toLocaleString('es-MX') + ' servicios'
        : '0 servicios';

    $('anteriorDetalle').disabled = paginaActualDetalle === 0;
    $('siguienteDetalle').disabled = fin >= total;
    $('descargarDetalle').disabled = !periodoDetalleConsultado || total === 0;
}

function limpiarDetalle() {
    registrosDetalle = [];
    paginaActualDetalle = 0;
    periodoDetalleConsultado = null;
    renderizarDetalle();
}

function invalidarDetalle() {
    consultaDetalleVersion++;
    limpiarDetalle();
    $('consultarDetalle').disabled = false;
    estadoDetalle('Filtros modificados. Consulta nuevamente para actualizar la tabla y el CSV.');
}

async function consultarDetalle(evento) {
    if (evento) evento.preventDefault();
    const version = ++consultaDetalleVersion;
    limpiarDetalle();
    const inicio = $('fechaInicioDetalle').value;
    const fin = $('fechaFinDetalle').value;
    const estacion = normalizar($('estacionDetalle').value);
    const zona = normalizar($('zonaDetalle').value);

    if (!inicio || !fin || inicio > fin) {
        $('consultarDetalle').disabled = false;
        estadoDetalle('Selecciona un rango válido: la fecha inicial no debe ser posterior a la final.', 'warning');
        return;
    }

    $('consultarDetalle').disabled = true;
    estadoDetalle('Consultando servicios del periodo seleccionado...');

    try {
        const datos = await consultarTodo(
            'servicios_mapa_publico',
            CAMPOS_DETALLE.map(([campo]) => campo).join(','),
            q => q.gte('FECHA', inicio)
                .lte('FECHA', fin)
                .order('FECHA', { ascending: true })
                .order('OBJECTID', { ascending: true })
        );
        if (version !== consultaDetalleVersion) return;

        registrosDetalle = datos.filter(registro =>
            (!estacion || normalizar(registro.NO_ESTACION) === estacion) &&
            (!zona || normalizar(registro.zona_servicio) === zona)
        );
        periodoDetalleConsultado = { inicio, fin, estacion, zona };
        renderizarDetalle();
        estadoDetalle(
            registrosDetalle.length.toLocaleString('es-MX') + ' servicios del ' +
            inicio + ' al ' + fin + (registrosDetalle.length ? '.' : '. No hay registros para estos filtros.'),
            registrosDetalle.length ? 'success' : 'info'
        );
    } catch (error) {
        if (version !== consultaDetalleVersion) return;
        limpiarDetalle();
        console.error('Error en detalle CMMR:', error);
        estadoDetalle('No se pudo consultar el registro de servicios: ' + (error.message || error), 'danger');
    } finally {
        if (version === consultaDetalleVersion) $('consultarDetalle').disabled = false;
    }
}

// CSV UTF-8 con BOM, campos entre comillas y protección ante fórmulas en Excel.
function celdaCSV(valor, campo) {
    let texto = String(valor ?? '');
    const numerico = ['OBJECTID', 'prioridad_servicio', 'x', 'y'].includes(campo)
        && texto.trim() !== '' && Number.isFinite(Number(texto));
    if (!numerico && /^[\s\uFEFF]*[=+\-@\t\r\n]/.test(texto)) {
        texto = "'" + texto;
    }
    return '"' + texto.replace(/"/g, '""') + '"';
}

function generarCSV(registros) {
    const cabecera = CAMPOS_DETALLE.map(([campo]) => celdaCSV(campo, '')).join(',');
    const filas = registros.map(registro =>
        CAMPOS_DETALLE.map(([campo]) => celdaCSV(registro[campo], campo)).join(',')
    );
    return '\uFEFF' + [cabecera, ...filas].join('\r\n') + '\r\n';
}

function descargarDetalleCSV() {
    if (!periodoDetalleConsultado || !registrosDetalle.length) return;
    const { inicio, fin } = periodoDetalleConsultado;
    const archivo = new Blob([generarCSV(registrosDetalle)], {
        type: 'text/csv;charset=utf-8;'
    });
    const url = URL.createObjectURL(archivo);
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = 'CMMR_servicios_' + inicio + '_al_' + fin + '.csv';
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

document.addEventListener('DOMContentLoaded', () => {
    const hoy = new Date();
    $('fechaInicioDetalle').value = fechaLocalISO(new Date(hoy.getFullYear(), hoy.getMonth(), 1));
    $('fechaFinDetalle').value = fechaLocalISO(hoy);
    $('cabeceraDetalle').innerHTML = '<tr>' + CAMPOS_DETALLE.map(([, titulo]) =>
        '<th scope="col">' + escapar(titulo) + '</th>'
    ).join('') + '</tr>';

    $('formDetalle').addEventListener('submit', consultarDetalle);
    ['fechaInicioDetalle', 'fechaFinDetalle', 'estacionDetalle', 'zonaDetalle'].forEach(id =>
        $(id).addEventListener('change', invalidarDetalle)
    );
    $('descargarDetalle').addEventListener('click', descargarDetalleCSV);
    $('anteriorDetalle').addEventListener('click', () => {
        if (paginaActualDetalle > 0) {
            paginaActualDetalle--;
            renderizarDetalle();
        }
    });
    $('siguienteDetalle').addEventListener('click', () => {
        if ((paginaActualDetalle + 1) * TAMANO_PAGINA_DETALLE < registrosDetalle.length) {
            paginaActualDetalle++;
            renderizarDetalle();
        }
    });
    limpiarDetalle();
    consultarDetalle();
});
