// CMMR - Riesgo por inundación: PMTiles + TIFF original.
var capasHidrometeorologicas = {
    inundacion: {
        archivo: "data/riesgo_inundacion.tif",
        tiles: "data/pmtiles/riesgo_inundacion.pmtiles",
        nombre: "Riesgo por inundación",
        checkbox: "riesgoInundacionCheck",
        pane: "paneRiesgoInundacion",
        zIndex: 420,
        minNativeZoom: 8,
        maxNativeZoom: 14,
        activo: false,
        capa: null,
        georaster: null,
        prioridades: {
            1: {nombre: "Muy bajo", color: "#1a9641"},
            2: {nombre: "Bajo", color: "#a6d96a"},
            3: {nombre: "Medio", color: "#ffff00"},
            4: {nombre: "Alto", color: "#f46d43"},
            5: {nombre: "Muy alto", color: "#d7191c"}
        }
    }
};
function mostrarRiesgoInundacion(activo) {
    return mostrarCapaHidrometeorologica("inundacion", activo);
}
function configurarPanelesHidrometeorologicos() {

    for (var tipo in capasHidrometeorologicas) {

        var c = capasHidrometeorologicas[tipo];

        var pane = map.getPane(c.pane) ||
                   map.createPane(c.pane);

        pane.style.zIndex = c.zIndex;

        pane.style.pointerEvents = "none";
    }
}

// ==========================================
// COLOR DE CADA PÍXEL
// ==========================================

function colorPixelHidrometeorologico(valores, config) {

    var valor = valores[0];

    // NODATA Y VALORES NO VÁLIDOS

    if (

        valor === null ||

        valor === undefined ||

        !Number.isFinite(valor) ||

        valor === config.georaster?.noDataValue

    ) {

        return null;
    }

    var prioridad = config.prioridades[valor];

    return prioridad ? prioridad.color : null;
}

// ==========================================
// MOSTRAR U OCULTAR CAPAS RASTER
// ==========================================

function mostrarCapaHidrometeorologica(tipo, activo) {
    var c = capasHidrometeorologicas[tipo];
    if (!c) return;
    c.activo = Boolean(activo);
    if (!c.activo) {
        if (c.capa && map.hasLayer(c.capa)) map.removeLayer(c.capa);
        return;
    }
    configurarPanelesHidrometeorologicos();
    if (typeof crearCapaPMTiles !== "function") {
        console.error("CMMR: falta cargar crearCapaPMTiles");
        c.activo = false;
        var check = document.getElementById(c.checkbox);
        if (check) check.checked = false;
        return;
    }
    if (!c.capa) c.capa = crearCapaPMTiles(c.tiles, {
        pane: c.pane, opacity: 0.85, minZoom: 0,
        minNativeZoom: c.minNativeZoom, maxNativeZoom: c.maxNativeZoom, maxZoom: 22,
        tileSize: 256, keepBuffer: 2, tms: false
    });
    if (!map.hasLayer(c.capa)) c.capa.addTo(map);
}

async function cargarTiffHidrometeorologico(c) {
    if (c.georaster) return c.georaster;
    if (!c.promesa) c.promesa = (async function() {
        var r = await fetch(c.archivo);
        if (!r.ok) throw new Error("HTTP " + r.status + " " + c.archivo);
        c.georaster = await parseGeoraster(await r.arrayBuffer());
        return c.georaster;
    })().finally(function() { c.promesa = null; });
    return c.promesa;
}

async function consultarRiesgoInundacion(latlng) {
    var resultados = [];
    for (var tipo in capasHidrometeorologicas) {
        var c = capasHidrometeorologicas[tipo];
        if (!c.activo || !c.capa || !map.hasLayer(c.capa)) continue;
        var g;
        try { g = await cargarTiffHidrometeorologico(c); } catch (error) { console.error(error); continue; }
        if (!c.activo || !map.hasLayer(c.capa)) continue;
        var x = latlng.lng, y = latlng.lat;
        var epsg = Number(String(g.projection).replace(/^EPSG:/i, ""));
        if (epsg === 3857) {
            var punto = L.CRS.EPSG3857.project(latlng);
            x = punto.x; y = punto.y;
        } else if (epsg !== 4326) {
            if (typeof proj4 !== "function" || !Number.isFinite(epsg)) {
                console.warn("Proyección no disponible:", g.projection); continue;
            }
            try {
                if (epsg === 32613 && !proj4.defs("EPSG:32613")) proj4.defs("EPSG:32613", "+proj=utm +zone=13 +datum=WGS84 +units=m +no_defs");
                var xy = proj4("EPSG:4326", "EPSG:" + epsg, [x, y]);
                x = xy[0]; y = xy[1];
            } catch (error) { console.warn(error); continue; }
        }
        var columna = Math.floor((x - g.xmin) / g.pixelWidth);
        var fila = Math.floor((g.ymax - y) / Math.abs(g.pixelHeight));
        if (!Number.isFinite(columna) || !Number.isFinite(fila) || columna < 0 || fila < 0 || columna >= g.width || fila >= g.height) continue;
        var valor = g.values?.[0]?.[fila]?.[columna];
        if (!Number.isFinite(valor) || valor === g.noDataValue) continue;
        var prioridad = c.prioridades[valor];
        if (prioridad) resultados.push({titulo:c.nombre, nombre:prioridad.nombre, color:prioridad.color});
    }
    return resultados;
}

function iniciarHidrometeorologicos() {

    if (

        typeof L === "undefined" ||

        typeof map === "undefined"

    ) return;

    configurarPanelesHidrometeorologicos();

    // ESTADO INICIAL DE LAS CAPAS

    for (var tipo in capasHidrometeorologicas) {

        var c = capasHidrometeorologicas[tipo];

        var check = document.getElementById(

            c.checkbox
        );

        if (check) {

            check.checked = c.activo;
        }

        if (c.activo) {

            mostrarCapaHidrometeorologica(tipo, true);
        }
    }

    console.log(

        "CMMR: Riesgos hidrometeorológicos inicializados"
    );
}

// ==========================================
// EJECUTAR AL INICIAR
// ==========================================

if (document.readyState === "loading") {

    document.addEventListener(

        "DOMContentLoaded",

        iniciarHidrometeorologicos
    );

} else {

    iniciarHidrometeorologicos();
}