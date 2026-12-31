'use strict';

const SUPABASE_URL = 'https://quqpxsxwieqievqkccpn.supabase.co';
const SUPABASE_PUBLIC_KEY = 'sb_publishable_ClvmTbRa6ursKGP0tnYgpw_9V9fe-nB';

const TABLA = 'servicios';
const BUCKET_FOTOS = 'fotografias-servicios';
const $ = id => document.getElementById(id);
const resultado = $('resultado');

let catalogoTS = [];
let catalogoListo = false;
let cliente = null;
let perfilActual = null;
let sesionVersion = 0;

/* =====================================
   CAMPOS DEL FORMULARIO
===================================== */

const campos = [

['FECHA','Fecha','date',true],

['SUBCOMANDANTE','Subcomandante / Turno','select',true,[
'César Abraham Chavira Luevanos',
'Hugo Alejandro Paredes Moreno',
'Jaime Santillán Luna'
]],

['NO_ESTACION','Estación','select',true,
['ECO 1','ECO 2','ECO 3','ECO 4','ECO 5']],

['ZONA','Zona','select',true,['URBANA','RURAL']],

['TS_P1','Servicios prioridad uno · urbana','select',false,[]],
['TS_P2','Servicios prioridad dos · urbana','select',false,[]],
['TS_P3','Servicios prioridad tres · urbana','select',false,[]],
['TS_P4','Servicios prioridad uno · rural','select',false,[]],

['HORA_SALIDA_UNIDAD','Hora salida de unidad','time'],
['HORA_LLEGADA_UNIDAD','Hora llegada de unidad','time'],
['TERMINO_SERVICIO','Término del servicio','time'],

['NOMBRE_REPORTANTE','Nombre del reportante','text'],
['TELEFONO','Teléfono','tel'],
['CALLE','Calle y Número','text'],
['COLONIA','Colonia','text'],
['ENTRECALLES','Entre calles','text'],
['UNIDAD_PARTICIPAN','Unidades participantes','text'],
['PERSONAL_OPERATIVO','Personal operativo','textarea'],

/* ESTACIONES QUE APOYAN: MULTISELECCIÓN */
['ESTACION_QUE_APOYA','Estación que apoya / apoyó','multiselect',false,[
    'ECO 1',
    'ECO 2',
    'ECO 3',
    'ECO 4',
    'ECO 5'
]],

/* CORPORACIONES PARTICIPANTES: MULTISELECCIÓN */
['CORPORACIONES_PARTICIPAN','Corporaciones participantes','multiselect',false,[
	'AMD',
	'CRUZ ROJA',
	'SECOPE',
	'CFE',
	'DMMA',
	'SEDENA',
	'CEPC',
	'CMOP',
	'VIALIDAD',
	'CONAFOR',
	'SERV. PUB.',
	'SEG. PUB.',
	'CONAGUA',
	'GNA',
	'PE',
	'FGR',
	'PID',
	'SEEM',
	'CAPUDE',
	'TELMEX',
    'OTRAS'
]],

['NARRATIVA_HECHOS','Narrativa de los hechos','textarea'],
['CAPTURA_REGISTRO','Nombre del capturista:','text']

];

/* =====================================
   GENERAR CAMPOS
===================================== */

for (const [nombre,etiqueta,tipo,obligatorio,opciones] of campos) {

    const col = document.createElement('div');
    col.className = tipo === 'textarea' ? 'col-12' : 'col-md-6';

    const label = document.createElement('label');
    label.htmlFor = nombre;
    label.className = 'form-label' + (obligatorio ? ' required' : '');
    label.textContent = etiqueta;

    col.appendChild(label);

    let control;

    if (tipo === 'textarea') {

        control = document.createElement('textarea');
        control.rows = 3;

    } else if (tipo === 'multiselect') {

        control = document.createElement('select');
        control.multiple = true;
        control.size = 5;

        for (const opcion of opciones) {
            const op = document.createElement('option');
            op.value = opcion;
            op.textContent = opcion;
            control.appendChild(op);
        }

        control.className = 'form-select';

        const ayuda = document.createElement('div');
        ayuda.className = 'small-help mt-1';
        ayuda.textContent =
            'Selecciona varias opciones presionando Ctrl.';

        col.appendChild(control);
        col.appendChild(ayuda);

    } else if (tipo === 'select') {

        control = document.createElement('select');

        const placeholder = document.createElement('option');
        placeholder.value = '';

        placeholder.textContent =
            nombre === 'NO_ESTACION' ? 'Seleccionar estación' :
            nombre === 'ZONA' ? 'Seleccionar zona' :
            'Seleccionar...';

        control.appendChild(placeholder);

        for (const opcion of opciones) {

            const op = document.createElement('option');
            op.value = typeof opcion === 'string' ? opcion : opcion.descripcion;
            op.textContent = typeof opcion === 'string'
                ? opcion
                : `${opcion.codigo} - ${opcion.descripcion}`;

            control.appendChild(op);
        }

    } else {

        control = document.createElement('input');
        control.type = tipo;

    }

    control.id = nombre;
    control.name = nombre;

    if (nombre === 'NO_ESTACION') {
        control.disabled = true;
    }

    if (tipo !== 'multiselect') {
        control.className = 'form-control' + (tipo === 'select' ? ' form-select' : '');
    }

    control.required = Boolean(obligatorio);

    if (!col.contains(control)) {
        col.appendChild(control);
    }

    $('camposFormulario').appendChild(col);
}

/* =====================================
   CATÁLOGO TS
===================================== */

const SELECTORES_TS = [
    {id:'TS_P1', prioridad:1, zona:'URBANA'},
    {id:'TS_P2', prioridad:2, zona:'URBANA'},
    {id:'TS_P3', prioridad:3, zona:'URBANA'},
    {id:'TS_P4', prioridad:4, zona:'RURAL'}
];

function obtenerTSSeleccionado() {

    for (const grupo of SELECTORES_TS) {

        const codigo = $(grupo.id).value;

        if (codigo) {
            return catalogoTS.find(t =>
                t.ts === codigo &&
                t.prioridad === grupo.prioridad &&
                t.zona === grupo.zona
            ) || null;
        }
    }

    return null;
}

function actualizarDescripcionTS() {
    // Sin leyenda informativa.
}

function actualizarOpcionesTS() {

    const zona = $('ZONA').value;

    for (const grupo of SELECTORES_TS) {

        const control = $(grupo.id);
        const previo = control.value;

        control.replaceChildren(
            new Option('Seleccionar tipo de servicio', '')
        );

        const habilitado = catalogoListo && zona === grupo.zona;

        control.disabled = !habilitado;

        if (habilitado) {

            const lista = catalogoTS.filter(t =>
                t.zona === grupo.zona &&
                t.prioridad === grupo.prioridad
            );

            for (const item of lista) {
                control.add(new Option(
                    `${item.ts} - ${item.servicios}`,
                    item.ts
                ));
            }

            if (lista.some(t => t.ts === previo)) {
                control.value = previo;
            }
        }
    }
}

async function cargarCatalogoTS() {

    catalogoListo = false;
    actualizarOpcionesTS();

    if (!cliente) return;

    const { data, error } = await cliente
        .from('tipos_servicio')
        .select('ts,servicios,prioridad,zona')
        .order('prioridad', { ascending: true })
        .order('ts', { ascending: true });

    if (error) {
        mostrar('Error al cargar TS: ' + error.message, 'danger');
        return;
    }

    catalogoTS = (data || []).map(t => ({
        ts: String(t.ts || '').trim(),
        servicios: String(t.servicios || '').trim(),
        prioridad: Number(t.prioridad),
        zona: String(t.zona || '').trim().toUpperCase()
    }));

    catalogoListo = true;
    actualizarOpcionesTS();

    if (!catalogoTS.length) {
        mostrar('No se recibieron servicios TS. Revisa permisos RLS.', 'warning');
    }
}

$('ZONA').addEventListener('change', actualizarOpcionesTS);

for (const grupo of SELECTORES_TS) {

    $(grupo.id).addEventListener('change', () => {

        if ($(grupo.id).value) {

            for (const otro of SELECTORES_TS) {
                if (otro.id !== grupo.id) {
                    $(otro.id).value = '';
                }
            }
        }

        actualizarDescripcionTS();
    });
}

/* =====================================
   MAPA LEAFLET
===================================== */

const mapa = L.map('mapaCaptura').setView([24.0277,-104.6532],13);

L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
    maxZoom:19,
    attribution:'&copy; OpenStreetMap contributors'
}).addTo(mapa);

const marcador = L.marker([24.0277,-104.6532],{
    draggable:true
}).addTo(mapa);

function fijarCoordenadas(lat,lng,centrar=false) {

    if (!Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        Math.abs(lat)>90 ||
        Math.abs(lng)>180) {
        throw Error('Coordenadas fuera de rango');
    }

    $('y').value = lat.toFixed(7);
    $('x').value = lng.toFixed(7);

    marcador.setLatLng([lat,lng]);

    if (centrar) mapa.panTo([lat,lng]);
}

$('autolocalizar').addEventListener('click',() => {

    const boton = $('autolocalizar');

    if (!navigator.geolocation) {
        mostrar('Este navegador no admite geolocalización.','warning');
        return;
    }

    if (!window.isSecureContext) {
        mostrar('El GPS requiere HTTPS o localhost.','warning');
        return;
    }

    boton.disabled = true;

    const textoOriginal = boton.innerHTML;

    boton.innerHTML =
        '<i class="fas fa-spinner fa-spin me-1"></i> Localizando...';

    navigator.geolocation.getCurrentPosition(

        posicion => {

            const lat = posicion.coords.latitude;
            const lng = posicion.coords.longitude;

            fijarCoordenadas(lat,lng,true);

            mapa.setView([lat,lng],17);
            mapa.invalidateSize();

            mostrar(
                'Ubicación GPS obtenida. Precisión aproximada: ' +
                Math.round(posicion.coords.accuracy) + ' m.',
                'success'
            );

            boton.disabled = false;
            boton.innerHTML = textoOriginal;
        },

        error => {

            const mensajes = {
                1:'Permiso de ubicación denegado.',
                2:'Ubicación no disponible.',
                3:'Tiempo de espera agotado.'
            };

            mostrar(
                mensajes[error.code] || 'No se pudo obtener la ubicación GPS.',
                'warning'
            );

            boton.disabled = false;
            boton.innerHTML = textoOriginal;
        },

        {
            enableHighAccuracy:true,
            timeout:15000,
            maximumAge:0
        }
    );
});

mapa.on('click',e =>
    fijarCoordenadas(e.latlng.lat,e.latlng.lng)
);

marcador.on('dragend',() => {
    const p = marcador.getLatLng();
    fijarCoordenadas(p.lat,p.lng);
});

$('ubicar').addEventListener('click',() => {

    try {

        if ($('x').value.trim()==='' || $('y').value.trim()==='') {
            throw Error('Escribe ambas coordenadas');
        }

        fijarCoordenadas(
            Number($('y').value),
            Number($('x').value),
            true
        );

    } catch(e) {
        mostrar(e.message,'danger');
    }
});

$('x').addEventListener('change',sincronizarDesdeCampos);
$('y').addEventListener('change',sincronizarDesdeCampos);

function sincronizarDesdeCampos() {

    if ($('x').value!=='' && $('y').value!=='') {

        const lat = Number($('y').value);
        const lng = Number($('x').value);

        if (Number.isFinite(lat) &&
            Number.isFinite(lng) &&
            Math.abs(lat)<=90 &&
            Math.abs(lng)<=180) {

            marcador.setLatLng([lat,lng]);
            mapa.panTo([lat,lng]);
        }
    }
}

fijarCoordenadas(24.0277,-104.6532);

/* =====================================
   FECHA Y MENSAJES
===================================== */

function fechaLocal() {

    const d = new Date();
    const dos = n => String(n).padStart(2,'0');

    return `${d.getFullYear()}-${dos(d.getMonth()+1)}-${dos(d.getDate())}T${dos(d.getHours())}:${dos(d.getMinutes())}`;
}

const campoFecha = $('FECHA');
campoFecha.type = 'datetime-local';
campoFecha.value = fechaLocal();

function mostrar(mensaje,tipo='info') {

    resultado.className = `alert alert-${tipo} mt-3`;
    resultado.textContent = mensaje;
}

/* =====================================
   VENTANA DE AVISO DE GUARDADO
===================================== */

function mostrarAvisoGuardado(objectId) {

    const folio = String(objectId ?? '');

    const modalEl = $('modalGuardadoExito');
    if (modalEl && window.bootstrap?.Modal) {
        const folioEl = $('folioGuardado');
        if (folioEl) folioEl.textContent = folio;

        window.bootstrap.Modal.getOrCreateInstance(modalEl).show();
        return;
    }

    document.getElementById('aviso-guardado-overlay')?.remove();

    const overlay = document.createElement('div');
    overlay.id = 'aviso-guardado-overlay';
    overlay.className = 'aviso-guardado-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');

    const caja = document.createElement('div');
    caja.className = 'aviso-guardado-caja';

    const titulo = document.createElement('h5');
    titulo.className = 'aviso-guardado-titulo';
    titulo.textContent = 'Servicio guardado correctamente';

    const texto = document.createElement('p');
    texto.className = 'aviso-guardado-texto';
    texto.textContent = 'Folio asignado:';

    const folioBox = document.createElement('div');
    folioBox.className = 'aviso-guardado-folio';
    folioBox.textContent = folio;

    const acciones = document.createElement('div');
    acciones.className = 'aviso-guardado-acciones';

    const cerrar = () => {
        document.removeEventListener('keydown', onKeyDown);
        overlay.remove();
    };

    const btnAceptar = document.createElement('button');
    btnAceptar.type = 'button';
    btnAceptar.className = 'aviso-guardado-btn';
    btnAceptar.textContent = 'Aceptar';
    btnAceptar.addEventListener('click', cerrar);

    function onKeyDown(ev) {
        if (ev.key === 'Escape') cerrar();
    }
    document.addEventListener('keydown', onKeyDown);

    overlay.addEventListener('click', ev => {
        if (ev.target === overlay) cerrar();
    });

    acciones.append(btnAceptar);
    caja.append(titulo, texto, folioBox, acciones);
    overlay.appendChild(caja);
    document.body.appendChild(overlay);
    btnAceptar.focus();
}

/* =====================================
   CONEXIÓN SUPABASE
===================================== */

try {

    cliente = window.supabase.createClient(
        SUPABASE_URL,
        SUPABASE_PUBLIC_KEY,
        {
            auth: {
                persistSession: true,
                autoRefreshToken: true,
                detectSessionInUrl: true,
                storage: window.localStorage,
                storageKey: 'cmmr-auth'
            }
        }
    );

    // Compartir referencia del cliente en esta página
    window.supabaseCMMR = cliente;

} catch(e) {

    $('sesionEstado').textContent = e.message;
    mostrar(e.message,'warning');
}

if (cliente) cargarCatalogoTS();


/* =====================================
   CONTROL DE ESTACIONES Y SESIÓN
===================================== */

function aplicarEstacion() {

    const selector = $('NO_ESTACION');

    if (!perfilActual) {
        selector.value = '';
        selector.disabled = true;
        return;
    }

    const esAdmin =
        perfilActual.rol === 'ADMIN' &&
        perfilActual.estacion === 'CMMR';

    const esOperativo =
        perfilActual.rol === 'OPERATIVO';

    // ADMIN y OPERATIVO pueden seleccionar ECO 1–5
    selector.disabled = !(esAdmin || esOperativo);

    if (esAdmin || esOperativo) {

        // Conservar la selección si sigue siendo válida
        const estaciones = [
            'ECO 1',
            'ECO 2',
            'ECO 3',
            'ECO 4',
            'ECO 5'
        ];

        if (!estaciones.includes(selector.value)) {
            selector.value = estaciones[0];
        }

    } else {

        selector.value = perfilActual.estacion;
        selector.disabled = true;
    }
}

async function actualizarSesion() {

    if (!cliente) return;

    const version = ++sesionVersion;

    $('guardar').disabled = true;

    const { data: { session }, error } =
        await cliente.auth.getSession();

    if (version !== sesionVersion) return;

    if (error || !session) {

        perfilActual = null;
        aplicarEstacion();

        $('sesionEstado').textContent =
            'Inicia sesión para guardar servicios';

        return;
    }

    const { data: perfil, error: perfilError } =
        await cliente
            .from('usuarios_cmmr')
            .select('usuario,estacion,rol,activo')
            .eq('usuario_id', session.user.id)
            .maybeSingle();

    if (version !== sesionVersion) return;

    if (perfilError || !perfil || !perfil.activo) {

        perfilActual = null;
        aplicarEstacion();

        $('sesionEstado').textContent =
            'Cuenta sin perfil activo o sin permiso de lectura';

        return;
    }

    perfilActual = perfil;
    aplicarEstacion();

    $('sesionEstado').textContent =
        `Sesión iniciada: ${perfil.estacion}`;

    $('guardar').disabled = false;
}


/* =====================================
   INICIAR SESIÓN
===================================== */

$('entrar').addEventListener('click',async() => {

    if (!cliente) return;

    const usuario = $('correo').value.trim().toLowerCase();
    const contrasena = $('contrasena').value;

    if (!usuario || !contrasena) {
        mostrar('Escribe usuario y contraseña','warning');
        return;
    }

    $('entrar').disabled = true;

    try {

        const {data,error} = await cliente.functions.invoke(
            'login-cmmr',
            {
                body:{usuario,contrasena}
            }
        );

        if (error) {
            throw new Error(
                'No fue posible contactar login-cmmr. Revisa la configuración de la función.'
            );
        }

        if (!data?.access_token || !data?.refresh_token) {
            throw new Error(data?.error || 'Usuario o contraseña incorrectos');
        }

        const {error:sesionError} = await cliente.auth.setSession({
            access_token:data.access_token,
            refresh_token:data.refresh_token
        });

        if (sesionError) throw sesionError;

        $('contrasena').value = '';

        await actualizarSesion();

        if (!perfilActual) {
            throw new Error('La cuenta no tiene un perfil activo autorizado');
        }

        mostrar('Sesión iniciada correctamente','success');

    } catch(error) {

        mostrar(
            'No fue posible iniciar sesión: ' + error.message,
            'danger'
        );

    } finally {

        $('entrar').disabled = false;
    }
});

/* =====================================
   CERRAR SESIÓN
===================================== */

$('salir').addEventListener('click',async() => {

    if (!cliente) return;

    await cliente.auth.signOut();

    perfilActual = null;
    aplicarEstacion();

    await actualizarSesion();

    mostrar('Sesión cerrada','secondary');
});

if (cliente) {

    cliente.auth.onAuthStateChange(() => {
        setTimeout(() => {
            actualizarSesion();
        },0);
    });

    actualizarSesion();
}


/* =====================================
   FOTOGRAFIAS: VALIDACION, VISTA PREVIA
   Y COMPRESION EN EL NAVEGADOR
===================================== */

const MAX_FOTOS = 5;
const MAX_TAMANO_ORIGINAL = 15 * 1024 * 1024; // 15 MB antes de comprimir
const MAX_TAMANO_COMPRIMIDA = 3 * 1024 * 1024; // 3 MB por archivo en Storage
const MAX_DIMENSION_FOTO = 1600;
const CALIDAD_JPEG = 0.70;

let fotosListas = [];          // fotos ya comprimidas, listas para subir
let procesandoFotos = 0;
let versionFotos = 0;
let colaFotos = Promise.resolve();
let servicioPendiente = null;  // servicio guardado al que le faltan fotos

function idUnico() {
    // crypto.randomUUID no existe en celulares antiguos ni en páginas sin HTTPS
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
        return window.crypto.randomUUID();
    }
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
}

function pintarFotos() {
    const vista = $('vistaFotografias');
    vista.replaceChildren();

    fotosListas.forEach((foto, indice) => {
        const caja = document.createElement('div');
        caja.className = 'text-center';

        const imagen = document.createElement('img');
        imagen.src = foto.vista;
        imagen.alt = 'Vista previa de fotografía';
        imagen.style.cssText =
            'display:block;width:110px;height:90px;object-fit:cover;border-radius:8px';

        const quitar = document.createElement('button');
        quitar.type = 'button';
        quitar.className = 'btn btn-link btn-sm text-danger';
        quitar.textContent = 'Quitar';
        quitar.addEventListener('click', () => {
            URL.revokeObjectURL(foto.vista);
            fotosListas.splice(indice, 1);
            pintarFotos();
        });

        caja.append(imagen, quitar);
        vista.appendChild(caja);
    });
}

function limpiarFotos() {
    versionFotos++;
    fotosListas.forEach(foto => URL.revokeObjectURL(foto.vista));
    fotosListas = [];
    servicioPendiente = null;
    $('fotografias').value = '';
    $('camara').value = '';
    pintarFotos();
}

async function agregarFotos(archivos, version) {
    for (const archivo of archivos) {

        if (version !== versionFotos) return;

        if (fotosListas.length >= MAX_FOTOS) {
            mostrar('Puedes adjuntar un máximo de 5 fotografías.', 'warning');
            return;
        }

        try {
            const blob = await comprimirFotografia(archivo);

            if (version !== versionFotos) return;

            if (blob.size > MAX_TAMANO_COMPRIMIDA) {
                throw new Error('La fotografía comprimida supera 3 MB.');
            }

            fotosListas.push({ blob, vista: URL.createObjectURL(blob) });
            pintarFotos();

        } catch (error) {
            mostrar(
                `${error.message} (${archivo.name || 'sin nombre'}, ${archivo.type || 'tipo desconocido'})`,
                'warning'
            );
        }
    }
}

for (const id of ['fotografias', 'camara']) {
    $(id).addEventListener('change', function () {
        const archivos = Array.from(this.files || []);
        const version = versionFotos;
        const entrada = this;

        procesandoFotos++;
        colaFotos = colaFotos
            .then(() => agregarFotos(archivos, version))
            .finally(() => {
                procesandoFotos--;
                entrada.value = '';
            });
    });
}

/* Comprime y convierte cada imagen a JPEG antes de enviarla a Storage. */
async function comprimirFotografia(archivo) {

    return new Promise((resolve, reject) => {

        const imagen = new Image();
        const url = URL.createObjectURL(archivo);

        imagen.onload = () => {

            let ancho = imagen.naturalWidth;
            let alto = imagen.naturalHeight;

            const escala = Math.min(
                MAX_DIMENSION_FOTO / ancho,
                MAX_DIMENSION_FOTO / alto,
                1
            );

            ancho = Math.max(1, Math.round(ancho * escala));
            alto = Math.max(1, Math.round(alto * escala));

            const canvas = document.createElement('canvas');
            canvas.width = ancho;
            canvas.height = alto;

            const contexto = canvas.getContext('2d');
            if (!contexto) {
                URL.revokeObjectURL(url);
                reject(new Error('No fue posible procesar la fotografía.'));
                return;
            }

            contexto.drawImage(imagen, 0, 0, ancho, alto);

            canvas.toBlob(blob => {
                URL.revokeObjectURL(url);

                if (!blob) {
                    reject(new Error('No fue posible comprimir la fotografía.'));
                    return;
                }

                resolve(blob);
            }, 'image/jpeg', CALIDAD_JPEG);
        };

        imagen.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error('No se pudo leer una de las fotografías.'));
        };

        imagen.src = url;
    });
}

/* Sube las fotografías comprimidas a Supabase Storage. */
async function subirFotografias(objectId, userId) {

    const rutas = [];

    for (const foto of fotosListas) {

        if (!foto.ruta) {
            const nombre = `${userId}/${objectId}/${idUnico()}.jpg`;

            const { data, error } = await cliente.storage
                .from(BUCKET_FOTOS)
                .upload(nombre, foto.blob, {
                    contentType: 'image/jpeg',
                    upsert: false
                });

            if (error) throw new Error('Al subir la foto: ' + error.message);

            foto.ruta = data.path;
        }

        rutas.push(foto.ruta);
    }

    return rutas;
}


/* =====================================
   GUARDAR SERVICIO
===================================== */

$('formServicio').addEventListener('submit', async e => {

    e.preventDefault();

    if (!cliente) return;

    const { data: { user }, error: authError } =
        await cliente.auth.getUser();

    if (authError || !user || !perfilActual) {
        mostrar(
            'Inicia sesión con un usuario autorizado antes de guardar.',
            'warning'
        );
        return;
    }

    if (!perfilActual.activo) {
        mostrar('El usuario no está autorizado o se encuentra inactivo.', 'danger');
        return;
    }

    if (!catalogoListo) {
        mostrar('El catálogo TS no está disponible.', 'warning');
        return;
    }

    if (!$('formServicio').reportValidity()) return;

    // VALIDAR ESTACIÓN SELECCIONADA
    const estacionSeleccionada = $('NO_ESTACION').value;

    const estacionesPermitidas = [
        'ECO 1',
        'ECO 2',
        'ECO 3',
        'ECO 4',
        'ECO 5'
    ];

    if (!estacionesPermitidas.includes(estacionSeleccionada)) {
        mostrar('Selecciona una estación ECO válida.', 'warning');
        return;
    }

    // VALIDAR CATÁLOGO TS
    const tipoSeleccionado = obtenerTSSeleccionado();

    if (
        !tipoSeleccionado ||
        tipoSeleccionado.zona !== $('ZONA').value
    ) {
        mostrar(
            'Selecciona un TS válido para la zona y prioridad.',
            'warning'
        );
        return;
    }

    // VALIDAR COORDENADAS
    const lat = Number($('y').value);
    const lng = Number($('x').value);

    if (
        $('x').value === '' ||
        $('y').value === '' ||
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        Math.abs(lat) > 90 ||
        Math.abs(lng) > 180
    ) {
        mostrar('Coordenadas inválidas.', 'danger');
        return;
    }

    // VALIDAR FOTOGRAFÍAS
    if (procesandoFotos > 0) {
        mostrar(
            'Espera un momento: las fotografías se están procesando.',
            'warning'
        );
        return;
    }

    // CONSTRUIR REGISTRO
    const registro = {
        x: lng,
        y: lat,
        NO_ESTACION: estacionSeleccionada
    };

    for (const [nombre] of campos) {

        if (
            nombre === 'ZONA' ||
            nombre === 'NO_ESTACION' ||
            nombre.startsWith('TS_P')
        ) {
            continue;
        }

        let valor;

        if ($(nombre).multiple) {

            valor = Array.from($(nombre).selectedOptions)
                .map(op => op.value)
                .join(', ');

        } else {

            valor = $(nombre).value.trim();
        }

        if (valor) {
            registro[nombre] = valor;
        }
    }

    registro.TS = tipoSeleccionado.ts;

    console.info('Validación previa de captura:', {
        usuarioId: user.id,
        rol: perfilActual.rol,
        estacionPerfil: perfilActual.estacion,
        estacionRegistro: registro.NO_ESTACION,
        bucket: BUCKET_FOTOS,
        fotografiasSeleccionadas: fotosListas.length
    });

    $('guardar').disabled = true;

    try {

        // INSERTAR SERVICIO
        let servicio = servicioPendiente;

        if (!servicio) {

            const { data, error } = await cliente
                .from(TABLA)
                .insert(registro)
                .select('OBJECTID,FOLIO')
                .single();

            if (error) {
                console.error('Error INSERT servicios:', {
                    code: error.code,
                    message: error.message,
                    details: error.details,
                    hint: error.hint,
                    usuarioId: user.id,
                    perfil: perfilActual,
                    registroNO_ESTACION: registro.NO_ESTACION
                });

                throw error;
            }

            servicio = data;
            servicioPendiente = data;
        }

        // SUBIR FOTOGRAFÍAS
        const rutasFotografias = await subirFotografias(
            servicio.OBJECTID,
            user.id
        );

        // ACTUALIZAR FOTOGRAFÍAS EN SERVICIOS
        if (rutasFotografias.length > 0) {

            const { data: actualizados, error: errorFotos } =
                await cliente
                    .from(TABLA)
                    .update({
                        FOTOGRAFIAS: rutasFotografias
                    })
                    .eq('OBJECTID', servicio.OBJECTID)
                    .select('OBJECTID');

            if (errorFotos) throw errorFotos;

            if (!actualizados || !actualizados.length) {
                throw new Error(
                    'Las fotografías se subieron, pero no se ligaron al servicio. Revisa la política UPDATE de servicios.'
                );
            }
        }

        // CONFIRMAR REGISTRO
        mostrar(
            `Servicio registrado correctamente (OBJECTID: ${servicio.OBJECTID}).`,
            'success'
        );

        mostrarAvisoGuardado(servicio.FOLIO);

        // LIMPIAR FORMULARIO
        servicioPendiente = null;

        $('formServicio').reset();

        limpiarFotos();

        $('FECHA').value = fechaLocal();

        fijarCoordenadas(24.0277, -104.6532, true);

        aplicarEstacion();

        actualizarOpcionesTS();

        // REGRESAR AL INICIO
        window.scrollTo({
            top: 0,
            left: 0,
            behavior: 'smooth'
        });

    } catch (error) {

        const mensaje = error.message || 'Error desconocido';

        const esRLS =
            /row-level security|violates row-level/i.test(mensaje);

        if (servicioPendiente) {

            mostrar(
                `El servicio ${servicioPendiente.OBJECTID} YA se guardó, pero faltan las fotografías. Toca "Guardar servicio" para reintentar solo las fotos. Detalle: ${mensaje}`,
                'warning'
            );

            console.error(error);
            return;
        }

        mostrar(
            esRLS
                ? 'Supabase rechazó el registro por RLS. Verifica las políticas INSERT y UPDATE, el usuario autenticado y los permisos de Storage.'
                : 'No se pudo guardar: ' + mensaje,
            'danger'
        );

        console.error(error);

    } finally {

        await actualizarSesion();

        $('guardar').disabled = false;
    }

});


/* =====================================
   LIMPIAR FORMULARIO
===================================== */

$('formServicio').addEventListener('reset', () => {

    setTimeout(() => {

        $('FECHA').value = fechaLocal();
        limpiarFotos();

        fijarCoordenadas(24.0277, -104.6532, true);

        aplicarEstacion();

        actualizarOpcionesTS();

        // REGRESAR AL INICIO DE LA PÁGINA
        window.scrollTo({
            top: 0,
            left: 0,
            behavior: 'smooth'
        });

    }, 0);

});