/* CMMR — Consulta de folios. Complemento: no sustituye captura.js. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  if (!$('panelFolios')) return;
  const TABLA = 'servicios', PK = 'OBJECTID';
  const URL = 'https://quqpxsxwieqievqkccpn.supabase.co';
  const PUBLIC_KEY = 'sb_publishable_ClvmTbRa6ursKGP0tnYgpw_9V9fe-nB';
  let db, perfil = null, registro = null, catalogo = [], editando = false;
  let ocupado = false, anterior = false, siguiente = false, version = 0;
  let mapa = null, marcador = null, controles = new Map();
  const ESTACIONES = ['ECO 1','ECO 2','ECO 3','ECO 4','ECO 5'];
  const CAMPOS = [
    ['FECHA','Fecha','fecha'],
    ['SUBCOMANDANTE','Subcomandante / Turno','select', [
      'César Abraham Chavira Luevanos','Hugo Alejandro Paredes Moreno','Jaime Santillán Luna']],
    ['NO_ESTACION','Estación','select',ESTACIONES],
    ['TS','Tipo de servicio','ts'],
    ['HORA_SALIDA_UNIDAD','Hora salida de unidad','time'],
    ['HORA_LLEGADA_UNIDAD','Hora llegada de unidad','time'],
    ['TERMINO_SERVICIO','Término del servicio','time'],
    ['NOMBRE_REPORTANTE','Nombre del reportante','text'],
    ['TELEFONO','Teléfono','tel'],
    ['CALLE','Calle y número','text'],
    ['COLONIA','Colonia','text'],
    ['ENTRECALLES','Entre calles','text'],
    ['UNIDAD_PARTICIPAN','Unidades participantes','text'],
    ['PERSONAL_OPERATIVO','Personal operativo','textarea'],
    ['ESTACION_QUE_APOYA','Estaciones de apoyo','multiple',ESTACIONES],
    ['CORPORACIONES_PARTICIPAN','Corporaciones participantes','multiple',
      ['AMD','CRUZ ROJA','SECOPE','CFE','DMMA','SEDENA','CEPC','CMOP','VIALIDAD','CONAFOR','SERV. PUB.','SEG. PUB.','CONAGUA','GNA','PE','FGR','PID','SEEM','CAPUDE','TELMEX','OTRAS']],
    ['NARRATIVA_HECHOS','Narrativa de los hechos','textarea'],
    ['CAPTURA_REGISTRO','Captura del registro','text'],
    ['x','Longitud (x)','number'],
    ['y','Latitud (y)','number']
  ];
  const msg = (t, tipo='secondary') => {
    $('folioEstado').textContent = t;
    $('folioEstado').className = 'small mt-3 mb-0 text-' + tipo;
  };
  const globalAdmin = p => p && p.rol === 'ADMIN' && p.estacion === 'CMMR';
  const permitido = p => p && p.activo &&
    (globalAdmin(p) || ESTACIONES.includes(p.estacion));

  function interfaz() {
    const permitidoAhora = Boolean(permitido(perfil));
    const nav = permitidoAhora && !ocupado && !editando;
    $('folioBuscar').disabled = !nav;
    $('folioConsultar').disabled = !nav;
    $('folioPrimero').disabled = !nav || (Boolean(registro) && !anterior);
    $('folioUltimo').disabled = !nav || (Boolean(registro) && !siguiente);
    $('folioAnterior').disabled = !nav || !registro || !anterior;
    $('folioSiguiente').disabled = !nav || !registro || !siguiente;
    $('folioNuevo').disabled = ocupado;
    $('folioModificar').hidden = editando;
    $('folioModificar').disabled = !permitidoAhora || ocupado || !registro;
    $('folioActualizar').hidden = !editando;
    $('folioActualizar').disabled = ocupado || !permitidoAhora;
    $('folioCancelar').hidden = !editando;
    $('folioCancelar').disabled = ocupado;
    $('folioModo').textContent = editando ? 'Modificación' : 'Consulta';
    $('folioModo').className = 'badge ' + (editando ? 'bg-warning text-dark' : 'bg-secondary');
    for (const [k, item] of controles) {
      item.el.disabled = !editando || ocupado || !permitidoAhora ||
        (k === 'NO_ESTACION' && !globalAdmin(perfil));
    }
    if (marcador && marcador.dragging) {
      if (editando && !ocupado && permitidoAhora) marcador.dragging.enable();
      else marcador.dragging.disable();
    }
  }

  function limpiar() {
    limpiarFotos();
    registro = null; editando = false; anterior = false; siguiente = false;
    controles.clear();
    $('folioCampos').replaceChildren();
    $('folioCoordenadas').replaceChildren();
    $('folioActual').textContent = 'Sin folio';
    $('folioBuscar').value = '';
    $('formFolio').hidden = true;
    $('formServicio').hidden = false;
    if (marcador && mapa) { mapa.removeLayer(marcador); marcador = null; }
    // El formulario de captura conserva sus datos y manejadores originales.
    window.dispatchEvent(new Event('resize'));
    interfaz();
  }

  async function obtenerPerfil() {
    const {data: {user}, error} = await db.auth.getUser();
    if (error || !user) return null;
    const {data, error: pe} = await db.from('usuarios_cmmr')
      .select('usuario,estacion,rol,activo').eq('usuario_id', user.id).maybeSingle();
    if (pe) throw pe;
    return data && permitido(data) ? {...data, uid:user.id} : null;
  }
  async function verificarSesion() {
    const n = ++version;
    try {
      const nuevo = await obtenerPerfil();
      if (n !== version) return;
      if (!nuevo || (perfil && (perfil.uid !== nuevo.uid ||
        perfil.estacion !== nuevo.estacion || perfil.rol !== nuevo.rol))) {
        perfil = nuevo;
        limpiar();
      } else perfil = nuevo;
      if (!perfil) msg('Inicia sesión con un perfil operativo o administrador autorizado.');
      else if (!registro) msg('Escribe un folio o selecciona Primero / Último.');
    } catch(e) {
      if (n !== version) return;
      perfil = null; limpiar();
      msg('No se pudo validar el perfil: ' + e.message,'danger');
    } finally { if (n === version) interfaz(); }
  }

  function consulta(p, columnas='*') {
    let q = db.from(TABLA).select(columnas);
    if (!globalAdmin(p)) q = q.eq('NO_ESTACION',p.estacion);
    return q;
  }
  async function ejecutar(q) {
    const {data,error} = await q;
    if (error) throw error;
    return data;
  }
  async function cargarCatalogo() {
    const rows = await ejecutar(db.from('tipos_servicio')
      .select('ts,servicios,prioridad,zona').order('prioridad').order('ts'));
    catalogo = rows || [];
  }
  async function limites(p,r) {
    const [a,b] = await Promise.all([
      ejecutar(consulta(p,PK).lt(PK,r[PK]).order(PK,{ascending:false}).limit(1)),
      ejecutar(consulta(p,PK).gt(PK,r[PK]).order(PK,{ascending:true}).limit(1))
    ]);
    anterior = Boolean(a?.length); siguiente = Boolean(b?.length);
  }

  async function navegar(accion) {
    if (ocupado || editando || !permitido(perfil)) return;
    let valor = $('folioBuscar').value.trim();
    if (accion === 'buscar' && (!/^\d+$/.test(valor) || Number(valor) <= 0 || !Number.isSafeInteger(Number(valor)))) {
      msg('Escribe un folio numérico válido.','warning'); return;
    }
    if (['anterior','siguiente'].includes(accion) && !registro) return;
    ocupado = true; interfaz(); msg('Consultando servicios...');
    const n = version;
    try {
      const p = await obtenerPerfil();
      if (n !== version) return;
      if (!p || p.uid !== perfil?.uid) { perfil = null; limpiar(); throw Error('Sesión no autorizada.'); }
      perfil = p;
      let q = consulta(p);
      if (accion === 'buscar') q = q.eq(PK,valor);
      else if (accion === 'anterior') q = q.lt(PK,registro[PK]).order(PK,{ascending:false});
      else if (accion === 'siguiente') q = q.gt(PK,registro[PK]).order(PK,{ascending:true});
      else q = q.order(PK,{ascending:accion === 'primero'});
      const r = await ejecutar(q.limit(1).maybeSingle());
      if (n !== version) return;
      if (!r) { msg('No hay un folio disponible para esta consulta.','warning'); return; }
      await cargarCatalogo().catch(() => { catalogo=[]; });
      if (n !== version) return;
      await limites(p,r);
      if (n !== version) return;
      registro = r; editando = false;
      renderizar();
      msg('Folio ' + r[PK] + ' localizado.','success');
    } catch(e) { if (n === version) msg('Error de consulta: ' + e.message,'danger'); }
    finally { ocupado = false; interfaz(); }
  }

  function opciones(el, valores, seleccionado) {
    el.add(new Option('Seleccionar...', ''));
    for (const v of valores) el.add(new Option(v.label || v, v.value || v));
    const actual = String(seleccionado ?? '');
    if (actual && !Array.from(el.options).some(o => o.value === actual))
      el.add(new Option(actual + ' (valor registrado)', actual));
    el.value = actual;
  }

  function construirCampo(k, etiqueta, tipo, lista) {
    const v = registro[k];
    const col = document.createElement('div');
    col.className = tipo === 'textarea' || tipo === 'ts' ? 'col-12' : 'col-md-6';
    if (k === 'x' || k === 'y') col.className = 'col-6';
    const label = document.createElement('label');
    label.className = 'form-label'; label.htmlFor = 'folio_' + k; label.textContent = etiqueta;
    let el;
    if (tipo === 'textarea') { el = document.createElement('textarea'); el.rows=3; }
    else if (tipo === 'select' || tipo === 'ts' || tipo === 'multiple') {
      el = document.createElement('select'); el.className = 'form-select';
      if (tipo === 'multiple') {
        el.multiple = true; el.size = 5;
        const seleccion = Array.isArray(v) ? v.map(String) : String(v??'').split(',').map(x=>x.trim()).filter(Boolean);
        for (const a of new Set([...lista,...seleccion])) el.add(new Option(a,a,false,seleccion.includes(a)));
      } else {
        const items = tipo === 'ts' ? catalogo.map(t=>({
          value:t.ts,label:t.ts+' - '+t.servicios+' · '+t.zona+' · P'+t.prioridad
        })) : lista;
        opciones(el,items,v);
      }
    } else {
      el = document.createElement('input');
      el.type = tipo === 'fecha' ? (String(v??'').includes('T') || String(v??'').includes(' ') ? 'datetime-local' : 'date') : tipo;
      if (tipo === 'time') el.step = '1';
      if (tipo === 'number') { el.step='any'; el.min=k==='x'?-180:-90; el.max=k==='x'?180:90; }
      if (el.type === 'datetime-local') { el.step='1'; }
    }
    if (el.tagName !== 'SELECT') {
      el.className = 'form-control';
      let valor = v == null ? '' : String(v);
      if (el.type === 'datetime-local') valor = valor.replace(' ','T').slice(0,19);
      el.value = valor;
    }
    el.id = 'folio_' + k;
    el.required = ['FECHA','SUBCOMANDANTE','NO_ESTACION','TS','x','y'].includes(k);
    col.append(label,el);
    $(k === 'x' || k === 'y' ? 'folioCoordenadas' : 'folioCampos').append(col);
    controles.set(k,{el,tipo,original:valorUI(el),v});
    if (k==='x'||k==='y') el.addEventListener('change',mapaDesdeCampos);
  }

  function valorUI(el) {
    return el.multiple ? Array.from(el.selectedOptions).map(o=>o.value).join(', ') : el.value;
  }
  function coordenadas() {
    const x=controles.get('x')?.el.value, y=controles.get('y')?.el.value;
    if (x==null||y==null||x===''||y==='') return null;
    const lng=Number(x),lat=Number(y);
    return Number.isFinite(lng)&&Number.isFinite(lat)&&Math.abs(lng)<=180&&Math.abs(lat)<=90 ? [lat,lng] : null;
  }
  function mapaDesdeCampos() {
    if (!mapa) return;
    const ll=coordenadas();
    if (!ll) { if(marcador){mapa.removeLayer(marcador);marcador=null;} return; }
    if (!marcador) {
      marcador=L.marker(ll,{draggable:true}).addTo(mapa);
      marcador.on('dragend',()=>{const p=marcador.getLatLng(); cambiarCoordenadas(p);});
    } else marcador.setLatLng(ll);
    mapa.setView(ll, Math.max(mapa.getZoom(),15));
    interfaz();
  }
  function cambiarCoordenadas(p) {
    if (!editando || ocupado) return;
    if (!controles.has('x') || !controles.has('y')) return;
    controles.get('x').el.value=p.lng.toFixed(7);
    controles.get('y').el.value=p.lat.toFixed(7);
    mapaDesdeCampos();
  }
  // Lectura de fotografías: no modifica Storage.
  let fotoVersion=0;
  const bucketFotos='fotografias-servicios';
  const uuidFoto=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const esImagen=n=>/\.(jpe?g|png|webp|gif|heic|heif)$/i.test(n);
  function limpiarFotos(){
    fotoVersion++;
    $('folioFotos').replaceChildren();
    $('folioFotosEstado').textContent='Consulta un folio para ver sus fotografías.';
    $('folioFotoGrande').removeAttribute('src');
    if($('folioFotoDialogo').open) $('folioFotoDialogo').close();
  }
  $('folioFotoCerrar').addEventListener('click',()=>$('folioFotoDialogo').close());
  $('folioFotoDialogo').addEventListener('click',e=>{if(e.target===$('folioFotoDialogo')) $('folioFotoDialogo').close();});
  async function mostrarFotos(r){
    limpiarFotos(); const token=fotoVersion, folio=String(r[PK]);
    const estado=$('folioFotosEstado'), panel=$('folioFotos');
    estado.textContent='Buscando fotografías del folio '+folio+'…';
    const paths=new Set(), carpetas=new Set(), errores=[];
    function extraer(v){
      if(!v)return;
      if(Array.isArray(v)){v.forEach(extraer);return;}
      if(typeof v==='object'){Object.values(v).forEach(extraer);return;}
      if(typeof v!=='string')return;
      let t=v.trim(); if(!t)return;
      if(t.startsWith('[')||t.startsWith('{')){try{extraer(JSON.parse(t));return;}catch{}}
      if(t.startsWith('http')){try{t=decodeURIComponent(new URL(t).pathname.split('/fotografias-servicios/')[1]||'');}catch{return;}}
      t=t.replace(/^fotografias-servicios\//,'');
      if(esImagen(t)&&t.includes('/')) paths.add(t);
    }
    // Metadatos posibles del registro; se evita tratar texto descriptivo como ruta.
    Object.entries(r).forEach(([k,v])=>{
      if(/foto|imagen|evidencia|adjunt|archivo|path|ruta|url/i.test(k)) extraer(v);
      if(typeof v==='string'&&uuidFoto.test(v.trim())) carpetas.add(v.trim()+'/'+folio);
    });
    // Respaldo para la estructura usuario-autenticado/folio observada en captura.
    if(perfil?.uid) carpetas.add(perfil.uid+'/'+folio);
    for(const carpeta of carpetas){
      try{
        const {data,error}=await db.storage.from(bucketFotos).list(carpeta,{limit:100,sortBy:{column:'name',order:'asc'}});
        if(error){errores.push(error.message);continue;}
        for(const f of data||[]) if(esImagen(f.name)) paths.add(carpeta+'/'+f.name);
      }catch(e){errores.push(e.message);}
    }
    if(token!==fotoVersion)return;
    if(!paths.size){estado.textContent=errores.length?'No se pudieron consultar las fotografías: '+[...new Set(errores)].join('; '):'No se encontraron fotografías.';return;}
    estado.textContent='Cargando '+paths.size+' fotografía(s)…';
    let ok=0, fallos=0;
    await Promise.all([...paths].map(async path=>{
      try{
        const {data,error}=await db.storage.from(bucketFotos).createSignedUrl(path,3600);
        if(error||!data?.signedUrl) throw error||Error('URL no disponible');
        if(token!==fotoVersion)return;
        const b=document.createElement('button');b.type='button';b.className='btn btn-outline-secondary p-1';b.setAttribute('aria-label','Ampliar fotografía');
        const img=document.createElement('img');img.alt='Fotografía del folio '+folio;img.style.cssText='width:130px;height:100px;object-fit:cover;border-radius:5px';
        img.onload=()=>{if(token===fotoVersion){ok++;estado.textContent=ok+' fotografía(s) visible(s).'+(fallos?' '+fallos+' no disponible(s).':'');}};
        img.onerror=()=>{if(token===fotoVersion){fallos++;b.remove();estado.textContent=ok+' fotografía(s) visible(s). '+fallos+' no disponible(s).';}};
        img.src=data.signedUrl;b.append(img);b.onclick=()=>{$('folioFotoGrande').src=data.signedUrl;$('folioFotoDialogo').showModal();};panel.append(b);
      }catch(e){if(token===fotoVersion){fallos++;estado.textContent=ok+' fotografía(s) visible(s). '+fallos+' no disponible(s): '+e.message;}}
    }));
  }
  function renderizar() {
    controles.clear(); $('folioCampos').replaceChildren(); $('folioCoordenadas').replaceChildren();
    $('folioActual').textContent = 'Folio ' + registro[PK];
    $('folioBuscar').value = registro[PK];
    for (const campo of CAMPOS) if (Object.hasOwn(registro,campo[0])) construirCampo(...campo);
    $('formServicio').hidden = true; $('formFolio').hidden = false;
    mostrarFotos(registro).catch(e=>{ $('folioFotosEstado').textContent='Error al cargar fotografías: '+e.message; });
    if (window.L && !mapa) {
      mapa=L.map('mapaFolio').setView([24.0277,-104.6532],13);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap contributors'}).addTo(mapa);
      mapa.on('click',e=>cambiarCoordenadas(e.latlng));
    }
    if (mapa) requestAnimationFrame(()=>{mapa.invalidateSize();mapaDesdeCampos();});
    interfaz();
  }
  function cambios() {
    const out={};
    for (const [k,{el,original,tipo,v}] of controles) {
      const actual=valorUI(el);
      if (actual === original) continue;
      if (tipo==='number') out[k]=actual===''?null:Number(actual);
      else if (tipo==='multiple' && Array.isArray(v)) out[k]=Array.from(el.selectedOptions).map(o=>o.value);
      else out[k]=actual===''?null:actual;
    }
    return out;
  }
  function editar() {
    if (!registro || ocupado || !permitido(perfil)) return;
    if (!catalogo.length && controles.has('TS')) {
      msg('Catálogo TS no disponible. Vuelve a consultar antes de modificar.','warning');return;
    }
    editando=true; interfaz();msg('Modifica los campos y selecciona Actualizar servicio.');
  }
  async function guardar(e) {
    e.preventDefault();
    if (!editando || ocupado || !registro || !permitido(perfil)) return;
    if (!$('formFolio').reportValidity()) return;
    const datos=cambios();
    if (!Object.keys(datos).length) { msg('No hay cambios para guardar.','warning');return; }
    if ((Object.hasOwn(datos,'x')||Object.hasOwn(datos,'y'))&&!coordenadas()) {msg('Coordenadas inválidas.','warning');return;}
    if (datos.TS && !catalogo.some(t=>t.ts===datos.TS)) {msg('Selecciona un TS del catálogo.','warning');return;}
    ocupado=true;interfaz();msg('Actualizando folio...');
    const n=version;
    try {
      const p=await obtenerPerfil();
      if (n!==version) return;
      if (!p || p.uid!==perfil?.uid || (!globalAdmin(p)&&registro.NO_ESTACION!==p.estacion)) throw Error('Sin permiso para actualizar este folio.');
      if (!globalAdmin(p) && Object.hasOwn(datos,'NO_ESTACION')) throw Error('No puedes cambiar la estación.');
      let q=db.from(TABLA).update(datos).eq(PK,registro[PK]);
      if (!globalAdmin(p)) q=q.eq('NO_ESTACION',p.estacion);
      // Evita sobrescribir silenciosamente cambios de otro operador en los mismos campos.
      for (const k of Object.keys(datos)) {
        const viejo=registro[k];
        if (viejo==null) q=q.is(k,null);
        else if (!Array.isArray(viejo)) q=q.eq(k,viejo);
      }
      const r=await ejecutar(q.select('*').maybeSingle());
      if (n!==version) return;
      if (!r) throw Error('No se actualizó el registro. Revisa permisos UPDATE/RLS o consulta nuevamente si otro usuario lo modificó.');
      registro=r;editando=false;renderizar();
      msg('Folio '+r[PK]+' actualizado correctamente.','success');
    } catch(e) {if(n===version) msg('No se pudo actualizar: '+e.message,'danger');}
    finally {ocupado=false;interfaz();}
  }

  $('folioConsultar').addEventListener('click',()=>navegar('buscar'));
  $('folioBuscar').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();navegar('buscar');}});
  for(const [id,accion] of [['folioPrimero','primero'],['folioAnterior','anterior'],['folioSiguiente','siguiente'],['folioUltimo','ultimo']])
    $(id).addEventListener('click',()=>navegar(accion));
  $('folioModificar').addEventListener('click',editar);
  $('folioCancelar').addEventListener('click',()=>{
    if (ocupado || !registro) return;
    if (Object.keys(cambios()).length&&!confirm('¿Descartar los cambios sin guardar?')) return;
    editando=false;renderizar();msg('Modificación cancelada.');
  });
  $('folioNuevo').addEventListener('click',()=>{
    if(ocupado)return;
    if(editando&&Object.keys(cambios()).length&&!confirm('¿Descartar los cambios sin guardar?'))return;
    limpiar();msg('Modo de captura: nuevo servicio.');
  });
  $('formFolio').addEventListener('submit',guardar);
  window.addEventListener('beforeunload',e=>{
    if(editando&&Object.keys(cambios()).length){e.preventDefault();e.returnValue='';}
  });

  try {
    // Reutiliza el cliente de captura cuando está disponible.
    // En caso contrario, usa los datos públicos del proyecto CMMR anterior.
    db=(typeof cliente!=='undefined'&&cliente?.auth) ? cliente :
      window.supabase.createClient(URL,PUBLIC_KEY);
    db.auth.onAuthStateChange((evento)=>{
      if(evento==='SIGNED_OUT') {version++;perfil=null;limpiar();msg('Sesión cerrada.');}
      else if(evento==='SIGNED_IN'||evento==='INITIAL_SESSION'||evento==='USER_UPDATED')
        setTimeout(verificarSesion,0);
    });
    verificarSesion();
  } catch(e) {msg('No se pudo inicializar consulta: '+e.message,'danger');}
})();
