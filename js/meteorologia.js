(() => {
'use strict';
// ==================================================
// CONEXION DIRECTA A SUPABASE (REST / PostgREST)
// estaciones_actuales: vista con la medicion mas reciente por estacion
// meteorologia: tabla historica
// ==================================================
const SUPABASE_URL='https://quqpxsxwieqievqkccpn.supabase.co';
const SUPABASE_KEY='sb_publishable_ClvmTbRa6ursKGP0tnYgpw_9V9fe-nB';
const API=`${SUPABASE_URL}/rest/v1`;
const TABLA_ACTUALES='estaciones_actuales';
const TABLA_HISTORICO='meteorologia';

function supabaseHeaders(){
 return {
  'apikey':SUPABASE_KEY,
  'Accept':'application/json'
 };
}
async function consultarSupabase(tabla,parametros={},signal){
 const qs=new URLSearchParams(parametros);
 const url=`${API}/${encodeURIComponent(tabla)}?${qs.toString()}`;
 const r=await fetch(url,{method:'GET',headers:supabaseHeaders(),cache:'no-store',signal});
 if(!r.ok){
  const detalle=await r.text().catch(()=> '');
  throw Error(`Supabase ${r.status} ${r.statusText}: ${detalle.slice(0,700)}`);
 }
 return r.json();
}
function aTimestamp(v){
 if(v===null||v===undefined||v==='')return NaN;
 if(typeof v==='number')return v>1e12?v/1000:v;
 const n=Number(v);
 if(Number.isFinite(n))return n>1e12?n/1000:n;
 const ms=Date.parse(v);
 return Number.isFinite(ms)?ms/1000:NaN;
}
function normalizarEstacion(s){
 const ts=aTimestamp(s.timestamp??s.ts??s.fecha_hora);
 return {
  ...s,
  id:s.station_id??s.id,
  name:s.station_name??s.estacion??s.name??`Estacion ${s.station_id??''}`,
  lat:num(s.latitude??s.latitud??s.lat),
  lon:num(s.longitude??s.longitud??s.lon),
  ts,
  active:Number.isFinite(ts),
  temp:num(s.temp??s.temperatura_c),
  hum:num(s.hum??s.humedad_pct),
  wind:num(s.wind_speed??s.wind??s.viento_kmh),
  winddir:num(s.wind_direction??s.winddir??s.direccion_viento),
  gust:num(s.wind_gust??s.gust??s.racha_viento_kmh),
  rain_day:num(s.rain_day??s.lluvia_diaria_mm),
  bar:num(s.barometer??s.bar??s.presion_hpa)
 };
}
const cfg={temp:['Temperatura','°C',[-5,0,10,20,30,40],['#313695','#4575b4','#74add1','#fee090','#fdae61','#d73027']],hum:['Humedad','%',[0,20,40,60,80,100],['#a6611a','#dfc27d','#f5f5dc','#80cdc1','#35978f','#01665e']],wind:['Viento','km/h',[0,20,40,60,80,100],['#2196f3','#4caf50','#ffeb3b','#ff9800','#f44336','#9c27b0']],gust:['Rachas','km/h',[0,20,40,60,80,100],['#2196f3','#4caf50','#ffeb3b','#ff9800','#f44336','#9c27b0']],winddir:['Dirección','°'],rain_day:['Precipitación diaria','mm',[0,1,5,10,25,50],['#ffffff','#c6dbef','#9ecae1','#4292c6','#08519c','#08306b']],bar:['Presión','hPa',[980,990,1000,1010,1020,1030],['#542788','#998ec3','#d8daeb','#d9f0d3','#7fbf7b','#1b7837']]};
let points, surface, legend, timer, request, stations=[], variable=null, enabled=false, failed=false;
const num=v=>v===null||v===undefined||v===''?NaN:Number(v);
const esc=v=>String(v??'Sin datos').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(v,u='')=>Number.isFinite(num(v))?`${num(v).toFixed(2)} ${u}`:'Sin datos';
const fresh=s=>!failed&&s.active===true&&!s.error&&Number.isFinite(num(s.ts))&&Date.now()/1000-num(s.ts)<=1800&&Date.now()/1000-num(s.ts)>=-60;
function init(){if(typeof map==='undefined')throw Error('No se encontró map');if(!map.getPane('meteoWindPane')){map.createPane('meteoWindPane');map.getPane('meteoWindPane').style.zIndex='8000';map.getPane('meteoWindPane').style.pointerEvents='none';}if(!map.getPane('meteoStationsPane')){map.createPane('meteoStationsPane');map.getPane('meteoStationsPane').style.zIndex='10000';}if(!map.getPane('meteoStationsTooltipPane')){map.createPane('meteoStationsTooltipPane');map.getPane('meteoStationsTooltipPane').style.zIndex='10010';}if(!map.getPane('meteoStationsPopupPane')){map.createPane('meteoStationsPopupPane');map.getPane('meteoStationsPopupPane').style.zIndex='10020';map.getPane('meteoStationsPopupPane').style.pointerEvents='auto';}if(!points){points=L.layerGroup();surface=L.layerGroup().addTo(map);legend=L.control({position:'bottomright'});legend.onAdd=()=>{const d=L.DomUtil.create('div');d.style.cssText='background:white;color:#222;padding:10px;border-radius:5px;max-width:230px;font-size:12px';return d;};}}
function popup(s){return `<b>${esc(s.name)}</b><hr>${Object.entries(cfg).map(([k,c])=>`${c[0]}: <b>${fmt(s[k],c[1])}</b>`).join('<br>')}<hr>Medición: ${Number.isFinite(num(s.ts))?esc(new Date(num(s.ts)*1000).toLocaleString('es-MX',{timeZone:'America/Monterrey'})):'Sin datos'}<br>${fresh(s)?'Reciente':'No reciente / sin actualización'}`;}
function color(v,c,lo,hi){const t=Math.max(0,Math.min(1,(v-lo)/(hi-lo)))*(c[3].length-1),i=Math.min(c[3].length-2,Math.floor(t)),f=t-i;const a=parseInt(c[3][i].slice(1),16),b=parseInt(c[3][i+1].slice(1),16);return [16,8,0].map(k=>Math.round(((a>>k)&255)*(1-f)+((b>>k)&255)*f));}
const BUFFER=5000;
function distanceHull(x,y,h){const k=111195, kx=k*Math.cos(y*Math.PI/180);let best=Infinity;for(let i=0;i<h.length;i++){const a=h[i],b=h[(i+1)%h.length],ax=(a[0]-x)*kx,ay=(a[1]-y)*k,bx=(b[0]-x)*kx,by=(b[1]-y)*k,dx=bx-ax,dy=by-ay,t=Math.max(0,Math.min(1,-(ax*dx+ay*dy)/(dx*dx+dy*dy||1)));best=Math.min(best,Math.hypot(ax+t*dx,ay+t*dy));}return best;}
function hull(p){const a=p.map(s=>[s.lon,s.lat]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);const cross=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);const half=a=>{let h=[];for(const x of a){while(h.length>=2&&cross(h[h.length-2],h[h.length-1],x)<=0)h.pop();h.push(x);}return h;};return half(a).slice(0,-1).concat(half([...a].reverse()).slice(0,-1));}
function inside(x,y,h){let yes=false;for(let i=0,j=h.length-1;i<h.length;j=i++){const [a,b]=h[i],[c,d]=h[j];if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)yes=!yes;}return yes;}
// Kriging ordinario: sistema aumentado [Gamma 1; 1^T 0].
// Distancias locales en metros; alcance fijo de 18 km, sin pepita.
const RES=700, RANGE=18000, NUGGET=0;
function solve(A,b){
 const m=A.map((r,i)=>[...r,b[i]]), n=b.length;
 for(let k=0;k<n;k++){
  let q=k;for(let i=k+1;i<n;i++)if(Math.abs(m[i][k])>Math.abs(m[q][k]))q=i;
  if(Math.abs(m[q][k])<1e-12)throw Error('Sistema Kriging singular');
  [m[k],m[q]]=[m[q],m[k]];const pivot=m[k][k];for(let j=k;j<=n;j++)m[k][j]/=pivot;
  for(let i=0;i<n;i++)if(i!==k){const f=m[i][k];for(let j=k;j<=n;j++)m[i][j]-=f*m[k][j];}
 }return m.map(r=>r[n]);
}
function kriging(p,key){
 const lat0=p.reduce((a,s)=>a+s.lat,0)/p.length, lon0=p.reduce((a,s)=>a+s.lon,0)/p.length;
 const rad=Math.PI/180, R=6371008.8;
 const xy=(lat,lon)=>[(lon-lon0)*rad*R*Math.cos(lat0*rad),(lat-lat0)*rad*R];
 const sites=p.map(s=>({xy:xy(s.lat,s.lon),z:num(s[key])}));
 const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
 const gamma=d=>{if(d<1e-7)return 0;const u=Math.min(1,d/RANGE);return NUGGET+(1-NUGGET)*(1.5*u-.5*u*u*u);};
 const n=sites.length;
 const A=sites.map(a=>[...sites.map(b=>gamma(dist(a.xy,b.xy))),1]);A.push([...Array(n).fill(1),0]);
 // Simetría: resolver una vez para los coeficientes de predicción.
 const coeff=solve(A,[...sites.map(s=>s.z),0]);
 return (lat,lon)=>{const q=xy(lat,lon);let v=coeff[n];for(let i=0;i<n;i++)v+=coeff[i]*gamma(dist(q,sites[i].xy));return v;};
}
function hora(ts){return new Intl.DateTimeFormat('es-MX',{timeZone:'America/Monterrey',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(ts*1000));}
function horaLeyenda(p) {
    if (!p || !p.length) return '';

    const fechas = [...new Set(p.map(s => s.fecha).filter(Boolean))].sort();
    const horas = p.map(s => s.hora).filter(Boolean).sort();

    if (!horas.length) return '';

    const fechaTexto = fechas.length === 1
        ? fechas[0]
        : `${fechas[0]} – ${fechas[fechas.length - 1]}`;

    const horaTexto = horas[0] === horas[horas.length - 1]
        ? horas[0]
        : `${horas[0]} – ${horas[horas.length - 1]}`;

    return `
        <div style="margin-top:4px">
            Fecha: ${fechaTexto}<br>
            Hora: ${horaTexto} h
        </div>
    `;
}
function datosHover(s){return Object.entries(cfg).map(([k,c])=>`${c[0]}: <b>${fmt(s[k],c[1])}</b>`).join('<br>')+`<br><small>Hora: ${Number.isFinite(num(s.ts))?hora(num(s.ts))+' h':'Sin datos'}<br>${fresh(s)?'Medición reciente':'Sin actualización reciente'}</small>`;}
// leaflet-velocity usa componentes hacia este/norte en m/s.
function renderWind(d){
 const p=stations.filter(s=>fresh(s)&&Number.isFinite(num(s.wind))&&num(s.wind)>=0&&Number.isFinite(num(s.winddir))&&num(s.winddir)>=0&&num(s.winddir)<=360).map(s=>{const a=num(s.winddir)*Math.PI/180,v=num(s.wind)/3.6;return {...s,u:-v*Math.sin(a),v:-v*Math.cos(a)};});
 const h=hull(p);if(p.length<3||h.length<3){d.innerHTML+='Datos recientes insuficientes.';return;}
 if(typeof L.velocityLayer!=='function'){d.innerHTML+='No se pudo cargar leaflet-velocity.';return;}
 try{
 const u=kriging(p,'u'),v=kriging(p,'v'),ys=h.map(q=>q[1]),xs=h.map(q=>q[0]),py=BUFFER/111195,px=py/Math.cos(Math.max(...ys.map(Math.abs))*Math.PI/180);
 const west=Math.min(...xs)-px,east=Math.max(...xs)+px,south=Math.min(...ys)-py,north=Math.max(...ys)+py;
 const nx=100,ny=100,dx=(east-west)/(nx-1),dy=(north-south)/(ny-1),U=[],V=[];
 for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){const lat=north-j*dy,lon=west+i*dx;const dist=inside(lon,lat,h)?0:distanceHull(lon,lat,h);if(dist>BUFFER){U.push(null);V.push(null);}else{U.push(u(lat,lon));V.push(v(lat,lon));}}
 const header={parameterCategory:2,lo1:west,la1:north,lo2:east,la2:south,nx,ny,dx,dy,scanMode:0,refTime:new Date(Math.max(...p.map(s=>num(s.ts)))*1000).toISOString(),forecastTime:0,parameterUnit:'m.s-1'};
 const max=Math.max(1,...p.map(s=>num(s.wind)/3.6));
 const windLayer=L.velocityLayer({paneName:'meteoWindPane',displayValues:false,data:[{header:{...header,parameterNumber:2},data:U},{header:{...header,parameterNumber:3},data:V}],minVelocity:0,maxVelocity:max,velocityScale:0.006,particleAge:110,lineWidth:3.5,particleMultiplier:0.003,frameRate:25,opacity:1,colorScale:cfg.wind[3]});windLayer.addTo(map);
 d.innerHTML='<b>Viento: Velocidad · Dirección · Rachas</b><div style="height:12px;background:linear-gradient(to right,'+cfg.wind[3].join(',')+')"></div><div style="display:flex;justify-content:space-between"><span>0 km/h</span><span>'+(max*3.6).toFixed(2)+' km/h</span></div>'+horaLeyenda(p);
 }catch(e){console.error('Viento CMMR',e);d.innerHTML+='Campo de viento no disponible.';}
}
function render(){init();points.clearLayers();surface.clearLayers();legend.remove();if(enabled||variable){points.addTo(map);for(const s of stations){const marker=L.circleMarker([s.lat,s.lon],{pane:'meteoStationsPane',radius:8,color:'#fff',weight:2,fillColor:fresh(s)?'#0284c7':'#777',fillOpacity:1}).bindTooltip(datosHover(s),{pane:'meteoStationsTooltipPane',direction:'top',offset:[0,-8],opacity:1}).bindPopup(popup(s),{pane:'meteoStationsPopupPane',autoPan:false,keepInView:false,closeOnClick:true,maxWidth:300,maxHeight:240,offset:[0,-10]}).addTo(points);if(variable){const label=!fresh(s)?'Sin datos recientes':(variable==='winddir'?`${fmt(s.wind,'km/h')} · ${fmt(s.winddir,'°')}`:fmt(s[variable],cfg[variable][1]));const icon=L.divIcon({className:'meteo-value-label',html:`<span style="display:inline-block;background:white;color:#172554;border:1px solid #64748b;border-radius:4px;padding:2px 5px;font-size:12px;font-weight:700;white-space:nowrap;transform:translateX(-50%);box-shadow:0 1px 3px #0003">${esc(label)}</span>`,iconSize:[0,0],iconAnchor:[0,-12]});L.marker([s.lat,s.lon],{pane:'meteoStationsPane',icon,interactive:false,keyboard:false,zIndexOffset:1000}).addTo(points);}}}else points.remove();if(!variable)return;const c=cfg[variable],p=stations.filter(s=>fresh(s)&&Number.isFinite(num(s[variable])));legend.addTo(map);const d=legend.getContainer();d.innerHTML=`<b>${c[0]} (${c[1]})</b><br>`;if(variable==='winddir'){renderWind(d);return;}
const h=hull(p);if(p.length<3||h.length<3){d.innerHTML+='Datos recientes insuficientes para Kriging.';return;}const xs=h.map(a=>a[0]),ys=h.map(a=>a[1]),padY=BUFFER/111195,padX=padY/Math.cos(Math.max(...ys.map(Math.abs))*Math.PI/180),w=Math.min(...xs)-padX,e=Math.max(...xs)+padX,s=Math.min(...ys)-padY,n=Math.max(...ys)+padY;let predict;try{predict=kriging(p,variable);}catch(err){d.innerHTML+='Kriging no disponible: geometría singular.';console.error(err);return;}const vals=p.map(s=>num(s[variable])), min=Math.min(...vals),max=Math.max(...vals),mid=(min+max)/2,span=Math.max(max-min,.02),lo=mid-span/2,hi=mid+span/2;const canvas=document.createElement('canvas');canvas.width=canvas.height=RES;const ctx=canvas.getContext('2d');const img=ctx.createImageData(RES,RES);const sw=map.options.crs.project(L.latLng(s,w)),ne=map.options.crs.project(L.latLng(n,e));for(let j=0;j<RES;j++)for(let i=0;i<RES;i++){const ll=map.options.crs.unproject(L.point(sw.x+(i+.5)/RES*(ne.x-sw.x),ne.y-(j+.5)/RES*(ne.y-sw.y)));const inner=inside(ll.lng,ll.lat,h);const distance=inner?0:distanceHull(ll.lng,ll.lat,h);if(distance>=BUFFER)continue;const t=distance/BUFFER;const alpha=1-t*t*(3-2*t);let v=predict(ll.lat,ll.lng);if(variable==='hum')v=Math.max(0,Math.min(100,v));if(['wind','gust','rain_day'].includes(variable))v=Math.max(0,v);const rgb=color(v,c,lo,hi),k=(j*RES+i)*4;img.data.set([...rgb,Math.round(255*alpha)],k);}ctx.putImageData(img,0,0);L.imageOverlay(canvas.toDataURL(),[[s,w],[n,e]],{opacity:.7,interactive:false}).addTo(surface);d.innerHTML+=`<div style="height:12px;background:linear-gradient(to right,${c[3].join(',')})"></div><div style="display:flex;justify-content:space-between"><span>${lo.toFixed(2)}</span><span>${hi.toFixed(2)}</span></div>`+horaLeyenda(p);}
async function refresh(){
 if(request||(!enabled&&!variable))return;
 const ac=new AbortController();request=ac;
 const timeout=setTimeout(()=>ac.abort(),20000);
 try{
  // La vista entrega una fila (la mas reciente) por station_id.
  const filas=await consultarSupabase(TABLA_ACTUALES,{
   'select':'*',
   'order':'station_id.asc'
  },ac.signal);
  if(!Array.isArray(filas))throw Error('La respuesta de estaciones_actuales no es un arreglo.');
  stations=filas.map(normalizarEstacion)
   .filter(s=>Number.isFinite(s.lat)&&Number.isFinite(s.lon)&&Math.abs(s.lat)<=90&&Math.abs(s.lon)<=180);
  failed=false;
 }catch(e){
  failed=true;
  console.error('Conexion Supabase CMMR:',e);
 }finally{
  clearTimeout(timeout);request=null;render();
 }
}

// Consulta historica opcional:
// window.consultarHistoricoMeteorologia(stationId, '2026-12-01T00:00:00Z', '2026-12-04T23:59:59Z')
// Devuelve los registros de meteorologia ordenados cronologicamente.
window.consultarHistoricoMeteorologia=async function(stationId,desde,hasta,limite=5000){
 const filtros={
  'select':'*',
  'station_id':`eq.${stationId}`,
  'order':'timestamp.asc',
  'limit':String(Math.max(1,Math.min(Number(limite)||5000,10000)) )
 };
 if(desde)filtros['timestamp']=`gte.${desde}`;
 if(hasta)filtros['timestamp']=filtros['timestamp']?`${filtros['timestamp']}`:undefined;
 // PostgREST admite un solo filtro por columna; para rango se usa and().
 if(desde&&hasta){
  delete filtros['timestamp'];
  filtros['and']=`(timestamp.gte.${desde},timestamp.lte.${hasta})`;
 }else if(hasta){
  filtros['timestamp']=`lte.${hasta}`;
 }
 const datos=await consultarSupabase(TABLA_HISTORICO,filtros);
 return datos.map(normalizarEstacion);
};
function update(){render();clearInterval(timer);if(enabled||variable){refresh();timer=setInterval(refresh,60000);}}
window.mostrarMeteorologia=v=>{enabled=v;update();};window.mostrarVariableMeteo=el=>{document.querySelectorAll('.meteo-variable').forEach(x=>{if(x!==el)x.checked=false;});variable=el.checked?el.value:null;update();};
})();
