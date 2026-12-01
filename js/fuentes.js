/* =====================================================
   CMMR - FUENTES DE INFORMACIÓN CARTOGRÁFICA
===================================================== */

const fuentesCMMR = {

    // ==========================================
    // INFORMACIÓN GEOGRÁFICA BÁSICA
    // ==========================================

    municipioCheck: "INEGI",

    coloniasCheck: "Municipio de Durango",

    localidadesCheck: "INEGI",

    ejidosCheck: "RAN",

    // RED VIAL

    redVialTodasCheck: "INEGI",

    vial_AUTOPISTA: "INEGI",
    vial_PAVIMENTADA: "INEGI",
    vial_VIALIDAD: "INEGI",
    vial_TERRACERIA: "INEGI",
    vial_BRECHA: "INEGI",
    vial_VEREDA: "INEGI",

    // USO DE SUELO Y VEGETACIÓN

    vegetacionCheck: "INEGI",

    // TOPOGRAFÍA

    elevacionCheck: "INEGI",

    pendienteCheck: "INEGI",

    // ==========================================
    // FENÓMENOS GEOLÓGICOS
    // ==========================================

    fallasCheck: "INEGI",

    fracturasCheck: "INEGI",

    // ==========================================
    // FENÓMENOS QUÍMICO-TECNOLÓGICOS
    // ==========================================

    areasPrioritariasCheck:
        "Municipio de Durango – Dirección Municipal de Protección Civil – CMMR",

    incendiosForestalesCheck: "CONAFOR",

    // ==========================================
    // SERVICIOS DE EMERGENCIA
    // ==========================================

    atlas_8_0:
        "Municipio de Durango – Dirección Municipal de Protección Civil – CMMR",

    atlas_8_1:
        "Municipio de Durango – Dirección Municipal de Protección Civil – CMMR",

    atlas_8_2:
        "Municipio de Durango – Dirección Municipal de Protección Civil – CMMR",

    atlas_8_3:
        "Municipio de Durango – Dirección Municipal de Protección Civil – CMMR",

    atlas_8_4:
        "Municipio de Durango – Dirección Municipal de Protección Civil – CMMR",

    heatmap:
        "Municipio de Durango – Dirección Municipal de Protección Civil – CMMR"

};

let atribucionFuentesCMMR = "";

// ==========================================
// ACTUALIZAR FUENTES
// ==========================================

function actualizarFuentesCMMR() {

    if (
        typeof map === "undefined" ||
        !map.attributionControl
    ) return;

    const fuentesActivas = new Set();

    Object.entries(fuentesCMMR).forEach(
        ([id, fuente]) => {

            const checkbox = document.getElementById(id);

            if (checkbox && checkbox.checked) {

                fuentesActivas.add(fuente);

            }

        }
    );

    // GENERAR NUEVA ATRIBUCIÓN

    const nuevaAtribucion = fuentesActivas.size

        ? "<b>Fuentes:</b> " +
          Array.from(fuentesActivas).join(" | ")

        : "";

    // EVITAR ACTUALIZACIONES INNECESARIAS

    if (nuevaAtribucion === atribucionFuentesCMMR) {

        return;

    }

    // ELIMINAR ATRIBUCIÓN ANTERIOR

    if (atribucionFuentesCMMR) {

        map.attributionControl.removeAttribution(
            atribucionFuentesCMMR
        );

    }

    // INCORPORAR FUENTES ACTIVAS

    atribucionFuentesCMMR = nuevaAtribucion;

    if (atribucionFuentesCMMR) {

        map.attributionControl.addAttribution(
            atribucionFuentesCMMR
        );

    }

}

// ==========================================
// INICIALIZACIÓN
// ==========================================

function iniciarFuentesCMMR() {

    if (typeof map === "undefined") return;

    if (!map.attributionControl) {

        map.attributionControl = L.control.attribution({

            position: "bottomright"

        }).addTo(map);

    }

    // CAMBIOS EN CASILLAS

    document.addEventListener("change", function(e) {

        if (e.target.type === "checkbox") {

            setTimeout(actualizarFuentesCMMR, 100);

        }

    });

    // ACTIVACIÓN Y DESACTIVACIÓN DE CAPAS

    map.on("layeradd layerremove", function() {

        setTimeout(actualizarFuentesCMMR, 100);

    });

    actualizarFuentesCMMR();

    console.log("CMMR: Fuentes cartográficas inicializadas");

}

// ==========================================
// EJECUTAR
// ==========================================

if (document.readyState === "loading") {

    document.addEventListener(
        "DOMContentLoaded",
        iniciarFuentesCMMR
    );

} else {

    iniciarFuentesCMMR();

}