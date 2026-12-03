/* =====================================================
   CMMR - CORRECCIÓN GLOBAL DE POPUPS LEAFLET
   Evita que las consultas geográficas desplacen el mapa.

   Cargar DESPUÉS de Leaflet y ANTES de:
   js/informacion_geografica.js
===================================================== */
(function () {
    "use strict";

    if (typeof L === "undefined" || !L.popup) {
        console.error("CMMR Popup: Leaflet no está cargado.");
        return;
    }

    // Conservar la función original de Leaflet.
    var popupOriginal = L.popup;

    // Aplicar autoPan:false a cualquier popup que no lo indique
    // expresamente. Se respetan las demás opciones del proyecto.
    L.popup = function (opciones, fuente) {
        var opcionesCMMR = Object.assign(
            { autoPan: false, keepInView: false },
            opciones || {}
        );

        // El comportamiento por defecto se fuerza incluso si otro
        // bloque del proyecto envía autoPan:true accidentalmente.
        opcionesCMMR.autoPan = false;
        opcionesCMMR.keepInView = false;

        return popupOriginal.call(this, opcionesCMMR, fuente);
    };

    // Mantener disponibles las propiedades estáticas originales.
    Object.keys(popupOriginal).forEach(function (clave) {
        try { L.popup[clave] = popupOriginal[clave]; } catch (_) {}
    });

    console.info("CMMR Popup: autoPan desactivado para los popups Leaflet.");
})();
