(() => {
'use strict';
// ==================================================
// HISTORIAL METEOROLOGICO CMMR
// Lee la tabla historica `meteorologia` (Supabase / PostgREST)
// y la vista `estaciones_actuales` (solo para listar estaciones).
// La consulta se lanza sola al cambiar cualquier opcion.
// ==================================================
const SUPABASE_URL='https://quqpxsxwieqievqkccpn.supabase.co';
const SUPABASE_KEY='sb_publishable_ClvmTbRa6ursKGP0tnYgpw_9V9fe-nB';
const API=`${SUPABASE_URL}/rest/v1`;
const TABLA_ACTUALES='estaciones_actuales';
const TABLA_HISTORICO='meteorologia';
const COL_TS='timestamp';
const PAGINA=1000;          
const MAX_FILAS=40000;      
const FILAS_TABLA=50;       
const TZ='America/Monterrey';
const PALETA=['#38bdf8','#f97316','#22c55e','#a78bfa','#f43f5e','#facc15','#2dd4bf','#fb7185','#84cc16','#e879f9'];

const $=id=>document.getElementById(id);
const num=v=>v===null||v===undefined||v===''?NaN:Number(v);
const ok=Number.isFinite;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

// ---------- Acceso a datos ----------
async function consultar(tabla,params,signal){
 const qs=new URLSearchParams(params);
 const r=await fetch(`${API}/${encodeURIComponent(tabla)}?${qs}`,{headers:{apikey:SUPABASE_KEY,Accept:'application/json'},cache:'no-store',signal});
 if(!r.ok){const d=await r.text().catch(()=> '');throw Error(`Supabase ${r.status}: ${d.slice(0,300)}`);}
 return r.json();
}
function aTimestamp(v){ // segundos epoch
 if(v===null||v===undefined||v==='')return NaN;
 const n=Number(v);
 if(Number.isFinite(n))return n>1e12?n/1000:n;
 const ms=Date.parse(v);return Number.isFinite(ms)?ms/1000:NaN;
}
function normalizar(s){
 return {
  id:s.station_id??s.id,
  name:s.station_name??s.estacion??s.name??`Estacion ${s.station_id??''}`,
  ts:aTimestamp(s[COL_TS]??s.ts??s.fecha_hora),
  temp:num(s.temp??s.temperatura_c),
  hum:num(s.hum??s.humedad_pct),
  wind:num(s.wind_speed??s.wind??s.viento_kmh),
  winddir:num(s.wind_direction??s.winddir??s.direccion_viento),
  gust:num(s.wind_gust??s.gust??s.racha_viento_kmh),
  rain_day:num(s.rain_day??s.lluvia_diaria_mm),
  bar:num(s.barometer??s.bar??s.presion_hpa)
 };
}
// El filtro de fecha depende de si la columna es timestamptz o numerica.
let tipoTs='iso', tsEnMs=false;
async function detectarTipoTs(){
 try{
  const r=await consultar(TABLA_HISTORICO,{select:COL_TS,limit:'1'});
  const v=r[0]?.[COL_TS];
  if(v!==undefined&&v!==null&&/^\d+(\.\d+)?$/.test(String(v))){tipoTs='epoch';tsEnMs=Number(v)>1e12;}
 }catch(e){console.warn('No se pudo detectar tipo de timestamp',e);}
}
const valorFiltro=d=>tipoTs==='iso'?d.toISOString():String(tsEnMs?d.getTime():Math.round(d.getTime()/1000));

async function descargar(id,desde,hasta,signal,maxPaginas,progreso){
 const filas=[];let offset=0;
 for(let p=0;p<maxPaginas;p++){
  const lote=await consultar(TABLA_HISTORICO,{
   select:'*',
   station_id:`eq.${id}`,
   order:`${COL_TS}.asc`,
   and:`(${COL_TS}.gte.${valorFiltro(desde)},${COL_TS}.lte.${valorFiltro(hasta)})`,
   limit:String(PAGINA),offset:String(offset)
  },signal);
  if(!lote.length)return {filas,truncado:false};
  filas.push(...lote);offset+=lote.length;progreso(lote.length);
 }
 return {filas,truncado:true};
}

// ---------- Agregacion ----------
const media=a=>{a=a.filter(ok);return a.length?a.reduce((x,y)=>x+y,0)/a.length:NaN;};
const maximo=a=>{a=a.filter(ok);return a.length?Math.max(...a):NaN;};
function dirMedia(g){ // media vectorial (evita el salto 359 -> 0)
 let sx=0,sy=0,n=0;
 for(const r of g){if(ok(r.winddir)){const a=r.winddir*Math.PI/180;sx+=Math.sin(a);sy+=Math.cos(a);n++;}}
 if(!n)return NaN;return (Math.atan2(sx,sy)*180/Math.PI+360)%360;
}
function agrupar(rows,paso){
 if(!paso)return rows;
 const off=-new Date().getTimezoneOffset()*60000, m=new Map();
 for(const r of rows){
  if(!ok(r.ts))continue;
  const k=Math.floor((r.ts*1000-off)/paso)*paso+off;
  if(!m.has(k))m.set(k,[]);m.get(k).push(r);
 }
 return [...m.entries()].sort((a,b)=>a[0]-b[0]).map(([k,g])=>({
  ts:k/1000,
  temp:media(g.map(x=>x.temp)),hum:media(g.map(x=>x.hum)),
  wind:media(g.map(x=>x.wind)),bar:media(g.map(x=>x.bar)),
  gust:maximo(g.map(x=>x.gust)),          // racha: maximo del intervalo
  rain_day:maximo(g.map(x=>x.rain_day)),  // acumulado diario: maximo del intervalo
  winddir:dirMedia(g)
 }));
}



// ---------- Graficas ----------
Chart.defaults.color = '#cbd5e1';
Chart.defaults.borderColor = '#334155';
Chart.defaults.font.family = "'Open Sans',system-ui,sans-serif";

const charts = {};

const serie = (rows, k) =>
  rows
    .filter(r => ok(r.ts) && ok(r[k]))
    .map(r => ({ x: r.ts * 1000, y: r[k] }));

const fmtTooltip15 = ms => {
  const quince = 15 * 60 * 1000;
  const d = new Date(Math.round(ms / quince) * quince);

  return new Intl.DateTimeFormat('es-MX', {
    timeZone: TZ,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).format(d);
};

function linea(id, datasets, unidad, opts = {}) {
  const el = $(id);
  if (!el) return;

  if (charts[id]) charts[id].destroy();

  const ahora = Date.now();
  const xMax = ahora + 30 * 60 * 1000;

  // Obtener todos los tiempos válidos
  const tiempos = datasets
    .flatMap(d => d.data || [])
    .map(p => Number(p.x))
    .filter(Number.isFinite);

  const minMs = tiempos.length
    ? Math.min(...tiempos)
    : ahora;

  const maxMs = tiempos.length
    ? Math.max(...tiempos)
    : ahora;

  // Duración real de los registros
  const horasRango = (maxMs - minMs) / (60 * 60 * 1000);

  // Hasta 24 horas: eje horario
  // Más de 24 horas: eje diario
  const esMasDe24Horas = horasRango > 24;

  const cfgTiempo = esMasDe24Horas
    ? {
        unit: 'day',
        stepSize: 1,
        tooltipFormat: 'dd/MM/yyyy HH:mm',
        displayFormats: {
          day: 'dd/MM'
        }
      }
    : {
        unit: 'hour',
        stepSize: 1,
        tooltipFormat: 'dd/MM/yyyy HH:mm',
        displayFormats: {
          hour: 'HH:mm'
        }
      };

  charts[id] = new Chart(el, {
    type: 'line',

    data: {
      datasets: datasets.map(d => ({
        pointRadius: 0,
        borderWidth: 1.6,
        tension: 0.15,
        spanGaps: false,
        ...d
      }))
    },

    options: {
      responsive: true,
      maintainAspectRatio: false,
      parsing: false,
      normalized: true,
      animation: false,

      interaction: {
        mode: 'nearest',
        axis: 'x',
        intersect: false
      },

      plugins: {
        legend: {
          display: datasets.length > 1,
          labels: {
            usePointStyle: true,
            boxWidth: 8
          }
        },

        decimation: {
          enabled: true,
          algorithm: 'lttb',
          samples: 600
        },

        tooltip: {
          callbacks: {
            title: items =>
              items.length
                ? fmtTooltip15(items[0].parsed.x)
                : '',

            label: c =>
              `${c.dataset.label || ''}: ${c.parsed.y.toFixed(2)} ${unidad}`
          }
        }
      },

      scales: {
        x: {
          type: 'time',
          min: minMs,
          max: xMax,

          time: cfgTiempo,

          ticks: {
            source: 'auto',
            stepSize: 1,
            maxRotation: 0,
            autoSkip: esMasDe24Horas,
            autoSkipPadding: 24,

            callback: function(value) {
              if (esMasDe24Horas) {
                return new Date(value).toLocaleDateString('es-MX', {
                  timeZone: TZ,
                  day: '2-digit',
                  month: '2-digit'
                });
              }

              return new Date(value).toLocaleTimeString('es-MX', {
                timeZone: TZ,
                hour: '2-digit',
                minute: '2-digit',
                hourCycle: 'h23'
              });
            }
          }
        },

        y: {
          title: {
            display: true,
            text: unidad
          },
          ...(opts.y || {})
        }
      }
    }
  });
}



const DIRS=['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];
function rosa(rows){
 const cnt=Array(16).fill(0),vel=Array.from({length:16},()=>[]);let n=0;
 for(const r of rows){
  if(!ok(r.winddir)||r.winddir<0||r.winddir>360)continue;
  const i=Math.round(r.winddir/22.5)%16;cnt[i]++;n++;if(ok(r.wind))vel[i].push(r.wind);
 }
 const frec=cnt.map(c=>n?100*c/n:0);
 if(charts.chRosa)charts.chRosa.destroy();
 charts.chRosa=new Chart($('chRosa'),{
  type:'radar',
  data:{labels:DIRS,datasets:[{label:'Frecuencia (%)',data:frec,backgroundColor:'rgba(56,189,248,.35)',borderColor:'#38bdf8',borderWidth:2,pointRadius:2}]},
  options:{responsive:true,maintainAspectRatio:false,animation:false,
   plugins:{legend:{display:false},tooltip:{callbacks:{
    label:c=>`${c.parsed.r.toFixed(1)} % de los registros`,
    afterLabel:c=>{const v=vel[c.dataIndex];return v.length?`Velocidad media: ${media(v).toFixed(1)} km/h`:'';}
   }}},
   scales:{r:{beginAtZero:true,angleLines:{color:'#334155'},grid:{color:'#334155'},ticks:{backdropColor:'transparent',callback:v=>v+'%'}}}}
 });
}
function limpiarGraficas(){
 ['chTemp','chHum','chViento','chRosa','chLluvia','chPres'].forEach(k=>{if(charts[k]){charts[k].destroy();delete charts[k];}});
 $('kpis').innerHTML='';mostrarTabla();
}

// ---------- Indicadores ----------
const fmtF=ts=>new Intl.DateTimeFormat('es-MX',{timeZone:TZ,dateStyle:'short',timeStyle:'medium',hourCycle:'h23'}).format(new Date(ts*1000));
function lluviaPeriodo(rows){ // suma del maximo de rain_day por estacion y dia local
 const dias=new Map(),fd=new Intl.DateTimeFormat('en-CA',{timeZone:TZ});
 for(const r of rows){
  if(!ok(r.ts)||!ok(r.rain_day))continue;
  const k=`${r.id}|${fd.format(new Date(r.ts*1000))}`;
  dias.set(k,Math.max(dias.get(k)??0,r.rain_day));
 }
 return [...dias.values()].reduce((a,b)=>a+b,0);
}
function kpis(rows,nEst,truncado){
 const val=k=>rows.map(r=>r[k]).filter(ok);
 const tx=val('temp'),gx=val('gust'),t=rows.map(r=>r.ts).filter(ok);
 const caja=(t1,v,s)=>`<div class="col-6 col-lg"><div class="bg-secondary rounded p-3 h-100"><span class="small text-uppercase opacity-75">${t1}</span><h5 class="mb-0 mt-1">${v}</h5><small class="opacity-75">${s||'&nbsp;'}</small></div></div>`;
 $('kpis').innerHTML=
  caja('Registros',rows.length.toLocaleString('es-MX'),truncado?'⚠ truncado al tope de descarga':`${nEst} estación${nEst===1?'':'es'}`)+
  caja('Periodo real',t.length?fmtF(Math.min(...t)).split(',')[0]:'—',t.length?`a ${fmtF(Math.max(...t))}`:'')+
  caja('Temp. máx / mín',tx.length?`${Math.max(...tx).toFixed(1)} / ${Math.min(...tx).toFixed(1)} °C`:'—','')+
  caja('Racha máxima',gx.length?`${Math.max(...gx).toFixed(1)} km/h`:'—','')+
  caja('Lluvia del periodo',`${lluviaPeriodo(rows).toFixed(1)} mm`,nEst>1?'suma de todas las estaciones':'suma de máximos diarios');
}

// ---------- Tabla: base de datos historica ----------
let crudo=[],pagina=0;
const LIMITE_FILAS=20;
const f1=(v,d=1)=>ok(v)?v.toFixed(d):'—';
function mostrarTabla(){
 const tb=$('tabla').querySelector('tbody'),total=crudo.length,paginas=Math.max(1,Math.ceil(total/LIMITE_FILAS));
 pagina=Math.min(Math.max(0,pagina),paginas-1);
 const ini=total-pagina*LIMITE_FILAS;
 const fin=Math.max(0,ini-LIMITE_FILAS);
 let html='',n=1;
 for(let i=ini-1;i>=fin;i--,n++){
  const r=crudo[i];
  html+=`<tr><td>${n}</td><td>${esc(r.name)}</td><td>${fmtF(r.ts)}</td><td>${f1(r.temp)}</td><td>${f1(r.hum,0)}</td><td>${f1(r.wind)}</td><td>${f1(r.winddir,0)}</td><td>${f1(r.gust)}</td><td>${f1(r.rain_day)}</td><td>${f1(r.bar)}</td></tr>`;
 }
 tb.innerHTML=html||'<tr><td colspan="10" class="text-center opacity-75">Sin registros</td></tr>';
 if($('tablaInfo'))$('tablaInfo').textContent=total?`(${total.toLocaleString('es-MX')} registros)`:'';
 if($('pagTxt'))$('pagTxt').textContent=total?`Página ${pagina+1} de ${paginas.toLocaleString('es-MX')}`:'—';
 if($('pagPrev'))$('pagPrev').disabled=pagina<=0;
 if($('pagNext'))$('pagNext').disabled=pagina>=paginas-1;
}

// ---------- Interfaz ----------
let ac=null,estaciones=[],timerAuto=null;
function estado(t,err){const e=$('estado');e.textContent=t;e.className='mt-3 small '+(err?'text-danger':'text-white-50');}
function aLocalInput(d){const p=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;}
function rango(){
 const v=$('rango').value;
 if(v==='custom'){
  const d=new Date($('desde').value),h=new Date($('hasta').value);
  if(isNaN(d)||isNaN(h)||d>=h)throw Error('Revisa las fechas: "Desde" debe ser anterior a "Hasta".');
  return [d,h];
 }
 const h=new Date();return [new Date(h-Number(v)*3600e3),h];
}
function pasoAuto(desde,hasta,multi){
 const h=(hasta-desde)/3600e3;
 if(multi)return h<=24?600000:h<=168?3600000:86400000; // varias estaciones: menos puntos
 return h<=24?0:h<=72?600000:h<=720?3600000:86400000;
}
async function consultarHistorial(){
 let desde,hasta;
 try{[desde,hasta]=rango();}catch(e){estado(e.message,true);return;}
 const sel=$('estacion').value;
 const lista=sel==='all'?estaciones:estaciones.filter(s=>String(s.id)===sel);
 if(!lista.length)return;
 if(ac)ac.abort();
 const mio=ac=new AbortController();
 $('csv').disabled=true;estado('Consultando…');
 const to=setTimeout(()=>mio.abort(),90000);
 try{
  const maxPag=Math.max(2,Math.floor(MAX_FILAS/PAGINA/lista.length));
  let bajadas=0;
  const res=await Promise.all(lista.map(s=>descargar(s.id,desde,hasta,mio.signal,maxPag,n=>{bajadas+=n;estado(`Descargando… ${bajadas.toLocaleString('es-MX')} registros`);})));
  if(mio!==ac)return; // llego otra consulta mas reciente
  const truncado=res.some(r=>r.truncado);
  // Se conserva el nombre de la lista de estaciones para etiquetar todo igual
  const nombre=new Map(lista.map(s=>[String(s.id),s.name]));
  crudo=res.flatMap(r=>r.filas).map(normalizar).filter(r=>ok(r.ts)).map(r=>({...r,name:nombre.get(String(r.id))??r.name}));
  crudo.sort((a,b)=>a.ts-b.ts);pagina=0;
  if(!crudo.length){limpiarGraficas();estado('No hay registros para esa selección y periodo.',true);return;}

  const multi=lista.length>1;
  let paso=$('agrupar').value;paso=paso==='auto'?pasoAuto(desde,hasta,multi):Number(paso);
  // una serie por estacion (solo las que tienen datos)
  const porEst=lista.map((s,i)=>({s,color:PALETA[i%PALETA.length],rows:agrupar(crudo.filter(r=>String(r.id)===String(s.id)),paso)})).filter(e=>e.rows.length);
  const ds=(k,extra={})=>porEst.map(e=>({label:e.s.name,data:serie(e.rows,k),borderColor:e.color,backgroundColor:e.color+'33',...extra}));
  linea('chTemp',ds('temp'),'°C');
  linea('chHum',ds('hum'),'%',{y:{min:0,max:100}});
if(multi)linea('chViento',ds('gust'),'km/h',{y:{beginAtZero:true}});
  else linea('chViento',[
   {label:'Racha',data:serie(porEst[0].rows,'gust'),borderColor:'#f43f5e'},
   {label:'Velocidad',data:serie(porEst[0].rows,'wind'),borderColor:'#60a5fa',borderDash:[4,3]}],'km/h',{y:{beginAtZero:true}});
  linea('chLluvia',ds('rain_day',{stepped:true,fill:!multi}),'mm',{y:{beginAtZero:true}});
  linea('chPres',ds('bar'),'hPa');
  rosa(crudo);
  kpis(crudo,porEst.length,truncado);
  mostrarTabla();
  const lbl={0:'datos crudos',600000:'promedio 10 min',3600000:'promedio 1 h',86400000:'promedio diario'}[paso];
  estado(`${multi ? 'Todas las estaciones cargadas.' : `${lista[0].name} cargada.`}${truncado ? ' Periodo parcial por límite de descarga.' : ''}`, truncado);
  $('csv').disabled=false;
 }catch(e){
  if(mio!==ac)return;
  console.error(e);
  estado(e.name==='AbortError'?'La consulta tardó demasiado o fue cancelada.':`Error: ${e.message}`,true);
 }finally{clearTimeout(to);}
}
// Consulta automatica al cambiar cualquier opcion (con pequeña espera)
function programar(){clearTimeout(timerAuto);timerAuto=setTimeout(consultarHistorial,250);}

function csv(){
 const cols=['estacion','ts_iso','fecha_local','temp','hum','wind','winddir','gust','rain_day','bar'];
 const fila=r=>[r.name,new Date(r.ts*1000).toISOString(),fmtF(r.ts),...cols.slice(3).map(k=>ok(r[k])?r[k]:'')].map(x=>`"${String(x).replace(/"/g,'""')}"`).join(',');
 const blob=new Blob(['﻿'+cols.join(',')+'\n'+crudo.map(fila).join('\n')],{type:'text/csv;charset=utf-8'});
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);
 a.download=`historial_${$('estacion').value==='all'?'todas':$('estacion').value}_${new Date().toISOString().slice(0,10)}.csv`;a.click();
 setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}
async function iniciar(){
 const h=new Date();$('hasta').value=aLocalInput(h);$('desde').value=aLocalInput(new Date(h-7*864e5));
 $('rango').addEventListener('change',()=>{document.querySelectorAll('.custom').forEach(e=>e.hidden=$('rango').value!=='custom');programar();});
 ['estacion','agrupar','desde','hasta'].forEach(id=>$(id).addEventListener('change',programar));
 $('csv').addEventListener('click',csv);
 $('pagPrev').addEventListener('click',()=>{pagina--;mostrarTabla();});
 $('pagNext').addEventListener('click',()=>{pagina++;mostrarTabla();});
 try{
  await detectarTipoTs();
  estaciones=(await consultar(TABLA_ACTUALES,{select:'*',order:'station_id.asc'})).map(normalizar);
  estaciones.sort((a,b)=>a.name.localeCompare(b.name,'es',{sensitivity:'base'}));
  if(!estaciones.length)throw Error('La vista estaciones_actuales no devolvió estaciones.');
  $('estacion').innerHTML=`<option value="all">Todas las estaciones (${estaciones.length})</option>`+
   estaciones.map(s=>`<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('');
  consultarHistorial();
 }catch(e){console.error(e);estado(`No se pudo cargar la lista de estaciones: ${e.message}`,true);}
}
iniciar();
})();
