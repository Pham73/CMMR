/* ==========================================================
   CMMR - SERVICIOS DE EMERGENCIA
   SUPABASE + POSTGRESQL + LEAFLET + FOTOGRAFÍAS

   Fuente: public.servicios_mapa_publico
   Coordenadas: x = longitud, y = latitud

   Requisitos:
   - La vista debe incluir FOTOGRAFIAS (JSON/JSONB).
   - Bucket privado: fotografias-servicios
   - Cargar Supabase JS antes de este archivo.
   - Si ya existe un cliente Supabase, asignarlo a
     window.supabaseCMMR antes de cargar este archivo.
========================================================== */

// 1. CONFIGURACIÓN SUPABASE
const SUPABASE_URL = "https://quqpxsxwieqievqkccpn.supabase.co";
const SUPABASE_PUBLIC_KEY = "sb_publishable_ClvmTbRa6ursKGP0tnYgpw_9V9fe-nB";
const SUPABASE_TABLA = "servicios_mapa_publico";
const SUPABASE_PAGINA = 1000;
const BUCKET_FOTOGRAFIAS = "fotografias-servicios";
const DURACION_URL_FIRMADA = 3600;

// Reutiliza un cliente existente o crea uno si está disponible
// la librería supabase-js mediante window.supabase.createClient.
var clienteSupabaseCMMR = window.supabaseCMMR || null;

if (!clienteSupabaseCMMR &&
    window.supabase &&
    typeof window.supabase.createClient === "function") {
    clienteSupabaseCMMR = window.supabase.createClient(
        SUPABASE_URL,
        SUPABASE_PUBLIC_KEY
    );
    window.supabaseCMMR = clienteSupabaseCMMR;
}

if (!clienteSupabaseCMMR) {
    console.error(
        "No se encontró el cliente Supabase. Cargue supabase-js " +
        "o asigne el cliente existente a window.supabaseCMMR."
    );
}

// 2. VARIABLES GLOBALES
var capasServicios = {};
var datosServicios = null;
var serviciosCargando = false;
var capaCalor = null;
var promesaServicios = null;

// 3. CAMPOS DEL POPUP
var camposMostrar = [
    ["FECHA", "Fecha"],
    ["SUBCOMANDANTE", "Subcomandante"],
    ["NO_ESTACION", "Estación"],
    ["TS", "Clave TS"],
    ["tipo_servicio", "Tipo de servicio"],
    ["prioridad_servicio", "Prioridad"],
    ["zona_servicio", "Zona"],
    ["HORA_SALIDA_UNIDAD", "Hora de salida"],
    ["HORA_LLEGADA_UNIDAD", "Hora de llegada"],
    ["TERMINO_SERVICIO", "Término del servicio"]
];

// 4. PANELES LEAFLET
if (!map.getPane("panelCalor")) map.createPane("panelCalor");
map.getPane("panelCalor").style.zIndex = 400;
map.getPane("panelCalor").style.pointerEvents = "none";

if (!map.getPane("panelServicios")) map.createPane("panelServicios");
map.getPane("panelServicios").style.zIndex = 450;

// 5. COORDENADAS
function obtenerCoordenadas(fila) {
    if (fila.x == null || fila.y == null || fila.x === "" || fila.y === "") {
        return null;
    }

    var x = Number(String(fila.x).trim().replace(",", "."));
    var y = Number(String(fila.y).trim().replace(",", "."));

    if (!Number.isFinite(x) || !Number.isFinite(y) ||
        Math.abs(x) > 180 || Math.abs(y) > 90) return null;

    return [y, x];
}

// 6. NORMALIZAR ESTACIÓN
function normalizarEstacion(valor) {
    return String(valor ?? "")
        .trim()
        .toUpperCase()
        .replace(/[\s_-]+/g, "");
}

// 7. CONSULTAR SUPABASE
async function consultarPaginaServicios(inicio) {
    var url = SUPABASE_URL + "/rest/v1/" + SUPABASE_TABLA +
        "?select=*&order=FECHA.desc&offset=" + inicio +
        "&limit=" + SUPABASE_PAGINA;

    var respuesta = await fetch(url, {
        method: "GET",
        headers: {
            "apikey": SUPABASE_PUBLIC_KEY,
            "Accept": "application/json"
        }
    });

    if (!respuesta.ok) {
        var detalle = await respuesta.text();
        throw new Error("Supabase HTTP " + respuesta.status + ": " + detalle);
    }

    return await respuesta.json();
}

// 8. CARGAR TODOS LOS SERVICIOS
async function cargarServicios() {
    if (datosServicios !== null) return datosServicios;
    if (promesaServicios) return promesaServicios;

    serviciosCargando = true;

    promesaServicios = (async function () {
        var registros = [];
        var inicio = 0;

        while (true) {
            var pagina = await consultarPaginaServicios(inicio);
            registros.push(...pagina);
            if (pagina.length < SUPABASE_PAGINA) break;
            inicio += SUPABASE_PAGINA;
        }

        datosServicios = registros;
        console.log("Total de servicios cargados:", datosServicios.length);
        actualizarCapasServicios();
        return datosServicios;
    })();

    try {
        return await promesaServicios;
    } catch (error) {
        datosServicios = null;
        console.error("Error al consultar Supabase:", error);
        throw error;
    } finally {
        serviciosCargando = false;
        promesaServicios = null;
    }
}

// 9. ACTUALIZAR CAPAS ACTIVADAS
function actualizarCapasServicios() {
    document.querySelectorAll('input[name="estaciones"]').forEach(function (checkbox) {
        var estacion = normalizarEstacion("ECO_" + checkbox.value);
        if (!capasServicios[estacion]) capasServicios[estacion] = L.layerGroup();

        if (checkbox.checked) {
            map.addLayer(capasServicios[estacion]);
            dibujarEstacion(estacion);
        } else {
            map.removeLayer(capasServicios[estacion]);
        }
    });

    var checkCalor = document.getElementById("heatmap");
    mostrarHeatmap(!!(checkCalor && checkCalor.checked));
}

// 10. MOSTRAR / OCULTAR ESTACIONES
function mostrarServicios(checkbox) {
    var estacion = normalizarEstacion("ECO_" + checkbox.value);
    if (!capasServicios[estacion]) capasServicios[estacion] = L.layerGroup();

    if (!checkbox.checked) {
        map.removeLayer(capasServicios[estacion]);
        console.log(estacion + " desactivada");
        return;
    }

    map.addLayer(capasServicios[estacion]);

    if (datosServicios !== null) {
        dibujarEstacion(estacion);
    } else {
        cargarServicios().catch(console.error);
    }
}

// 11. CONSTRUIR POPUP DE DATOS
function crearPopupServicio(fila) {
    var popup = document.createElement("div");
    popup.className = "popup-servicios";

    var encabezado = document.createElement("div");
    encabezado.className = "popup-encabezado";
    encabezado.textContent = "REPORTE DE SERVICIO DE EMERGENCIA";
    popup.appendChild(encabezado);

    var contenido = document.createElement("div");
    contenido.className = "popup-contenido";

    camposMostrar.forEach(function (campo) {
        var nombreCampo = campo[0];
        var etiquetaCampo = campo[1];
        var valor = fila[nombreCampo];

        if (valor === undefined || valor === null || String(valor).trim() === "") return;

        var linea = document.createElement("div");
        linea.className = "popup-fila";

        var etiqueta = document.createElement("strong");
        etiqueta.className = "popup-etiqueta";
        etiqueta.textContent = etiquetaCampo + ": ";

        var dato = document.createElement("span");
        dato.className = "popup-valor";

        if (nombreCampo === "FECHA") {
            var fecha = new Date(valor);
            dato.textContent = Number.isNaN(fecha.getTime())
                ? String(valor)
                : fecha.toLocaleString("es-MX");
        } else {
            dato.textContent = String(valor);
        }

        linea.appendChild(etiqueta);
        linea.appendChild(dato);
        contenido.appendChild(linea);
    });

    popup.appendChild(contenido);

    var seccionFotos = document.createElement("section");
    seccionFotos.className = "popup-fotografias";

    var tituloFotos = document.createElement("div");

    var estadoFotos = document.createElement("div");
    estadoFotos.className = "estado-fotografias";
    estadoFotos.textContent = "Cargando fotografías...";

    var galeria = document.createElement("div");
    galeria.className = "galeria-fotografias";

    seccionFotos.appendChild(tituloFotos);
    seccionFotos.appendChild(estadoFotos);
    seccionFotos.appendChild(galeria);
    popup.appendChild(seccionFotos);

    return { elemento: popup, estado: estadoFotos, galeria: galeria };
}

// 12. OBTENER RUTAS DE FOTOGRAFÍAS
function obtenerRutasFotografias(valor) {
    if (valor == null || valor === "") return [];

    if (typeof valor === "string") {
        try {
            valor = JSON.parse(valor);
        } catch (_) {
            // Si es una ruta individual guardada como texto
            return [valor];
        }
    }

    if (!Array.isArray(valor)) return [];

    return valor.map(function (item) {
        if (typeof item === "string") return item;
        if (item && typeof item.path === "string") return item.path;
        if (item && typeof item.ruta === "string") return item.ruta;
        return null;
    }).filter(Boolean);
}

// 13. CARGAR FOTOGRAFÍAS DEL POPUP
async function cargarFotografiasPopup(fila, estado, galeria) {
    galeria.replaceChildren();

    var rutas = obtenerRutasFotografias(fila.FOTOGRAFIAS);

    if (!rutas.length) {
        estado.textContent = "No hay fotografías registradas.";
        return;
    }

    if (!clienteSupabaseCMMR) {
        estado.textContent = "No está configurado el cliente de Supabase Storage.";
        return;
    }

    estado.textContent = "Preparando " + rutas.length + " fotografía(s)...";

    var cargadas = 0;
    var fallidas = 0;

    for (const ruta of rutas) {
        try {
            var resultado = await clienteSupabaseCMMR.storage
                .from(BUCKET_FOTOGRAFIAS)
                .createSignedUrl(ruta, DURACION_URL_FIRMADA);

            if (resultado.error) throw resultado.error;

            var urlFirmada = resultado.data.signedUrl;
            var enlace = document.createElement("a");
            enlace.href = urlFirmada;
            enlace.target = "_blank";
            enlace.rel = "noopener noreferrer";
            enlace.className = "enlace-fotografia";

            var imagen = document.createElement("img");
            imagen.src = urlFirmada;
            imagen.alt = "Fotografía del servicio";
            imagen.loading = "lazy";
            imagen.className = "imagen-servicio";

            enlace.appendChild(imagen);
            galeria.appendChild(enlace);
            cargadas++;
        } catch (error) {
            fallidas++;
            console.error("No se pudo cargar la fotografía:", ruta, error);
        }
    }

    if (cargadas === 0) {
        estado.textContent = "No fue posible mostrar las fotografías.";
    } else {
        estado.textContent = cargadas + " fotografía(s) disponible(s)" +
            (fallidas ? " · " + fallidas + " no disponibles" : "");
    }
}

// 14. DIBUJAR ESTACIÓN
function dibujarEstacion(estacionSeleccionada) {
    if (datosServicios === null) return;

    var capa = capasServicios[estacionSeleccionada];
    if (!capa) return;

    capa.clearLayers();
    var contador = 0;

    datosServicios.forEach(function (fila) {
        var estacion = normalizarEstacion(fila.NO_ESTACION);
        if (estacion !== estacionSeleccionada) return;

        var coordenadas = obtenerCoordenadas(fila);
        if (!coordenadas) return;

        var marcador = L.circleMarker(coordenadas, {
            radius: 6,
            pane: "panelServicios",
            className: "punto-servicio"
        });

        var popupInfo = crearPopupServicio(fila);

        marcador.bindPopup(popupInfo.elemento, {
            className: "popup-cmmr",
            autoPan: true,
            keepInView: true
        });

        marcador.on("popupopen", function () {
            cargarFotografiasPopup(
                fila,
                popupInfo.estado,
                popupInfo.galeria
            );
        });

        marcador.addTo(capa);
        contador++;
    });

    console.log(estacionSeleccionada + " - Servicios: " + contador);
}

// 15. MAPA DE CALOR
function mostrarHeatmap(activar) {
    if (!activar) {
        if (capaCalor) {
            map.removeLayer(capaCalor);
            capaCalor = null;
        }
        console.log("Mapa de calor desactivado");
        return;
    }

    if (typeof L.heatLayer !== "function") {
        console.error("Leaflet.heat no está cargado.");
        return;
    }

    if (datosServicios === null) {
        cargarServicios().catch(console.error);
        return;
    }

    var puntosCalor = [];

    datosServicios.forEach(function (fila) {
        var coordenadas = obtenerCoordenadas(fila);
        if (!coordenadas) return;
        puntosCalor.push([coordenadas[0], coordenadas[1], 1]);
    });

    console.log("Puntos Heatmap:", puntosCalor.length);

    if (capaCalor) {
        map.removeLayer(capaCalor);
        capaCalor = null;
    }

    if (!puntosCalor.length) return;

    capaCalor = L.heatLayer(puntosCalor, {
        pane: "panelCalor",
        radius: 23,
        blur: 15,
        maxZoom: 17,
        minOpacity: 0.3,
        gradient: {
            0.2: "blue",
            0.4: "cyan",
            0.6: "lime",
            0.8: "yellow",
            1.0: "red"
        }
    });

    capaCalor.addTo(map);
    if (typeof capaCalor.redraw === "function") capaCalor.redraw();
}

// 16. RECARGAR DATOS
async function recargarServicios() {
    datosServicios = null;
    return await cargarServicios();
}

// 17. CONFIGURACIÓN INICIAL
document.querySelectorAll('input[name="estaciones"]').forEach(function (checkbox) {
    checkbox.checked = false;
});

var checkCalorInicial = document.getElementById("heatmap");
if (checkCalorInicial) checkCalorInicial.checked = true;

cargarServicios().catch(function (error) {
    console.error("No fue posible cargar los servicios:", error);
});

// FIN SERVICIOS.JS
