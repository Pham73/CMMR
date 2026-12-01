/* CMMR - Hidrografía INEGI */
(function () {
    const base = 'data/';
    const config = {
        corrientes: {titulo:'Corrientes de agua', archivos:['corriente_ag_l.geojson','corriente_ag_a.geojson'], color:'#1565c0'},
        cuerpos: {titulo:'Cuerpos de agua', archivos:['cuerpo_agua_a.geojson'], color:'#64b5f6'},
        canales: {titulo:'Canales', archivos:['canal_l.geojson','canal_a.geojson'], color:'#0097a7'},
        acueductos: {titulo:'Acueductos', archivos:['acueducto_l.geojson'], color:'#00897b', dash:'9 4 2 4'},
        presas: {titulo:'Presas', archivos:['presa_l.geojson'], color:'#37474f'},
        plantas: {titulo:'Plantas de agua', archivos:['planta_agua_a.geojson'], color:'#7e57c2'}
    };
    const pane = map.getPane('paneHidrografia') || map.createPane('paneHidrografia');
    pane.style.zIndex = 425;
    pane.style.pointerEvents = 'none';
    const renderer = L.canvas({pane:'paneHidrografia'});
    function estilo(c, f) {
        const inter = c === config.corrientes && f.properties.condicion === 'Intermitente';
        const color = inter ? '#42a5f5' : c.color;
        return {color, weight:c === config.presas ? 3 : 1.6, opacity:0.95, fillColor:color, fillOpacity:0.45, dashArray:inter?'6 4':c.dash};
    }
    window.mostrarHidrografia = async function(tipo, activo) {
        const c = config[tipo];
        if (!c) return;
        c.activo = activo;
        try {
            if (!activo) { if(c.capa) map.removeLayer(c.capa); return; }
            if (!c.capa) {
                if (!c.promesa) c.promesa = Promise.all(c.archivos.map(async archivo => {
                    const r = await fetch(base+archivo);
                    if (!r.ok) throw new Error(archivo+': HTTP '+r.status);
                    return r.json();
                })).then(datos => {
                    c.capa = L.featureGroup(datos.map(d=>L.geoJSON(d,{pane:'paneHidrografia',renderer,interactive:false,style:f=>estilo(c,f)})));
                }).finally(()=>{c.promesa=null;});
                await c.promesa;
            }
            if(c.activo && !map.hasLayer(c.capa)) c.capa.addTo(map);
        } catch(e) {
            console.error('Hidrografía:',e);
            c.activo=false;
            const check=document.getElementById('hidro_'+tipo);
            if(check) check.checked=false;
        } finally {
            if(typeof actualizarFuentesCMMR==='function') actualizarFuentesCMMR();
        }
    };
    function anillo(p, ring) {
        let dentro=false;
        for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
            const a=ring[i], b=ring[j];
            if ((a[1]>p.lat)!==(b[1]>p.lat) && p.lng<(b[0]-a[0])*(p.lat-a[1])/(b[1]-a[1])+a[0]) dentro=!dentro;
        }
        return dentro;
    }
    function poligono(p, rings) { return rings.length>0 && anillo(p,rings[0]) && !rings.slice(1).some(r=>anillo(p,r)); }
    function distancia(p, coords) {
        let min=Infinity;
        const q=map.latLngToContainerPoint(p);
        for(let i=1;i<coords.length;i++) {
            const a=map.latLngToContainerPoint([coords[i-1][1],coords[i-1][0]]);
            const b=map.latLngToContainerPoint([coords[i][1],coords[i][0]]);
            min=Math.min(min,L.LineUtil.pointToSegmentDistance(q,a,b));
        }
        return min;
    }
    function medir(p,g) {
        if(!g) return Infinity;
        const a=g.coordinates;
        switch(g.type) {
            case 'LineString': return distancia(p,a);
            case 'MultiLineString': return Math.min(...a.map(l=>distancia(p,l)));
            case 'Polygon': return poligono(p,a)?0:Infinity;
            case 'MultiPolygon': return a.some(r=>poligono(p,r))?0:Infinity;
            default:return Infinity;
        }
    }
    window.consultarHidrografia = function(p) {
        const resultados=[];
        const q=map.latLngToContainerPoint(p);
        const bounds=L.latLngBounds(map.containerPointToLatLng(q.subtract([8,8])),map.containerPointToLatLng(q.add([8,8])));
        for(const c of Object.values(config)) {
            if(!c.activo || !c.capa || !map.hasLayer(c.capa)) continue;
            let mejor=null, min=Infinity;
            c.capa.eachLayer(grupo=>grupo.eachLayer(l=>{
                if(!l.feature || !l.getBounds().intersects(bounds)) return;
                const d=medir(p,l.feature.geometry);
                if(d<=8 && d<min){min=d;mejor=l.feature;}
            }));
            if(mejor) resultados.push({titulo:c.titulo,color:estilo(c,mejor).color,propiedades:mejor.properties});
        }
        return resultados;
    };
})();
