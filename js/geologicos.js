/* =====================================================
   CMMR - FENÓMENOS GEOLÓGICOS

   1. Fallas geológicas
   2. Fracturas geológicas

   Leaflet + GeoJSON
   Consulta general integrada
===================================================== */

// ==========================================
// CONFIGURACIÓN DE CAPAS
// ==========================================

var capasGeologicas = {

    fallas: {

        archivo: "data/fallas.geojson",
        nombre: "Falla geológica",
        checkbox: "fallasCheck",
        pane: "paneFallas",
        zIndex: 435,
        activo: false,
        cargando: false,
        capa: null,

        estilo: {
            color: "#d32f2f",
            weight: 2.5,
            opacity: 1
        }

    },

    fracturas: {

        archivo: "data/fracturas.geojson",
        nombre: "Fractura geológica",
        checkbox: "fracturasCheck",
        pane: "paneFracturas",
        zIndex: 430,
        activo: false,
        cargando: false,
        capa: null,

        estilo: {
            color: "#8e24aa",
            weight: 1.5,
            opacity: 0.9,
            dashArray: "6, 4"
        }

    }

};

// ==========================================
// CONFIGURAR ORDEN DE CAPAS
// ==========================================

function configurarPanelesGeologicos() {

    Object.values(capasGeologicas).forEach(function(c) {

        var pane = map.getPane(c.pane) ||
                   map.createPane(c.pane);

        pane.style.zIndex = c.zIndex;

        pane.style.pointerEvents = "none";

    });

}

// ==========================================
// MOSTRAR U OCULTAR CAPAS
// ==========================================

async function mostrarCapaGeologica(tipo, activo) {

    var c = capasGeologicas[tipo];

    if (!c) return;

    c.activo = Boolean(activo);

    // OCULTAR CAPA

    if (!c.activo) {

        if (c.capa && map.hasLayer(c.capa)) {

            map.removeLayer(c.capa);

        }

        return;

    }

    // EVITAR CARGAS DUPLICADAS

    if (c.cargando) return;

    try {

        configurarPanelesGeologicos();

        // CARGAR GEOJSON

        if (!c.capa) {

            c.cargando = true;

            var respuesta = await fetch(c.archivo);

            if (!respuesta.ok) {

                throw new Error(
                    "HTTP " + respuesta.status
                );

            }

            var datos = await respuesta.json();

            c.capa = L.geoJSON(datos, {

                pane: c.pane,

                renderer: L.canvas({
                    pane: c.pane
                }),

                style: c.estilo,

                interactive: false,

                bubblingMouseEvents: false

            });

            console.log(
                "CMMR: Capa geológica cargada:",
                c.archivo
            );

        }

        // MOSTRAR CAPA

        if (c.activo && !map.hasLayer(c.capa)) {

            c.capa.addTo(map);

        }

    } catch (error) {

        console.error(
            "Error cargando:",
            c.archivo,
            error
        );

        c.activo = false;

        var check = document.getElementById(
            c.checkbox
        );

        if (check) {

            check.checked = false;

        }

    } finally {

        c.cargando = false;

        if (typeof actualizarFuentesCMMR === "function") {

            actualizarFuentesCMMR();

        }

    }

}

// ==========================================
// MOSTRAR FALLAS
// ==========================================

function mostrarFallas(activo) {

    return mostrarCapaGeologica(
        "fallas",
        activo
    );

}

// ==========================================
// MOSTRAR FRACTURAS
// ==========================================

function mostrarFracturas(activo) {

    return mostrarCapaGeologica(
        "fracturas",
        activo
    );

}

// ==========================================
// CONSULTA GENERAL DE FALLAS Y FRACTURAS
// ==========================================

function consultarGeologicos(latlng) {

    var resultados = [];

    var punto = map.latLngToContainerPoint(latlng);

    var tolerancia = 14;

    Object.values(capasGeologicas).forEach(function(c) {

        if (
            !c.activo ||
            !c.capa ||
            !map.hasLayer(c.capa)
        ) return;

        var mejor = null;

        var distanciaMinima = tolerancia;

        c.capa.eachLayer(function(layer) {

            if (!layer.feature) return;
            if (layer.getBounds) {
                var bounds = layer.getBounds();
                if (bounds.isValid()) {
                    var nw = map.latLngToContainerPoint(bounds.getNorthWest());
                    var se = map.latLngToContainerPoint(bounds.getSouthEast());
                    if (punto.x < nw.x - tolerancia || punto.x > se.x + tolerancia ||
                        punto.y < nw.y - tolerancia || punto.y > se.y + tolerancia) return;
                }
            }

            var geometria = layer.feature.geometry;

            if (!geometria) return;

            var lineas = [];

            // IDENTIFICAR GEOMETRÍA

            if (geometria.type === "LineString") {

                lineas = [geometria.coordinates];

            } else if (
                geometria.type === "MultiLineString"
            ) {

                lineas = geometria.coordinates;

            } else {

                return;

            }

            // CONSULTAR SEGMENTOS

            lineas.forEach(function(linea) {

                for (var i = 0; i < linea.length - 1; i++) {

                    var a = map.latLngToContainerPoint(
                        L.latLng(
                            linea[i][1],
                            linea[i][0]
                        )
                    );

                    var b = map.latLngToContainerPoint(
                        L.latLng(
                            linea[i + 1][1],
                            linea[i + 1][0]
                        )
                    );

                    var distancia =
                        L.LineUtil.pointToSegmentDistance(
                            punto,
                            a,
                            b
                        );

                    if (distancia <= distanciaMinima) {

                        distanciaMinima = distancia;

                        var p = layer.feature.properties || {};

                        mejor = {

                            titulo: c.nombre,

                            entidad: p.ENTIDAD || c.nombre,

                            tipo: p.TIPO || "N/A",

                            representacion:
                                p.REPRESENTA || "N/A",

                            color: c.estilo.color

                        };

                    }

                }

            });

        });

        if (mejor) {

            resultados.push(mejor);

        }

    });

    return resultados;

}

// ==========================================
// INICIALIZACIÓN
// ==========================================

function iniciarGeologicos() {

    if (
        typeof L === "undefined" ||
        typeof map === "undefined"
    ) return;

    configurarPanelesGeologicos();

    Object.entries(capasGeologicas).forEach(
        function([tipo, c]) {

            var check = document.getElementById(
                c.checkbox
            );

            if (check) {

                check.checked = c.activo;

            }

            if (c.activo) {

                mostrarCapaGeologica(tipo, true);

            }

        }
    );

    console.log(
        "CMMR: Fenómenos geológicos inicializados"
    );

}

if (document.readyState === "loading") {

    document.addEventListener(
        "DOMContentLoaded",
        iniciarGeologicos
    );

} else {

    iniciarGeologicos();

}