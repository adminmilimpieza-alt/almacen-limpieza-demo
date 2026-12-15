// store.js - capa de datos modular (localStorage). Base para crecer a backend real.
// Catalogo REAL de Mi Limpieza importado una vez desde la lista de precios del
// proveedor (tools/importar-precios.py -> js/catalogo.js). Desde aca el catalogo
// se administra desde el panel: editar valores, ocultar/mostrar, agregar, borrar.
//   costo  = costo de compra (columna E del Excel)
//   precio = precio de venta (columna C del Excel, ya incluye el margen)
//   margen = % de ganancia del proveedor sobre ese producto (columna F)
const ICONOS = {
  'Líquidos 5L': '#E1F3FE', 'Líquidos 1L': '#E1F3FE', 'Accesorios': '#F7F6F3',
  'Piso': '#EDF3EC', 'Cocina': '#E1F3FE', 'Baño': '#FBF3DB', 'Vidrios': '#E1F3FE',
  'Pileta': '#E1F3FE', 'Ropa': '#FDEBEC', 'General': '#F7F6F3'
};
function crearStore(localStorage, catalogoInput){
  // Version 11: el catalogo viene importado (js/catalogo.js). No se edita a mano.
  // Cada producto: {codigo, nombre, detalle, categoria, presentacion, provId,
  //                 costo, precio, margen, alerta, stock, activo, foto}
  const KEY = 'almacen_mi_limpieza_v11';
  const CATALOGO_SEED = catalogoInput || {productos:[], proveedores:[]};
  let idCounter=0;
  const newId=prefix=>prefix+(typeof crypto!=='undefined'&&crypto.randomUUID?crypto.randomUUID():String(Date.now())+'-'+(++idCounter));
  const redondear10 = v => Math.round(v/10)*10;
  const redondear2 = v => Math.round(v*100)/100;
  // Ajustes globales de la app y sus valores por defecto (los edita Configuración).
  const AJUSTES_DEF={costoFinanciero:10, bonificacion:10, redondeo:0, margen:null};
  const ajustesDe=db=>({...AJUSTES_DEF,...(db?.cfg||{})});
  const seed = () => ({
    productos: CATALOGO_SEED.productos.map((r,i)=>({
      id:'p'+(i+1), codigo:r.codigo||'', nombre:r.nombre||'', detalle:r.detalle||'',
      categoria:r.categoria||'Accesorios', presentacion:r.presentacion||'', provId:r.provId||'',
      costo:Number(r.costo)||0, precio:Number(r.precio)||0,
      margen:(r.margen==null?null:Number(r.margen)), alerta:r.alerta||'', clave:r.clave||'',
      stock:(r.stock==null?10:r.stock), activo:(r.activo!==false), foto:''
    })),
    promociones:[], ventas:[], clientes:[{id:'c1', nombre:'Mostrador', tel:'', extra:'', deuda:0}],
    proveedores: CATALOGO_SEED.proveedores.map(p=>({id:p.id, nombre:p.nombre, tel:'', notas:p.notas||''})),
    movimientos:[], pedidos:[], turnos:[],
    // remitos: documentos emitidos (numeración correlativa compartida).
    // remito: configuración del talonario y datos del negocio para la impresión.
    remitos:[],
    remito:{puntoVenta:'0001', proximo:1, empresa:{razonSocial:'Mi Limpieza', cuit:'', domicilio:'Buenos Aires 770', localidad:'Villa María, Córdoba', telefono:'353 409 8633', instagram:'@milimpieza', email:'', inicioActividades:''}},
    listasPrecios:[{id:'revendedores',nombre:'Revendedores',precios:{}}],
    // catalogo: estado del catalogo publicado (fuente unica de verdad compartida)
    catalogo:{version:'', origen:'', url:'', aplicado:'', stockBase:{}},
    // cfg: ajustes de la app (los administra la pestaña Configuración)
    cfg:{urlCatalogo:'', costoFinanciero:10, bonificacion:10, redondeo:0, margen:null}
  });
  function load(){
    try{
      const raw = localStorage.getItem(KEY);
      if(!raw){ return migrar(); }
      const db = JSON.parse(raw);
      db.productos=db.productos||[]; db.ventas=db.ventas||[];db.promociones=Array.isArray(db.promociones)?db.promociones:[];
      db.clientes=db.clientes||seed().clientes; db.proveedores=db.proveedores||[];
      db.movimientos=db.movimientos||[]; db.pedidos=db.pedidos||[]; db.turnos=db.turnos||[];
      db.listasPrecios=Array.isArray(db.listasPrecios)?db.listasPrecios:[];if(!db.listasPrecios.some(l=>l.id==='revendedores'))db.listasPrecios.unshift({id:'revendedores',nombre:'Revendedores',precios:{}});
      db.productos.forEach(p=>{ if(p.activo==null) p.activo=true; if(p.stock==null) p.stock=0; });
      db.catalogo = db.catalogo || {version:'', origen:'', url:'', aplicado:'', stockBase:{}};
      db.catalogo.stockBase = db.catalogo.stockBase || {};
      db.remitos = Array.isArray(db.remitos) ? db.remitos : [];
      db.remito = db.remito || {puntoVenta:'0001', proximo:1, empresa:{razonSocial:'Mi Limpieza', domicilio:'Buenos Aires 770', localidad:'Villa María, Córdoba', telefono:'353 409 8633', instagram:'@milimpieza'}};
      if(db.remito.empresa == null) db.remito.empresa = {};
      db.cfg = db.cfg || {urlCatalogo:''};
      return db;
    }catch{ return seed(); }
  }
  // Si habia datos de la version demo (v10), se conservan (ventas, clientes,
  // movimientos, pedidos, turnos) y se reemplaza elcatalogo de productos por el
  // importado, respetando el stock que ya se habia cargado.
  function migrar(){
    const nuevo = seed();
    let viejo = null;
    try{ viejo = JSON.parse(localStorage.getItem('limpieza_demo_v10')||'null'); }catch{}
    if(!viejo){ save(nuevo); return nuevo; }
    const stockViejo = {}, stockViejoSinPres = {};
    (viejo.productos||[]).forEach(p=>{
      const cod = p.codigo||'';
      stockViejo[cod+'|'+p.categoria+'|'+(p.presentacion||'')] = p.stock;
      stockViejoSinPres[cod+'|'+p.categoria] = p.stock;
    });
    nuevo.productos.forEach(p=>{
      const cod = p.codigo||'';
      const k1 = cod+'|'+p.categoria+'|'+(p.presentacion||'');
      const k2 = cod+'|'+p.categoria;
      if(stockViejo[k1]!=null) p.stock = stockViejo[k1];
      else if(stockViejoSinPres[k2]!=null) p.stock = stockViejoSinPres[k2];
    });
    ['ventas','clientes','proveedores','movimientos','pedidos','turnos'].forEach(k=>{
      if(Array.isArray(viejo[k]) && viejo[k].length) nuevo[k] = viejo[k];
    });
    if(viejo.catalogo) nuevo.catalogo = Object.assign(nuevo.catalogo, viejo.catalogo);
    if(viejo.cfg) nuevo.cfg = Object.assign(nuevo.cfg, viejo.cfg);
    save(nuevo);
    return nuevo;
  }
  function save(db){ localStorage.setItem(KEY, JSON.stringify(db)); }
  // ===== CATALOGO COMPARTIDO =====
  // Fuente unica de verdad = data/catalogo.json publicado en el repo.
  // La app lo baja al abrir; si no puede, sigue con el respaldo embebido
  // (js/catalogo.js) y avisa que esta working offline.
  // Cada dispositivo conserva SUS ventas y SU stock: el remoto manda en los datos
  // del catalogo (costo, precio, margen, nombre, rubro, proveedor).
  const RUTA_CATALOGO = 'data/catalogo.json';
  const clave = p => (p.codigo||'')+'|'+(p.categoria||'')+'|'+(p.presentacion||'');

  function urlCatalogo(){
    let u='';
    try{ const db=load(); u=(db.cfg&&db.cfg.urlCatalogo)||''; }catch(e){}
    if(u) return u;
    if(typeof location==='undefined' || location.protocol==='file:') return '';
    return RUTA_CATALOGO;
  }
  function setUrlCatalogo(u){
    const db=load(); db.cfg = db.cfg||{}; db.cfg.urlCatalogo=(u||'').trim(); save(db);
  }
  function guardarAjustes(cambios={}){
    const db=load();
    const actual=ajustesDe(db);
    const num=(v,def)=>{if(v===''||v==null)return def;const n=Number(v);return Number.isFinite(n)?n:def;};
    const costoFinanciero=num(cambios.costoFinanciero??actual.costoFinanciero,actual.costoFinanciero);
    if(!(costoFinanciero>=0&&costoFinanciero<100))throw new Error('El costo financiero debe estar entre 0% y menos de 100%.');
    const bonificacion=num(cambios.bonificacion??actual.bonificacion,actual.bonificacion);
    if(!(bonificacion>=0&&bonificacion<=50))throw new Error('La bonificación debe estar entre 0% y 50%.');
    const redondeo=num(cambios.redondeo??actual.redondeo,actual.redondeo);
    if(![0,10,50,100].includes(redondeo))throw new Error('Elegí un redondeo válido.');
    const bruto=cambios.margen===undefined?actual.margen:cambios.margen;
    const margen=(bruto===''||bruto==null)?null:num(bruto,null);
    if(margen!==null&&!(margen>= -100&&margen<=1000))throw new Error('El margen por defecto debe estar entre -100% y 1000%.');
    db.cfg={...(db.cfg||{}),costoFinanciero,bonificacion,redondeo,margen};
    save(db);
    return ajustesDe(db);
  }
  function ajustes(){return ajustesDe(load());}
  // De donde viene el catalogo que se esta usando ahora.
  function estadoCatalogo(){
    const db=load(); const c=db.catalogo||{};
    return {
      version:c.version||'', origen:c.origen||'', url:c.url||urlCatalogo(),
      aplicado:c.aplicado||'', fuente: c.version?'remoto':'embebido',
      stockBase: c.stockBase||{}
    };
  }
  // Aplica el catalogo publicado encima del local.
  // - costo/precio/margen/nombre/rubro/proveedor: los del remoto (verdad compartida)
  // - visible/oculto: se respeta la decision LOCAL (cada equipo puede tapar algo)
  // - stock: manda el remoto SOLO donde este equipo no movio nada; si movio, queda
  //   el local y se marca la diferencia para que el deposito la concilie.
  function aplicarRemoto(j){
    const db=load();
    const previos={};
    db.productos.forEach(p=>{
      if(p.proveedorNombre==null && p.provId) p.proveedorNombre=(db.proveedores.find(x=>x.id===p.provId)||{}).nombre||'';
      previos[clave(p)]=p;
    });
    const stockBase={}; const precioBase={}; const drift=[]; const driftP=[]; const locales=[];
    const out=[];
    const base0S=(db.catalogo&&db.catalogo.stockBase)||{};
    const base0P=(db.catalogo&&db.catalogo.precioBase)||{};
    const dif=(a,b)=>Math.abs((Number(a)||0)-(Number(b)||0))>0.004;
    const difM=(x,y)=>((x==null?null:Math.round(Number(x)*100))!==(y==null?null:Math.round(Number(y)*100)));
    j.productos.forEach((r,i)=>{
      const k=(r.codigo||'')+'|'+(r.categoria||'')+'|'+(r.presentacion||'');
      const prev=previos[k];
      const p={
        id: prev?prev.id:'p'+(Date.now()+i),
        codigo:r.codigo||'', nombre:r.nombre||'', detalle:r.detalle||'',
        categoria:r.categoria||'Accesorios', presentacion:r.presentacion||'',
        provId:r.provId||'', proveedorNombre:r.prov||(prev?prev.proveedorNombre:''),
        costo:Number(r.costo)||0, precio:Number(r.precio)||0,
        margen:(r.margen==null?null:Number(r.margen)), alerta:r.alerta||'', clave:r.clave||'',
        stock:Number(r.stock)||0,
        activo: prev? (prev.activo!==false) : (r.activo!==false),
        foto: (prev?.fotoOnlineRevision||prev?.fotoPendiente) ? (prev.foto||'') : (prev ? (prev.foto||r.foto||'') : (r.foto||'')),
        fotoOnlineKey:prev?.fotoOnlineKey, fotoOnlineRevision:prev?.fotoOnlineRevision, fotoPendiente:prev?.fotoPendiente||false
      };
      const basePrev = prev ? base0S[k] : undefined;
      if(prev && basePrev!=null && basePrev!==prev.stock){
        p.stock = prev.stock;
        drift.push({id:p.id, codigo:p.codigo, nombre:p.nombre, local:p.stock, publicado:basePrev});
      }
      // Si este equipo edito costo/precio/margen antes de publicar, quedan los locales.
      const pbPrev = prev ? base0P[k] : undefined;
      if(prev && pbPrev!=null &&
         (dif(prev.costo,pbPrev.costo)||dif(prev.precio,pbPrev.precio)||difM(prev.margen,pbPrev.margen))){
        p.costo=prev.costo; p.precio=prev.precio; p.margen=(prev.margen==null?null:prev.margen);
        driftP.push({id:p.id, codigo:p.codigo, nombre:p.nombre, publicado:pbPrev.precio, local:p.precio});
      }
      if(prev && db.preciosOnline?.entries?.some(row=>precioKey(row.product)===precioKey(prev))){p.costo=prev.costo;p.precio=prev.precio;p.margen=prev.margen;}
      stockBase[k]=p.stock;
      precioBase[k]={costo:Number(r.costo)||0, precio:Number(r.precio)||0, margen:(r.margen==null?null:Number(r.margen))};
      out.push(p);
    });
    // productos que solo existen en este equipo (agregados a mano): se conservan
    const remotas=new Set(j.productos.map(r=>(r.codigo||'')+'|'+(r.categoria||'')+'|'+(r.presentacion||'')));
    db.productos.forEach(p=>{
      const k=clave(p);
      if(previos[k] && !remotas.has(k)){ out.push(p); locales.push(p); }
    });
    db.productos=out;
    if(j.proveedores && j.proveedores.length){
      db.proveedores=j.proveedores.map(p=>({id:p.id, nombre:p.nombre, tel:p.tel||'', notas:p.notas||''}));
    }
    db.catalogo = db.catalogo||{};
    db.catalogo.version=j.version||'';
    db.catalogo.origen=j.origen||'';
    db.catalogo.url=urlCatalogo();
    db.catalogo.aplicado=new Date().toISOString();
    db.catalogo.stockBase=stockBase;
    db.catalogo.precioBase=precioBase;
    save(db);
    return {productos:out.length, drift:drift, driftP:driftP, locales:locales};
  }
  // Descarga el catalogo publicado. {ok, msg, drift}
  async function cargarRemoto(){
    const url=urlCatalogo();
    if(!url) return {ok:false, msg:'Sin URL de catalogo (abierto con file://). Se usa el respaldo local.'};
    try{
      const sep=url.includes('?')?'&':'?';
      const r=await fetch(url+sep+'t='+Date.now(), {cache:'no-store'});
      if(!r.ok) return {ok:false, msg:'No se pudo leer el catalogo (HTTP '+r.status+')'};
      const j=await r.json();
      if(!j || !Array.isArray(j.productos) || !j.productos.length) return {ok:false, msg:'Catalogo vacio o con formato inesperado'};
      const res=aplicarRemoto(j);
      let msg='Catalogo actualizado: '+res.productos+' productos';
      if(res.drift.length) msg+=' · '+res.drift.length+' con diferencia de stock';
      if(res.driftP.length) msg+=' · '+res.driftP.length+' con precio pendiente de publicar';
      return {ok:true, msg:msg, drift:res.drift};
    }catch(e){
      return {ok:false, msg:'Sin conexion o no se pudo leer el catalogo: '+(e&&e.message||e)};
    }
  }
  // El catalogo tal como esta en este dispositivo, listo para publicar.
  function catalogoParaPublicar(){
    const db=load();
    const provNombre=id => (db.proveedores.find(x=>x.id===id)||{}).nombre||'';
    return {
      version:new Date().toISOString().replace(/\.\d+Z$/,'Z'),
      generado:'panel de precios',
      origen:(db.catalogo&&db.catalogo.origen)||'',
      proveedores:db.proveedores.map(p=>({id:p.id, nombre:p.nombre, tel:p.tel||'', notas:p.notas||''})),
      productos:db.productos.map(p=>({
        codigo:p.codigo, nombre:p.nombre, detalle:p.detalle||'',
        presentacion:p.presentacion||'', categoria:p.categoria,
        prov:provNombre(p.provId), provId:p.provId,
        costo:p.costo, precio:p.precio, margen:p.margen, alerta:p.alerta||'',
        stock:p.stock, activo:p.activo!==false, foto:p.foto||''
      }))
    };
  }
  // Stable price identity matches the photo identity; browser IDs are local.
  const precioKey=p=>{const clean=v=>String(v??'').normalize('NFC').trim();const code=clean(p.codigo);return JSON.stringify([code?'codigo':'nombre',code||clean(p.nombre),clean(p.categoria)||'Accesorios',clean(p.presentacion)]);};
  const precioIgual=(a,b)=>!!a&&!!b&&['costo','precio','margen'].every(k=>k==='margen'&&(a[k]==null||b[k]==null)?a[k]==null&&b[k]==null:Math.abs(Number(a[k])-Number(b[k]))<.005);
  function basePrecio(db,p){
    const online=db.preciosOnline?.entries?.find(r=>precioKey(r.product)===precioKey(p));
    return online||(db.catalogo?.precioBase||{})[clave(p)]||CATALOGO_SEED.productos.find(r=>precioKey(r)===precioKey(p));
  }
  function preciosPendientes(){const db=load();return db.productos.filter(p=>!precioIgual(p,basePrecio(db,p))).map(p=>({product:{codigo:p.codigo||'',nombre:p.nombre||'',categoria:p.categoria||'Accesorios',presentacion:p.presentacion||''},costo:p.costo,precio:p.precio,margen:p.margen??null}));}
  function aplicarPreciosOnline(packet){
    const db=load(),previous=db.preciosOnline||{},conflicts=new Set(previous.conflicts||[]);
    const byKey=new Map(packet.entries.map(r=>[precioKey(r.product),r]));
    for(const p of db.productos){
      const key=precioKey(p),row=byKey.get(key);if(!row)continue;
      const base=basePrecio(db,p),pending=!precioIgual(p,base);
      if(pending&&!precioIgual(p,row)){
        if(!precioIgual(base,row))conflicts.add(key);
      }else{
        for(const k of ['costo','precio','margen'])p[k]=row[k];
        conflicts.delete(key);
      }
    }
    db.preciosOnline={revision:packet.revision,entries:packet.entries,conflicts:[...conflicts],checked:new Date().toISOString()};save(db);
  }
  // Productos donde el stock local se aparto del publicado.
  function driftStock(){
    const db=load(); const base=(db.catalogo&&db.catalogo.stockBase)||{};
    const out=[];
    db.productos.forEach(p=>{
      const k=clave(p);
      if(base[k]!=null && base[k]!==p.stock) out.push({p:p, publicado:base[k], local:p.stock, dif:p.stock-base[k]});
    });
    return out;
  }
  // Productos donde el costo/precio/margen local se aparto del publicado.
  function driftPrecio(){
    const db=load(); const base=(db.catalogo&&db.catalogo.precioBase)||{};
    if(db.preciosOnline)return db.productos.filter(p=>!precioIgual(p,basePrecio(db,p))).map(p=>({p,publicado:basePrecio(db,p)?.precio,local:p.precio}));
    const out=[];
    const dif=(a,b)=>Math.abs((Number(a)||0)-(Number(b)||0))>0.004;
    const difM=(x,y)=>((x==null?null:Math.round(Number(x)*100))!==(y==null?null:Math.round(Number(y)*100)));
    db.productos.forEach(p=>{
      const k=clave(p); const b=base[k];
      if(b!=null && (dif(p.costo,b.costo)||dif(p.precio,b.precio)||difM(p.margen,b.margen)))
        out.push({p:p, publicado:b.precio, local:p.precio});
    });
    return out;
  }
  const margenReal=(precio,costo)=>costo>0?Math.round((precio/costo-1)*1e12)/1e10:null;
  // Importación de la lista completa del proveedor: cómo se reconoce un producto.
  // Primero por código+presentación; si no coincide, por código cuando es único en
  // ambos lados (la planilla cambió cómo escribe la presentación, no el producto).
  const normImportacion=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]/g,'');
  const claveImportacion=p=>(normImportacion(p.codigo)||normImportacion(p.nombre))+'|'+normImportacion(p.presentacion);
  // La semilla trae su clave para distinguir presentaciones con el mismo código.
  const claveDe=p=>String(p.clave||claveImportacion(p));
  const tamanoImportacion=p=>{const m=/^(\d+(?:X\d+)?)/.exec(normImportacion(p.presentacion));return m?m[1]:'';};
  function filasConEnvase(db,filas){return filas.map(f=>{const tipo=tipoEnvase(f),envaseId=tipo&&db.catalogo?.envases?.[tipo];if(!envaseId)return f;const incluido=Number(f.envaseIncluido)||0,precio=redondear2(Number(f.precio)-incluido);if(precio<0)throw new Error('El precio del líquido no puede ser negativo.');const costo=Number(f.costoLiquido)>0?Number(f.costoLiquido):f.costo;return {...f,precio,costo,margen:margenReal(precio,costo),envaseId};});}
  function emparejarImportacion(db,filas){
    const cuenta=(mapa,valor)=>{const k=normImportacion(valor);if(k)mapa.set(k,(mapa.get(k)||0)+1);};
    const porFila=new Map(),porCatalogo=new Map(),porTamanoFila=new Map(),porTamanoCatalogo=new Map();
    filas.forEach(f=>cuenta(porFila,f.codigo));
    db.productos.forEach(p=>cuenta(porCatalogo,p.codigo));
    const tamanoClave=p=>{const c=normImportacion(p.codigo),t=tamanoImportacion(p);return c&&t?c+'|'+t:'';};
    filas.forEach(f=>{const k=tamanoClave(f);if(k)porTamanoFila.set(k,(porTamanoFila.get(k)||0)+1);});
    db.productos.forEach(p=>{const k=tamanoClave(p);if(k)porTamanoCatalogo.set(k,(porTamanoCatalogo.get(k)||0)+1);});
    const porClave=new Map(),porCodigo=new Map(),porTamano=new Map(),nombreProv=id=>(db.proveedores.find(p=>p.id===id)||{}).nombre||'',usados=new Set();
    for(const p of db.productos){
      const k=claveDe(p);if(!porClave.has(k))porClave.set(k,p);
      const c=normImportacion(p.codigo);if(c&&porCatalogo.get(c)===1)porCodigo.set(c,p);
      const t=tamanoClave(p);if(t&&porTamanoCatalogo.get(t)===1)porTamano.set(t,p);
    }
    return filas.map(fila=>{
      const clave=claveDe(fila);
      let actual=porClave.get(clave)||null;
      if(actual&&usados.has(actual.id))actual=null;
      // Código único en ambos lados: cambió cómo se escribe la presentación.
      if(!actual){const c=normImportacion(fila.codigo);const candidato=c&&porFila.get(c)===1?porCodigo.get(c):null;if(candidato&&!usados.has(candidato.id))actual=candidato;}
      // Mismo código y misma cantidad (1 Lt / 1 Kg): cambió la unidad, no el producto.
      if(!actual){const t=tamanoClave(fila);const candidato=t&&porTamanoFila.get(t)===1?porTamano.get(t):null;if(candidato&&!usados.has(candidato.id))actual=candidato;}
      if(!actual&&/^(BOTELLA|BID[OÓ]N)\b/i.test(fila.nombre)){const matches=db.productos.filter(p=>!usados.has(p.id)&&normImportacion(p.nombre)===normImportacion(fila.nombre)&&normImportacion(p.presentacion)===normImportacion(fila.presentacion));if(matches.length===1)actual=matches[0];}
      if(actual)usados.add(actual.id);
      const precio=Number(fila.precio);
      if(!actual)return {fila,actual:null,estado:Number(fila.costo)>0?'nuevo':'sin-costo'};
      const costo=Number(fila.costo)>0?Number(fila.costo):Number(actual.costo)||0;
      const margen=fila.margen==null?margenReal(precio,costo):Number(fila.margen);
      const cambia=Number(actual.precio)!==precio||Number(actual.costo)!==costo||(actual.margen??null)!==(margen??null)||actual.activo===false||
        claveDe(actual)!==clave||actual.categoria!==(fila.categoria||actual.categoria)||
        normImportacion(nombreProv(actual.provId))!==normImportacion(fila.provNombre);
      return {fila,actual,estado:cambia?'actualiza':'igual'};
    });
  }
  const listaDefault='mostrador';
  function listas(db){return [{id:listaDefault,nombre:'Mostrador',precios:{}},...(db.listasPrecios||[]).filter(l=>l.id!==listaDefault)];}
  function precioBase(db,p,listaId){const list=listas(db).find(l=>l.id===(listaId||listaDefault));if(!list)throw new Error('Lista de precios no encontrada.');return Number(list.precios?.[p.id]??p.precio);}
  function envase(db,p){if(!p.envaseId)return null;const e=db.productos.find(x=>x.id===p.envaseId);if(!e||e.id===p.id||e.envaseId)throw new Error('Revisá el envase de '+p.nombre);return e;}
  function precioEnvase(db,p,listaId){const e=envase(db,p);return e?precioBase(db,e,listaId):0;}
  const esEnvaseConfigurado=(db,id)=>Object.values(db.catalogo?.envases||{}).includes(id);
  function adicionales(db,p){return (p.adicionales||[]).filter(c=>{const producto=db.productos.find(x=>x.id===c.id);return producto&&!esEnvaseConfigurado(db,producto.id);}).map(c=>{const producto=db.productos.find(x=>x.id===c.id);if(!producto||producto.id===p.id||producto.envaseId||(producto.adicionales||[]).length||!Number.isInteger(c.cant)||c.cant<=0)throw new Error('Revisá los adicionales de '+p.nombre);return {producto,cant:c.cant};});}
  function precioAdicionales(db,p,listaId){return adicionales(db,p).reduce((total,c)=>total+precioBase(db,c.producto,listaId)*c.cant,0);}
  // El costo financiero es un % sobre el total (liquido + envase/adicionales): por eso
  // tambien se multiplican los complementos por el factor financiero.
  function precioComplementos(db,p,listaId,incluir){const bruto=precioAdicionales(db,p,listaId)+(incluyeEnvase(p,incluir)?precioEnvase(db,p,listaId):0);return bruto*factorFinanciero(Number(p.costoFinanciero)||0);}
  function incluyeEnvase(p,eleccion){return eleccion===undefined?p.incluirEnvaseDefecto!==false:eleccion!==false;}
  function precioLista(db,id,listaId,incluir){const promo=db.promociones?.find(p=>p.id===id);if(promo)return Number(promo.precio);const p=db.productos.find(p=>p.id===id);if(!p)throw new Error('Producto no encontrado.');return redondear2(precioBase(db,p,listaId)+precioComplementos(db,p,listaId,incluir));}
  const factorIVA=p=>1+(Number(p.iva)||0)/100;
  const factorFinanciero=tasa=>1+tasa/100;
  const factorVenta=p=>factorIVA(p)*factorFinanciero(p.costoFinanciero??0);
  function calcularPrecioFinanciero({costo, iva, margen, costoFinanciero, envasePrecio=0, precioFinal, modo}){
    if(!Number.isFinite(costo)||costo<0||![0,10.5,21].includes(iva)||!Number.isFinite(envasePrecio)||envasePrecio<0){
      throw new Error('Ingresá un costo válido y seleccioná el IVA.');
    }
    if(!Number.isFinite(costoFinanciero)||costoFinanciero<0||costoFinanciero>=100){
      throw new Error('El costo financiero debe estar entre 0% y menos de 100%.');
    }
    const multiplicadorFinanciero=factorFinanciero(costoFinanciero);
    const tasaIVA=iva/100;
    const inverso=modo==='precioFinal';
    let costoConGanancia, precioBase;
    if(inverso){
      const minimo=envasePrecio*multiplicadorFinanciero;
      if(!Number.isFinite(precioFinal)||precioFinal<minimo){
        throw new Error('Ingresá un precio válido que cubra los envases y adicionales.');
      }
      // El costo financiero se aplica sobre el total (liquido + envases): se despeja al reves.
      const totalSinCF=precioFinal/multiplicadorFinanciero;
      costoConGanancia=(totalSinCF-envasePrecio)/(1+tasaIVA);
      precioBase=costoConGanancia*(1+tasaIVA)*multiplicadorFinanciero;
      margen=costo>0?(costoConGanancia-costo)/costo*100:null;
    }else{
      if(!Number.isFinite(margen)||margen< -100)throw new Error('Ingresá una ganancia de al menos -100%.');
      costoConGanancia=costo*(1+margen/100);
      precioBase=costoConGanancia*(1+tasaIVA)*multiplicadorFinanciero;
      precioFinal=precioBase+envasePrecio*multiplicadorFinanciero;
    }
    if(!Number.isFinite(precioFinal)||(margen!==null&&!Number.isFinite(margen)))throw new Error('El resultado excede el rango de cálculo.');
    const ivaImporte=costoConGanancia*tasaIVA;
    const subtotalIVA=costoConGanancia+ivaImporte;
    return {costo,iva,margen,costoFinanciero,envasePrecio,precioBase,precioFinal,
      gananciaImporte:costoConGanancia-costo,costoConGanancia,ivaImporte,subtotalIVA,
      financieroImporte:precioFinal-subtotalIVA-envasePrecio};
  }
  function calcularPrecio(input){const costo=Number(input.costo),iva=Number(input.iva||0),envasePrecio=Number(input.envasePrecio||0);if(!Number.isFinite(costo)||costo<0||![0,10.5,21].includes(iva)||!Number.isFinite(envasePrecio)||envasePrecio<0)throw new Error('Costo, IVA o envase inválidos.');let neto;if(input.modo==='precioFinal'){const final=Number(input.precioFinal);if(!Number.isFinite(final)||final<envasePrecio)throw new Error('El precio final no puede ser menor al envase.');neto=(final-envasePrecio)/(1+iva/100);}else if(input.modo==='margenVenta'){const m=Number(input.margenVenta);if(!Number.isFinite(m)||m>=100)throw new Error('El margen sobre venta debe ser menor al 100%.');neto=costo/(1-m/100);}else{const m=Number(input.margen||0);if(!Number.isFinite(m)||m< -100)throw new Error('Ganancia inválida.');neto=costo*(1+m/100);}const precioBase=redondear2(neto*(1+iva/100)),precioFinal=redondear2(precioBase+envasePrecio);return {costo,iva,margen:costo>0?redondear2((neto/costo-1)*100):null,margenVenta:neto>0?redondear2((neto-costo)/neto*100):null,precioBase,precioFinal};}
  function tipoEnvase(p){if(!['Líquidos 1L','Líquidos 5L','Pileta'].includes(p.categoria))return null;const pres=String(p.presentacion||p.nombre).toUpperCase();if(/(?:^|\s)1\s*(?:L|LT|LTS)\b/.test(pres))return 'botellaId';if(/(?:^|\s)5\s*(?:L|LT|LTS)\b/.test(pres))return 'bidonId';return null;}
  function vincularEnvase(db,p){const tipo=tipoEnvase(p);if(db.catalogo?.envases&&tipo)p.envaseId=db.catalogo.envases[tipo];else delete p.envaseId;}
  function consumos(db,items,snapshot=false){
    const result=new Map(),sumar=(id,cant)=>result.set(id,(result.get(id)||0)+cant);
    const producto=(it,multiplicador)=>{const p=db.productos.find(p=>p.id===it.id);if(!p||!Number.isFinite(it.cant)||it.cant<=0)throw new Error('Producto o cantidad inválidos.');const cantidad=it.cant*multiplicador;sumar(p.id,cantidad);const e=p.envaseId&&incluyeEnvase(p,it.incluirEnvase)?envase(db,p):null, extras=adicionales(db,p);if((e||extras.length)&&!Number.isInteger(cantidad))throw new Error('Los productos con adicionales se venden por unidades enteras.');if(e)sumar(e.id,cantidad);for(const extra of extras)sumar(extra.producto.id,extra.cant*cantidad);};
    for(const it of items){if(!Number.isFinite(it.cant)||it.cant<=0)throw new Error('Cantidad inválida.');
      if(snapshot&&Array.isArray(it.consumosStock)){for(const c of it.consumosStock){if(!Number.isFinite(c.cant)||c.cant<=0)throw new Error('Componente inválido.');sumar(c.id,c.cant*it.cant);}continue;}
      if(snapshot){if(!db.productos.some(p=>p.id===it.id))throw new Error('Producto no encontrado.');sumar(it.id,it.cant);if(it.envaseVenta){if(!Number.isFinite(it.envaseVenta.cant)||it.envaseVenta.cant<=0)throw new Error('Envase inválido.');sumar(it.envaseVenta.id,it.envaseVenta.cant*it.cant);}continue;}
      const promo=db.promociones.find(p=>p.id===it.id);if(promo){if(promo.activo===false||!Number.isInteger(it.cant))throw new Error('Promoción o cantidad inválida.');for(const c of promo.items)producto(c,it.cant);}else producto(it,1);
    }return [...result].map(([id,cant])=>({id,cant}));
  }
  function comprobarStock(db,consumo){for(const it of consumo){const p=db.productos.find(p=>p.id===it.id);if(!p||p.activo===false||p.stock<it.cant)throw new Error('Sin stock suficiente de producto / envase: '+(p?.nombre||it.id));}}
  function cambiarCosto(db,p,costo){
    const anterior=Number(p.costo)||0,venta=Number(p.precio)||0;
    if(costo>anterior){
      p.precio=redondear2(anterior>0?venta*costo/anterior:costo*(1+(Number(p.margen)||0)/100)*(p.costoFinanciero==null?1:factorVenta(p)));
      for(const list of db.listasPrecios||[])if(Object.hasOwn(list.precios||{},p.id))list.precios[p.id]=redondear2(anterior>0?list.precios[p.id]*costo/anterior:list.precios[p.id]);
    }
    p.costo=costo;p.margen=margenReal(p.precio/factorVenta(p),costo);
  }
  return {
    get(){ return load(); },
    configurarEnvases(input){
      const db=load();for(const [key,re] of [['botellaId',/^BOTELLA\b/i],['bidonId',/^BID[OÓ]N\b/i]]){const e=db.productos.find(p=>p.id===input?.[key]);if(!e||e.activo===false||e.envaseId||!re.test(e.nombre)||!new RegExp('(?:^|\\s)'+(key==='botellaId'?1:5)+'\\s*(?:L|LT|LTS)\\b','i').test(e.presentacion||e.nombre))throw new Error('Elegí un envase '+(key==='botellaId'?'botella de 1 L':'bidón de 5 L')+' válido.');}
      db.catalogo.envases={botellaId:input.botellaId,bidonId:input.bidonId};let vinculados=0;for(const p of db.productos){vincularEnvase(db,p);if(p.envaseId)vinculados++;}save(db);return {vinculados};
    },
    previsualizarPrecioProducto(input){return input.costoFinanciero===undefined?calcularPrecio(input):calcularPrecioFinanciero(input);},
    guardarPromocion(input){const db=load(),id=input.id||newId('promo-'),nombre=String(input.nombre||'').trim();if(db.productos.some(p=>p.id===id)||!/^[\w-]{1,100}$/.test(id)||!nombre||nombre.length>180||!Number.isFinite(input.precio)||input.precio<=0||!Array.isArray(input.items)||!input.items.length||input.items.length>100)throw new Error('Nombre, precio y componentes de la promoción requeridos.');const items=input.items.map(c=>{if(!db.productos.some(p=>p.id===c.id)||!Number.isInteger(c.cant)||c.cant<=0||c.cant>10000||c.incluirEnvase!==undefined&&typeof c.incluirEnvase!=='boolean')throw new Error('Componente de promoción inválido.');const p=db.productos.find(p=>p.id===c.id);return {id:c.id,cant:c.cant,incluirEnvase:incluyeEnvase(p,c.incluirEnvase)};});const promo={id,nombre,precio:redondear2(input.precio),items,activo:input.activo!==false};const i=db.promociones.findIndex(p=>p.id===id);if(i<0)db.promociones.push(promo);else db.promociones[i]=promo;save(db);return promo;},
    eliminarPromocion(id){const db=load(),p=db.promociones.find(p=>p.id===id);if(!p)throw new Error('Promoción no encontrada.');p.activo=false;save(db);},
    configurarRespaldoDrive(input){const email=String(input.email||'').trim().toLowerCase();if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))throw new Error('Correo de respaldo inválido.');const db=load();db.catalogo.respaldoDrive={...(db.catalogo.respaldoDrive||{}),email,revision:db.catalogo.respaldoDrive?.email===email?db.catalogo.respaldoDrive.revision:newId('destino-')};save(db);return {email};},
    disponibilidadVenta(id,incluir){const db=load(),p=db.productos.find(p=>p.id===id),promo=db.promociones.find(p=>p.id===id);if((!p&&!promo)||(p||promo).activo===false)return 0;try{const req=consumos(db,[{id,cant:1,incluirEnvase:incluir}]);return Math.max(0,Math.floor(Math.min(...req.map(c=>{const p=db.productos.find(p=>p.id===c.id);return p?.activo!==false?(p?.stock||0)/c.cant:0;}))));}catch{return 0;}},
    comprobarStockVenta(items,snapshot=false){const db=load(),consumo=consumos(db,items,snapshot);comprobarStock(db,consumo);return consumo;},
    prepararItemsVenta(items){const db=load();return items.map(it=>{const p=db.productos.find(p=>p.id===it.id),promo=db.promociones.find(p=>p.id===it.id);if(!p&&!promo)throw new Error('Producto no encontrado.');return {...it,nombre:(p||promo).nombre,tipo:promo?'promo':'producto',consumosStock:consumos(db,[{...it,cant:1}]),envaseVenta:null};});},
    precioEnvase(id,listaId='mostrador'){const db=load(),p=db.productos.find(p=>p.id===id);return p?precioEnvase(db,p,listaId):0;},
    reset(){ const d=seed(); save(d); },
    export(){ return JSON.stringify(load(), null, 2); },
    import(json){ save(JSON.parse(json)); },
    listarListasPrecios(){return listas(load());},
    precioEnLista(id,listaId='mostrador'){return precioLista(load(),id,listaId);},
    // Precio y disponibilidad de todo el catálogo en una sola pasada.
    // La caja dibuja hasta ~300 tarjetas por búsqueda: consultarlas de a una
    // obligaba a recargar el negocio entero en cada consulta.
    catalogoVenta(clienteId){
      const db=load();
      const c=db.clientes.find(x=>x.id===clienteId);
      const lista=c?.listaPrecioId||listaDefault;
      const porId=new Map(db.productos.map(p=>[p.id,p]));
      const out={};
      for(const p of db.productos){
        let precio=Number(p.precio)||0;
        try{ precio=precioLista(db,p.id,lista,undefined); }catch{ /* precio base */ }
        let disponible=0;
        if(p.activo!==false){
          try{
            const req=consumos(db,[{id:p.id,cant:1}]);
            disponible=Math.max(0,Math.floor(Math.min(...req.map(r=>{
              const q=porId.get(r.id);
              return q?.activo!==false?(q?.stock||0)/r.cant:0;
            }))));
          }catch{ disponible=0; }
        }
        out[p.id]={precio,disponible};
      }
      return out;
    },
    precioParaCliente(id,clienteId='c1',incluir){const db=load(),c=db.clientes.find(c=>c.id===clienteId);return precioLista(db,id,c?.listaPrecioId||listaDefault,incluir);},
    previsualizarCambioCosto(id,costoNuevo){const db=load(),p=db.productos.find(p=>p.id===id);if(!p)throw new Error('Producto no encontrado.');const old={...p},precioAnterior=precioLista(db,p.id,listaDefault);cambiarCosto(db,p,Number(costoNuevo));return {costoAnterior:old.costo,costoNuevo:p.costo,precioAnterior,precioNuevo:precioLista(db,p.id,listaDefault),margenNuevo:p.margen};},
    editarPrecio(id,field,value){
      if(!['costo','margen','precio'].includes(field))throw new Error('Campo de precio inválido.');
      const n=Number(value);if(!Number.isFinite(n)||n<(field==='margen'?-100:0))throw new Error('Precio inválido.');
      const db=load(),p=db.productos.find(p=>p.id===id);if(!p)throw new Error('Producto no encontrado.');
      if(field==='costo')cambiarCosto(db,p,n);
      if(field==='precio'){const base=redondear2(n-precioComplementos(db,p,listaDefault));if(base<0)throw new Error('La venta final no puede ser menor al precio del envase.');p.precio=base;p.margen=margenReal(p.precio/factorVenta(p),p.costo);}
      if(field==='margen'){p.margen=n;p.precio=redondear2(p.costo*(1+n/100)*factorVenta(p));}
      save(db);return p;
    },
    guardarListaPrecios(input){
      const db=load(),id=String(input.id||newId('lista-')),nombre=String(input.nombre||'').trim();
      if(id===listaDefault||nombre.toLowerCase()==='mostrador'||!nombre||nombre.length>100)throw new Error('Nombre de lista inválido.');
      const existing=db.listasPrecios.find(l=>l.id===id);
      if(db.listasPrecios.some(l=>l.id!==id&&l.nombre.toLowerCase()===nombre.toLowerCase()))throw new Error('Ya existe una lista con ese nombre.');
      if(existing)existing.nombre=nombre;else db.listasPrecios.push({id,nombre,precios:{}});save(db);return {id,nombre};
    },
    eliminarListaPrecios(id){const db=load();if([listaDefault,'revendedores'].includes(id))throw new Error('La lista predeterminada no se elimina.');if(db.clientes.some(c=>c.listaPrecioId===id))throw new Error('La lista está asignada a un cliente. Reasignalo primero.');db.listasPrecios=db.listasPrecios.filter(l=>l.id!==id);save(db);},
    editarPrecioLista(listaId,id,field,value){
      if(!listaId||listaId===listaDefault)return this.editarPrecio(id,field,value);
      if(!['margen','precio'].includes(field))throw new Error('El costo es común. Modificalo en Mostrador.');
      const db=load(),list=db.listasPrecios.find(l=>l.id===listaId),p=db.productos.find(p=>p.id===id),n=Number(value);
      if(!list||!p||!Number.isFinite(n)||n<(field==='margen'?-100:0))throw new Error('Lista, producto o precio inválido.');
      const base=redondear2(field==='precio'?n-precioComplementos(db,p,listaId):p.costo*(1+n/100)*factorVenta(p));if(base<0)throw new Error('La venta final no puede ser menor al precio del envase.');list.precios=list.precios||{};list.precios[id]=base;save(db);
    },
    aplicarMargenLista(listaId,margen,categoria){
      if(listaId===listaDefault)return this.aplicarMargen(margen,categoria);
      const db=load(),list=db.listasPrecios.find(l=>l.id===listaId),n=Number(margen);if(!list||!Number.isFinite(n)||n< -100)throw new Error('Lista o margen inválido.');let count=0;
      for(const p of db.productos)if((!categoria||p.categoria===categoria)&&p.costo>0){list.precios[p.id]=redondear2(p.costo*(1+n/100)*factorVenta(p));count++;}save(db);return count;
    },
    restablecerPrecioLista(listaId,id){const db=load(),list=db.listasPrecios.find(l=>l.id===listaId);if(!list)throw new Error('Lista no encontrada.');delete list.precios[id];save(db);},
    aplicarComparacionCostos(rows){
      if(!Array.isArray(rows)||!rows.length)throw new Error('Elegí cambios para aplicar.');
      const db=load(),seen=new Set();
      for(const row of rows){const p=db.productos.find(p=>p.id===row.id);if(!p||seen.has(row.id)||!Number.isFinite(row.costoNuevo)||row.costoNuevo<0)throw new Error('Cambio de costo inválido.');if(Math.abs(p.costo-row.costoAnterior)>.004)throw new Error('El costo cambió en otro equipo. Actualizá la comparación.');seen.add(row.id);}
      for(const row of rows)cambiarCosto(db,db.productos.find(p=>p.id===row.id),row.costoNuevo);
      save(db);return rows.length;
    },
    registrarCompraHistorica(input){
      const db=load(),cliente=db.clientes.find(c=>c.id===input.clienteId);
      if(!cliente||!Array.isArray(input.items)||!input.items.length)throw new Error('Cliente y productos requeridos.');
      const fecha=/^\d{4}-\d{2}-\d{2}$/.test(input.fecha)?input.fecha+'T12:00:00-03:00':input.fecha;
      const date=new Date(fecha),onlyDate=/^\d{4}-\d{2}-\d{2}$/.test(input.fecha),today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Argentina/Buenos_Aires',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
      if(!Number.isFinite(date.getTime())||(onlyDate?(date.toISOString().slice(0,10)!==input.fecha||input.fecha>today):date.getTime()>Date.now()))throw new Error('La fecha de la compra anterior es inválida.');
      const items=input.items.map(i=>{const p=db.productos.find(p=>p.id===i.id);if(!p||!Number.isFinite(i.cant)||i.cant<=0||!Number.isFinite(i.precio)||i.precio<0)throw new Error('Producto, cantidad o precio inválido.');return {...i,nombre:p.nombre};});
      const v={id:newId('hist-'),fecha:date.toISOString(),clienteId:cliente.id,clienteSnapshot:{id:cliente.id,nombre:cliente.nombre,extra:cliente.extra||'',documento:cliente.documento||'',condicionIva:cliente.condicionIva||''},items,total:redondear2(items.reduce((a,i)=>a+i.cant*i.precio,0)),historica:true,pago:'historica',turnoId:null,notas:String(input.notas||'')};db.ventas.unshift(v);save(db);return v;
    },
    asignarProveedor(ids,provId){
      const db=load();if(!db.proveedores.some(p=>p.id===provId))throw new Error('Proveedor no encontrado.');
      const set=new Set(ids);db.productos.forEach(p=>{if(set.has(p.id))p.provId=provId;});save(db);
    },
    // Carga la lista completa del proveedor: crea lo nuevo, actualiza costo/margen/
    // proveedor de lo que ya existe y oculta (no borra) lo que salió de la lista.
    // Nunca toca stock, fotos ni ventas: el stock se cuenta y las fotos se suben aparte.
    importarCatalogo(input){
      const db=load(),originales=input?.filas;
      const filas=Array.isArray(originales)?filasConEnvase(db,originales):originales;
      if(!Array.isArray(filas)||!filas.length||filas.length>2000)throw new Error('La lista debe tener entre 1 y 2000 productos.');
      const proveedores=new Map(db.proveedores.map(p=>[normImportacion(p.nombre),p])),nuevosProv=[];
      const provId=nombre=>{const k=normImportacion(nombre);let p=proveedores.get(k);if(!p){p={id:newId('pv'),nombre:String(nombre).trim().slice(0,80),tel:'',notas:''};db.proveedores.push(p);proveedores.set(k,p);nuevosProv.push(p.nombre);}return p.id;};
      let creados=0,actualizados=0,iguales=0,sinCosto=0;const enLista=new Set();
      for(const {fila:f,actual,estado} of emparejarImportacion(db,filas)){
        if(!actual){
          if(estado==='sin-costo'){sinCosto++;continue;}
          const nuevo={id:newId('p'),codigo:String(f.codigo||'').slice(0,40),nombre:String(f.nombre).slice(0,180),detalle:String(f.detalle||'').slice(0,300),categoria:f.categoria||'Accesorios',presentacion:String(f.presentacion||'').slice(0,40),provId:provId(f.provNombre),costo:Number(f.costo),precio:Number(f.precio),margen:f.margen==null?null:Number(f.margen),alerta:String(f.aviso||'').slice(0,200),stock:0,activo:true,foto:''};
          if(String(f.clave||'')&&String(f.clave)!==claveImportacion(f))nuevo.clave=String(f.clave).slice(0,240);
          vincularEnvase(db,nuevo);db.productos.push(nuevo);enLista.add(claveDe(nuevo));creados++;
          continue;
        }
        const precioAnterior=Number(actual.precio)||0,id=provId(f.provNombre);
        actual.costo=Number(f.costo)>0?Number(f.costo):Number(actual.costo)||0;
        actual.precio=Number(f.precio);
        actual.margen=actual.iva!=null?margenReal(actual.precio/factorVenta(actual),actual.costo):(f.margen==null?margenReal(actual.precio,actual.costo):Number(f.margen));
        actual.provId=id;actual.categoria=f.categoria||actual.categoria||'Accesorios';actual.activo=true;
        if(!actual.codigo&&f.codigo)actual.codigo=String(f.codigo).slice(0,40);
        // Si el código es único en ambos lados, cambió la presentación escrita y no el producto.
        if(f.presentacion&&claveDe(actual)!==claveDe(f))actual.presentacion=String(f.presentacion).slice(0,40);
        if(precioAnterior>0&&actual.precio!==precioAnterior)for(const lista of db.listasPrecios||[])if(Object.hasOwn(lista.precios||{},actual.id))lista.precios[actual.id]=redondear2(lista.precios[actual.id]*actual.precio/precioAnterior);
        if(String(f.clave||'')&&String(f.clave)!==claveImportacion(f))actual.clave=String(f.clave).slice(0,240);
        else delete actual.clave;
        vincularEnvase(db,actual);enLista.add(claveDe(actual));
        estado==='igual'?iguales++:actualizados++;
      }
      let ocultados=0;
      if(input.ocultarFaltantes!==false)for(const p of db.productos)if(p.activo!==false&&!enLista.has(claveDe(p))&&!Object.values(db.catalogo.envases||{}).includes(p.id)){p.activo=false;ocultados++;}
      save(db);
      return {creados,actualizados,iguales,ocultados,sinCosto,proveedores:nuevosProv};
    },
    // Vista previa: qué se crea, qué se actualiza y qué sale de la lista.
    clasificarImportacion(filas){
      if(!Array.isArray(filas)||!filas.length||filas.length>2000)throw new Error('La lista debe tener entre 1 y 2000 productos.');
      const db=load(),resultado=emparejarImportacion(db,filasConEnvase(db,filas));
      const enLista=new Set(resultado.filter(r=>r.actual).map(r=>claveDe(r.actual)));
      const salen=db.productos.filter(p=>p.activo!==false&&!enLista.has(claveDe(p))&&!Object.values(db.catalogo.envases||{}).includes(p.id));
      return {resultado,salen};
    },
    upsertProducto(p){ const db=load(); const i=db.productos.findIndex(x=>x.id===p.id);
      if(i>=0)db.productos[i]=p; else db.productos.push(p); save(db); },
    guardarProductoEdicion(draft,base){
      const db=load(),index=db.productos.findIndex(p=>p.id===draft.id);
      if(!base){if(index>=0)throw new Error('El producto ya existe. Actualizá la lista.');const nuevo={...draft};if(nuevo.iva!=null&&nuevo.costoFinanciero==null)nuevo.margen=nuevo.costo>0?redondear2(margenReal(nuevo.precio/factorVenta(nuevo),nuevo.costo)):null;vincularEnvase(db,nuevo);adicionales(db,nuevo);if(nuevo.adicionales?.some(c=>c.id===nuevo.envaseId))throw new Error('El envase ya está incluido automáticamente.');db.productos.push(nuevo);save(db);return;}
      if(index<0)throw new Error('El producto fue eliminado en otra pestaña.');
      const current=db.productos[index],next={...current};
      const fields=['codigo','nombre','categoria','presentacion','costo','precio','margen','iva','costoFinanciero','incluirEnvaseDefecto','stock','activo','provId'];
      const pricing=['costo','precio','margen','iva','costoFinanciero'];
      if(draft.costoFinanciero!=null&&pricing.some(k=>draft[k]!==base[k])&&pricing.some(k=>current[k]!==base[k]&&current[k]!==draft[k])){
        throw new Error('El precio o los datos de cálculo cambiaron en otro equipo. Reabrí la edición.');
      }
      const identifiers=['codigo','categoria','presentacion',...(!base.codigo?['nombre']:[])];
      for(const field of identifiers)if(current[field]!==base[field]&&draft[field]!==current[field])throw new Error('La identidad del producto cambió en otra pestaña. Reabrí la edición.');
      for(const field of fields){
        if(draft[field]===base[field])continue;
        if(current[field]!==base[field]&&current[field]!==draft[field])throw new Error('Cambió '+field+' durante la subida. Reabrí la edición; la foto puede haberse guardado online.');
        next[field]=draft[field];
      }
      if(JSON.stringify(draft.adicionales||[])!==JSON.stringify(base.adicionales||[])){if(JSON.stringify(current.adicionales||[])!==JSON.stringify(base.adicionales||[])&&JSON.stringify(current.adicionales||[])!==JSON.stringify(draft.adicionales||[]))throw new Error('Los adicionales cambiaron en otro equipo. Reabrí la edición.');next.adicionales=draft.adicionales||[];}
      for(const field of ['foto','fotoOnlineKey','fotoOnlineRevision','fotoPendiente'])next[field]=draft[field];
      if(next.iva!=null&&next.costoFinanciero==null&&pricing.some(k=>next[k]!==current[k]))next.margen=next.costo>0?redondear2(margenReal(next.precio/factorVenta(next),next.costo)):null;
      vincularEnvase(db,next);adicionales(db,next);if(next.adicionales?.some(c=>c.id===next.envaseId))throw new Error('El envase ya está incluido automáticamente.');db.productos[index]=next;save(db);
    },
    // Apply photo fields to fresh data, never a stale snapshot of sales/stock.
    actualizarFotos(patches){
      const db=load();let changed=false;
      for(const patch of patches){
        const p=db.productos.find(x=>x.id===patch.id);if(!p)continue;
        const fields=['codigo','categoria','presentacion'];
        if(fields.some(k=>String(p[k]||(k==='categoria'?'Accesorios':'')).normalize('NFC').trim()!==String(patch.product[k]||'').normalize('NFC').trim()))continue;
        if(!p.codigo&&p.nombre!==patch.product.nombre)continue;
        if((p.foto||'')!==patch.previousFoto||p.fotoOnlineRevision!==patch.previousRevision)continue;
        for(const field of ['foto','fotoOnlineKey','fotoOnlineRevision','fotoPendiente'])p[field]=patch[field];
        changed=true;
      }
      if(changed)save(db);return changed;
    },
    eliminar(id){ const db=load();if(db.promociones.some(p=>p.items.some(c=>c.id===id))||db.productos.some(p=>p.envaseId===id||(p.adicionales||[]).some(c=>c.id===id))||Object.values(db.catalogo.envases||{}).includes(id))throw new Error('El producto está vinculado como envase o adicional. No se puede borrar.');db.productos=db.productos.filter(x=>x.id!==id);for(const l of db.listasPrecios)delete l.precios[id]; save(db); },
    // Actualiza costo / precio / margen de productos ya cargados.
    // El codigo se repite entre 1L y 5L: se desambigua por categoria y presentacion.
    // lista: [{codigo?, nombre?, presentacion?, costo?, precio?, margen?, provId?}]
    actualizarPrecios(lista, categoria){
      const db=load(); let tocados=0; const faltan=[];
      lista.forEach(r=>{
        const pool = categoria ? db.productos.filter(x=>x.categoria===categoria) : db.productos;
        let p=null;
        if(r.codigo){
          const cod=String(r.codigo).toLowerCase();
          const pres=r.presentacion?String(r.presentacion).toLowerCase():null;
          p=pool.find(x=>String(x.codigo||'').toLowerCase()===cod && (!pres || String(x.presentacion||'').toLowerCase()===pres));
          if(!p) p=pool.find(x=>String(x.codigo||'').toLowerCase()===cod);
        }
        if(!p && r.nombre){
          const nom=String(r.nombre).toLowerCase();
          p=pool.find(x=>String(x.nombre||'').toLowerCase()===nom);
        }
        if(!p){ faltan.push(r.codigo||r.nombre||'?'); return; }
        if(r.costo!=null && r.costo!=='') p.costo=Number(r.costo);
        if(r.margen!=null && r.margen!=='') p.margen=Number(r.margen);
        if(r.precio!=null && r.precio!==''){const base=redondear2(Number(r.precio)-precioComplementos(db,p,listaDefault));if(base<0)throw new Error('La venta final no puede ser menor al envase.');p.precio=base;}
        else if(r.costo!=null && r.costo!=='' && p.margen!=null && p.iva!=null)p.precio=redondear2(p.costo*(1+p.margen/100)*factorVenta(p));
        p.margen=margenReal(p.precio/factorVenta(p),p.costo);
        if(r.provId) p.provId=r.provId;
        tocados++;
      });
      save(db); return {tocados, faltan};
    },
    // Precio de venta = costo + margen%.
    // pct === 'propio' usa el margen que trae cada producto del proveedor.
    // Ambos modos guardan margen y precio con precisión de centavos.
    aplicarMargen(pct, soloRubro){
      const db=load(); let n=0;
      const propio = (pct==='propio' || pct==='');
      db.productos.forEach(p=>{
        if(soloRubro && p.categoria!==soloRubro) return;
        if(propio){
          if(p.margen==null) return;
          p.precio = redondear2(p.costo*(1+p.margen/100)*(p.costoFinanciero==null?1:factorVenta(p)));
        } else {
          p.margen=Number(pct);
          p.precio = redondear2(p.costo*(1+p.margen/100)*(p.costoFinanciero==null?1:factorVenta(p)));
        }
        n++;
      });
      save(db); return n;
    },
    // Renombrar, fusionar o quitar un rubro.
    // El rubro no es una entidad aparte: es el texto `categoria` de cada producto,
    // así que existe mientras algún producto lo tenga. `hacia` vacío = 'General'.
    renombrarRubro(desde, hacia){
      const origen=String(desde??'').trim();
      const destino=String(hacia??'').trim()||'General';
      if(!origen) throw new Error('Elegí el rubro a cambiar');
      if(origen===destino) return 0;
      const db=load(); let n=0;
      db.productos.forEach(p=>{
        if((p.categoria||'General')!==origen) return;
        p.categoria=destino; n++;
      });
      if(n) save(db);
      return n;
    },
    // --- Remitos: numeración correlativa por punto de venta, compartida ---
    remitoConfig(){const db=load();return db.remito||{puntoVenta:'0001',proximo:1,empresa:{}};},
    configurarRemito(cfg){
      const db=load();
      const actual=db.remito||{puntoVenta:'0001',proximo:1,empresa:{}};
      const empresa={...actual.empresa};
      for(const [k,v] of Object.entries(cfg?.empresa||{})) empresa[k]=String(v??'').trim().slice(0,120);
      const limpio=String(cfg?.puntoVenta??actual.puntoVenta??'').replace(/\D/g,'').slice(-4).padStart(4,'0');
      const proximo=Math.max(1,Math.floor(Number(cfg?.proximo??actual.proximo)||1));
      db.remito={puntoVenta:limpio||'0001',proximo,empresa};
      save(db);
      return db.remito;
    },
    remitoDeVenta(ventaId){
      if(!ventaId) return null;
      const r=(load().remitos||[]).find(x=>x.ventaId===ventaId&&!x.anulado);
      return r?{id:r.id,numero:r.numero}:null;
    },
    // Emite el remito y devuelve su número. El correlativo vive en el negocio,
    // así que dos equipos nunca obtienen el mismo número.
    emitirRemito(doc){
      const db=load();
      if(doc?.ventaId){
        const emitido=db.remitos.find(r=>r.ventaId===doc.ventaId&&!r.anulado);
        if(emitido)return {id:emitido.id,numero:emitido.numero};
      }
      const cfg=db.remito||{puntoVenta:'0001',proximo:1,empresa:{}};
      const secuencia=Math.max(1,Math.floor(Number(cfg.proximo)||1));
      const puntoVenta=cfg.puntoVenta||'0001';
      const numero=`${puntoVenta}-${String(secuencia).padStart(8,'0')}`;
      const id=newId('r');
      const items=(doc?.items||[]).map(i=>({nombre:String(i.nombre||'').slice(0,200),cant:Number(i.cant)||0,precio:Number(i.precio)||0,pres:String(i.pres||'')}));
      db.remitos=[{id,numero,puntoVenta,secuencia,fecha:doc?.fecha||new Date().toISOString(),
        cliente:{nombre:String(doc?.cliente?.nombre||'Mostrador').slice(0,120),extra:String(doc?.cliente?.extra||'').slice(0,200),tel:String(doc?.cliente?.tel||'').slice(0,40),documento:String(doc?.cliente?.documento||'').slice(0,40)},
        items,subtotal:Number(doc?.subtotal)||0,descuento:Number(doc?.descuento)||0,
        descuentoPorcentaje:Number(doc?.descuentoPorcentaje)||0,total:Number(doc?.total)||0,
        ventaId:doc?.ventaId||null,creado:new Date().toISOString()},...(db.remitos||[])];
      db.remito={...cfg,proximo:secuencia+1};
      save(db);
      return {id,numero};
    },
    // Ocultar / mostrar un producto (no se borra, deja de ofrecerse en caja).
    toggleActivo(id, valor){
      const db=load(); const p=db.productos.find(x=>x.id===id);
      if(p){ p.activo = (valor==null) ? !p.activo : !!valor; save(db); }
      return p;
    },
    turnoAbierto(){ return load().turnos.find(t=>t.estado==='abierto')||null; },
    ultimoCerrado(){ return load().turnos.find(t=>t.estado==='cerrado'&&!t.archivadoEn)||null; },
    iniciarPeriodoCaja(esperado){
      const db=load();
      const turnos=db.turnos.filter(t=>!t.archivadoEn);
      const movimientos=db.movimientos.filter(m=>!m.archivadoEn);
      if(turnos.length!==esperado?.turnos||movimientos.length!==esperado?.movimientos){
        throw new Error('Cambiaron los datos de caja. Actualizá y revisá antes de archivar.');
      }
      if(!turnos.length&&!movimientos.length)throw new Error('La caja ya está lista para un nuevo período.');
      const archivadoEn=new Date().toISOString();
      for(const t of turnos){
        t.archivadoEn=archivadoEn;
        if(t.estado==='abierto')t.estado='archivado';
      }
      for(const m of movimientos)m.archivadoEn=archivadoEn;
      save(db);
      return esperado;
    },
    abrirTurno(saldo){
      const db=load();
      if(db.turnos.some(t=>t.estado==='abierto')) throw new Error('Ya hay una caja abierta');
      if(!(saldo>=0)) throw new Error('Saldo inicial inválido');
      db.turnos.unshift({id:newId('t'), apertura:new Date().toISOString(), saldo_inicial:saldo, estado:'abierto'});
      save(db);
    },
    // Esperado por medio para un turno (ventas generan movimientos con turnoId).
    resumenTurno(t){
      const db=load();
      const movs=db.movimientos.filter(m=>m.turnoId===t.id && !m.anulado);
      const porMedio={};
      movs.forEach(m=>{ porMedio[m.medio]=porMedio[m.medio]||{ing:0,egr:0}; porMedio[m.medio][m.tipo==='ingreso'?'ing':'egr']+=m.monto; });
      const ef=porMedio.efectivo||{ing:0,egr:0};
      return {movs, porMedio, esperadoEfectivo:t.saldo_inicial+ef.ing-ef.egr};
    },
    cerrarTurno(conteo, notas){
      const db=load();
      const t=db.turnos.find(x=>x.estado==='abierto'); if(!t) throw new Error('No hay caja abierta');
      const r=this.resumenTurno(t);
      const dif={};
      ['efectivo','mercadopago','banco'].forEach(m=>{
        const pm=r.porMedio[m]||{ing:0,egr:0};
        const esp = m==='efectivo' ? t.saldo_inicial+pm.ing-pm.egr : pm.ing-pm.egr;
        dif[m]={esperado:esp, contado:conteo[m]||0, diferencia:(conteo[m]||0)-esp};
      });
      t.cierre=new Date().toISOString(); t.conteo=conteo; t.diferencia=dif; t.notas=notas||''; t.estado='cerrado';
      save(db); return t;
    },
    totalesCobro(items,pago,options={}){
      const subtotal=redondear2(items.reduce((a,i)=>a+Number(i.precio)*Number(i.cant),0));
      const descuentoPorcentaje=options.bonificacion===true&&['efectivo','banco'].includes(pago)?ajustes().bonificacion:0;
      const descuento=Math.round(subtotal*descuentoPorcentaje)/100;
      return {subtotal,descuento,descuentoPorcentaje,total:redondear2(subtotal-descuento)};
    },
    cobrar(items, pago, clienteId,options={}){
      const db=load();
      const turno=db.turnos.find(t=>t.estado==='abierto');
      if(!turno) throw new Error('Abrí la caja primero (panel Turno)');
      const consumosStock=consumos(db,items);comprobarStock(db,consumosStock);
      for(const it of consumosStock)db.productos.find(x=>x.id===it.id).stock-=it.cant;
      const importes=this.totalesCobro(items,pago,options),total=importes.total;
      const vid=newId('v');
      const cid=clienteId||'c1';
      const client=db.clientes.find(c=>c.id===cid);
      if(client?.archivadoEn)throw new Error('Elegí un cliente activo.');
      const snapshot={id:cid,nombre:client?.nombre||'Mostrador',extra:client?.extra||'',documento:client?.documento||'',condicionIva:client?.condicionIva||''};
      const v={consumosStock,clienteSnapshot:snapshot,listaPrecioId:client?.listaPrecioId||listaDefault,id:vid, fecha:new Date().toISOString(), items:this.prepararItemsVenta(items), pago, ...importes, clienteId:cid, turnoId:turno.id};
      db.ventas.unshift(v);
      if(pago==='cuenta'){
        // Cuenta corriente: no entra plata, queda como deuda del cliente.
        const c=db.clientes.find(x=>x.id===cid); if(c) c.deuda=(c.deuda||0)+total;
      } else {
        db.movimientos.unshift({id:newId('m'), fecha:v.fecha, tipo:'ingreso', medio:pago, concepto:'Venta', monto:total, conciliado:false, turnoId:turno.id, ventaId:vid});
      }
      save(db); return options.devolverVenta===true?{id:vid,total}:total;
    },
    // Solo se llama después de verificar el pago con el backend.
    registrarPagoMP(order){
      const db=load();
      if(!order || order.status!=='approved' || !order.payment_id) throw new Error('El pago todavía no está aprobado.');
      const existente=db.ventas.find(v=>v.mpOrderId===order.id);
      if(existente) return existente;
      const turno=db.turnos.find(t=>t.estado==='abierto');
      if(!turno) throw new Error('Abrí la caja para registrar la venta pagada.');
      if(!Array.isArray(order.items)||!order.items.length) throw new Error('El cobro no tiene productos.');
      const consumosStock=consumos(db,order.items,true);comprobarStock(db,consumosStock);
      for(const it of consumosStock)db.productos.find(x=>x.id===it.id).stock-=it.cant;
      const mpClient=db.clientes.find(c=>c.id===(order.cliente_id||'c1'));
      const venta={clienteSnapshot:{id:mpClient?.id||'c1',nombre:mpClient?.nombre||'Mostrador',extra:mpClient?.extra||'',documento:mpClient?.documento||'',condicionIva:mpClient?.condicionIva||''},listaPrecioId:mpClient?.listaPrecioId||listaDefault,id:'mp-'+order.id,mpOrderId:order.id,paymentId:order.payment_id,fecha:new Date().toISOString(),items:order.items,pago:'mercadopago',total:order.total,clienteId:order.cliente_id||'c1',turnoId:turno.id};
      venta.consumosStock=consumosStock;db.ventas.unshift(venta);
      db.movimientos.unshift({id:'mp-'+order.id,fecha:venta.fecha,tipo:'ingreso',medio:'mercadopago',concepto:'Venta MP '+order.payment_id,monto:order.total,conciliado:true,turnoId:turno.id,ventaId:venta.id});
      save(db); return venta;
    },
    anularVenta(id){
      const db=load();
      const v=db.ventas.find(x=>x.id===id);
      if(!v) throw new Error('Venta no encontrada');
      if(v.anulada) throw new Error('Ya estaba anulada');
      if(v.historica){v.anulada=true;v.fechaAnulacion=new Date().toISOString();save(db);return;}
      for(const it of v.consumosStock||v.items){ const pr=db.productos.find(x=>x.id===it.id); if(pr) pr.stock+=it.cant; }
      v.anulada=true; v.fechaAnulacion=new Date().toISOString();
      if(v.pago==='cuenta'){
        const c=db.clientes.find(x=>x.id===v.clienteId); if(c) c.deuda=Math.max(0,(c.deuda||0)-v.total);
      } else {
        const m=db.movimientos.find(x=>x.ventaId===id); if(m) m.anulado=true;
      }
      save(db);
    },
    // Cobrar deuda de cuenta corriente: recién ahí entra el ingreso a caja.
    cobrarDeuda(clienteId, monto, medio){
      const db=load();
      const turno=db.turnos.find(t=>t.estado==='abierto');
      if(!turno) throw new Error('Abrí la caja primero (panel Turno)');
      const c=db.clientes.find(x=>x.id===clienteId); if(!c||c.archivadoEn) throw new Error('Cliente no encontrado');
      monto=Number(monto); if(!(monto>0)) throw new Error('Monto inválido');
      if(monto>(c.deuda||0)) throw new Error('El monto supera la deuda ($'+c.deuda+')');
      c.deuda-=monto;
      db.movimientos.unshift({id:newId('m'), fecha:new Date().toISOString(), tipo:'ingreso', medio, concepto:'Cobro cuenta · '+c.nombre, monto, conciliado:false, turnoId:turno.id});
      save(db);
    },
    addMovimiento(m){ const db=load();
      const turno=db.turnos.find(t=>t.estado==='abierto');
      if(!turno) throw new Error('Abrí la caja primero (panel Turno)');
      m.turnoId=turno.id; m.id=m.id||newId('m'); m.fecha=m.fecha||new Date().toISOString(); m.conciliado=!!m.conciliado; db.movimientos.unshift(m); save(db); },
    conciliar(id, v){ const db=load(); const m=db.movimientos.find(x=>x.id===id); if(m){m.conciliado=!!v; save(db);} },
    archivarClientesEHistorial(esperado){
      const db=load();
      const clientes=db.clientes.filter(c=>c.id!=='c1'&&!c.archivadoEn);
      const ventas=db.ventas.filter(v=>!v.archivadoEn);
      if(clientes.length!==esperado?.clientes||ventas.length!==esperado?.ventas){
        throw new Error('Cambiaron los datos. Actualizá y revisá antes de archivar.');
      }
      if(!clientes.length&&!ventas.length)throw new Error('No hay clientes ni ventas para archivar.');
      const archivadoEn=new Date().toISOString();
      for(const registro of [...clientes,...ventas])registro.archivadoEn=archivadoEn;
      save(db);
      return esperado;
    },
    upsertEntidad(col,e,base){
      const db=load(),i=db[col].findIndex(x=>x.id===e.id);
      if(base===null&&i>=0)throw new Error('El registro ya existe. Actualizá los datos.');
      if(base&&i<0)throw new Error('El registro fue eliminado en otro equipo.');
      if(base){
        const current=db[col][i],next={...current};
        for(const field of ['nombre','tel','ref','extra','nac','listaPrecioId']){
          if(e[field]===base[field])continue;
          if(current[field]!==base[field]&&current[field]!==e[field])throw new Error('Cambió '+field+' en otro equipo. Reabrí la ficha para revisar.');
          next[field]=e[field];
        }
        db[col][i]=next;
      }else if(i>=0)db[col][i]=e;else db[col].push(e);
      save(db);
    },
    delEntidad(col, id){ const db=load(); db[col]=db[col].filter(x=>x.id!==id); save(db); },
    upsertPedido(p){ const db=load(); const i=db.pedidos.findIndex(x=>x.id===p.id);
      if(i>=0)db.pedidos[i]=p; else db.pedidos.unshift(p); save(db); },
    // Recibir pedido: entra el stock y, si se pagó, sale el egreso.
    recibirPedido(id, montoPagado, medio){
      const db=load();
      const turno=db.turnos.find(t=>t.estado==='abierto');
      const p=db.pedidos.find(x=>x.id===id); if(!p) throw new Error('Pedido no encontrado');
      if(p.estado!=='pendiente') throw new Error('El pedido ya estaba recibido');
      (p.items||[]).forEach(it=>{ const pr=db.productos.find(x=>x.id===it.id); if(pr) pr.stock+=Number(it.cant)||0; });
      p.estado='recibido'; p.fechaRecibido=new Date().toISOString();
      montoPagado=Number(montoPagado)||0;
      if(montoPagado>0){
        if(!turno) throw new Error('Para registrar el pago abrí la caja primero');
        const prov=(db.proveedores.find(x=>x.id===p.provId)||{}).nombre||'Proveedor';
        db.movimientos.unshift({id:newId('m'), fecha:new Date().toISOString(), tipo:'egreso', medio:medio||'efectivo', concepto:'Compra '+prov, monto:montoPagado, conciliado:false, turnoId:turno.id});
        p.montoPagado=montoPagado; p.medioPago=medio||'efectivo';
      }
      save(db);
    },
    delPedido(id){ const db=load(); db.pedidos=db.pedidos.filter(x=>x.id!==id); save(db); },

    // --- catalogo compartido ---
    urlCatalogo, setUrlCatalogo, estadoCatalogo, aplicarRemoto, ajustes, guardarAjustes,
    cargarRemoto, catalogoParaPublicar, driftStock, driftPrecio,
    preciosPendientes, aplicarPreciosOnline,
  };
}
// Browser and Worker use the same business rules. Only the storage adapter differs.
globalThis.MiLimpiezaStoreFactory=crearStore;
const LocalStore=crearStore(globalThis.localStorage,typeof CATALOGO!=='undefined'?CATALOGO:undefined);
const onlineMutations=new Set(['guardarProductoEdicion','eliminar','toggleActivo','actualizarPrecios','aplicarMargen','renombrarRubro','editarPrecio','asignarProveedor','abrirTurno','cerrarTurno','iniciarPeriodoCaja','archivarClientesEHistorial','cobrar','anularVenta','cobrarDeuda','addMovimiento','conciliar','upsertEntidad','delEntidad','upsertPedido','recibirPedido','delPedido','editarPrecioLista','guardarListaPrecios','eliminarListaPrecios','restablecerPrecioLista','aplicarComparacionCostos','registrarCompraHistorica','aplicarMargenLista','importarCatalogo','configurarEnvases','guardarPromocion','eliminarPromocion','configurarRespaldoDrive','emitirRemito','configurarRemito','guardarAjustes']);
const Store=new Proxy(LocalStore,{get(target,key){
  const online=globalThis.OnlineBusiness;
  if(online?.activo){
    if(key==='get')return ()=>online.get();
    if(['previsualizarPrecioProducto','precioEnvase','disponibilidadVenta','comprobarStockVenta','prepararItemsVenta','totalesCobro','turnoAbierto','ultimoCerrado','resumenTurno','urlCatalogo','estadoCatalogo','catalogoParaPublicar','driftStock','driftPrecio','preciosPendientes','listarListasPrecios','precioEnLista','precioParaCliente','catalogoVenta','remitoConfig','remitoDeVenta','previsualizarCambioCosto','clasificarImportacion','ajustes'].includes(key))return (...args)=>online.read(key,args);
    if(key==='actualizarFotos')return patches=>online.applyPhotos(patches);
    if(key==='export')return ()=>JSON.stringify(online.get(),null,2);
    if(onlineMutations.has(key))return (...args)=>online.mutate(key,args);
    if(['reset','import','aplicarRemoto','setUrlCatalogo','registrarPagoMP','aplicarPreciosOnline','upsertProducto'].includes(key))return ()=>{throw new Error('Esta acción local está desactivada. Los datos del negocio se guardan online.');};
    if(key==='cargarRemoto')return async()=>{await online.refresh();return {ok:true,msg:'Datos online actualizados.'};};
  }
  return Reflect.get(target,key);
}});
