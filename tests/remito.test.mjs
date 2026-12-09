import {test} from 'node:test';import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {handleBusiness, transactBusiness} from '../worker/business.mjs';
import {sessionCookie} from '../worker/security.mjs';
let remito={};try{remito=await import('../js/remito.mjs');}catch(e){if(e.code!=='ERR_MODULE_NOT_FOUND')throw e;}
const db={clientes:[{id:'c1',nombre:'Mostrador',extra:''},{id:'c2',nombre:'Ana <script>',extra:'Calle 123'}],productos:[{id:'p1',nombre:'Precio actual',precio:999}],ventas:[{id:'v1',fecha:'2026-10-26T15:00:00Z',clienteId:'c2',items:[{id:'p1',nombre:'Lavandina',cant:2,precio:100}],total:200}]};
const empresa={empresa:{razonSocial:'Mi Limpieza',cuit:'30-70701221-4',domicilio:'Belgrano 100',localidad:'Villa María, Córdoba',telefono:'3534098633',inicioActividades:'01/03/2019'}};

test('después de cobrar imprime última venta con sus valores originales',()=>{assert.equal(typeof remito.prepararRemito,'function');const r=remito.prepararRemito(db,[],'c1');assert.equal(r.cliente.nombre,'Ana <script>');assert.equal(r.items[0].precio,100);assert.equal(r.total,200);assert.equal(r.fecha,db.ventas[0].fecha);assert.equal(db.ventas.length,1);assert.equal(r.ventaId,'v1');});
test('el carrito actual tiene prioridad y su impresión no registra una venta',()=>{assert.equal(typeof remito.prepararRemito,'function');const items=[{nombre:'Detergente',precio:125.5,cant:3}];const r=remito.prepararRemito(db,items,'c1');assert.equal(r.total,376.5);assert.equal(r.cliente.nombre,'Mostrador');assert.equal(db.ventas.length,1);assert.equal(r.ventaId,null);r.items[0].cant=99;assert.equal(items[0].cant,3);});
const docBase={fecha:'2026-11-20T12:30:00.000Z',cliente:{nombre:'Mostrador',extra:''},items:[{nombre:'Lavandina',cant:2,precio:100}],subtotal:200,descuento:0,descuentoPorcentaje:0,total:200};
test('sin cliente identificado el remito dice CONSUMIDOR FINAL',()=>{const html=remito.htmlRemito(docBase,16,empresa,'0001-00000011');assert.match(html,/CONSUMIDOR FINAL/);assert.doesNotMatch(html,/Mostrador/);});
test('un cliente identificado muestra su condición frente al IVA',()=>{const inscripto={...docBase,cliente:{nombre:'Supermercado La Esquina',extra:'Colón 1234',documento:'30-71234567-8',condicionIva:'Responsable Inscripto'}};const html=remito.htmlRemito(inscripto,16,empresa,'0001-00000012');assert.match(html,/Supermercado La Esquina/);assert.match(html,/Responsable Inscripto/);assert.doesNotMatch(html,/CONSUMIDOR FINAL/);});
test('plantilla contiene datos, totales y texto escapado sin omitir líneas largas',()=>{assert.equal(typeof remito.htmlRemito,'function');const r=remito.prepararRemito(db,[]);const html=remito.htmlRemito(r,16,empresa,'0001-00000007');assert.match(html,/REMITO/);assert.match(html,/Nº 0001-00000007/);assert.match(html,/data\/membrete\.jpg/,'usa el membrete del negocio');assert.doesNotMatch(html,/CUIT: 30-70701221-4/,'los datos ya están en el membrete');assert.match(html,/Ana &lt;script&gt;/);assert.match(html,/Calle 123/);assert.match(html,/Cant\./);assert.match(html,/P\. unitario/);assert.match(html,/200,00/);assert.doesNotMatch(html,/<script>/);r.items=Array.from({length:40},(_,i)=>({nombre:'Producto-'+i,precio:1,cant:1}));assert.match(remito.htmlRemito(r),/Producto-39/);});
test('sin carrito ni venta no imprime un remito vacío',()=>{assert.equal(typeof remito.prepararRemito,'function');assert.throws(()=>remito.prepararRemito({...db,ventas:[]},[]),/venta|ticket/i);});
test('terminar o cancelar impresión limpia el modo remito y permite reimprimir',async()=>{
 const originalDocument=globalThis.document,originalWindow=globalThis.window;let prints=0,cleaned=0;const classes=new Set(),events=new Map();
 const box={innerHTML:'',querySelector:()=>({decode:async()=>{}}),replaceChildren(){cleaned++;}};
 globalThis.document={getElementById:()=>box,body:{classList:{add:c=>classes.add(c),remove:(...cs)=>cs.forEach(c=>classes.delete(c))}},fonts:{ready:Promise.resolve()}};
 globalThis.window={addEventListener:(name,cb)=>events.set(name,cb),removeEventListener:name=>events.delete(name),print(){prints++;assert.equal(classes.has('print-remito'),true);assert.match(box.innerHTML,/REMITO/);events.get('afterprint')();}};
 const oldStore=globalThis.Store;
 globalThis.Store={remitoConfig:()=>empresa,remitoDeVenta:()=>null,emitirRemito:async()=>({id:'r1',numero:'0001-00000001'})};
 try{await globalThis.Remito.imprimir(db,[]);await globalThis.Remito.imprimir(db,[]);assert.equal(prints,2);assert.equal(cleaned,2);assert.equal(classes.has('print-remito'),false);assert.equal(events.size,0);}finally{globalThis.document=originalDocument;globalThis.window=originalWindow;globalThis.Store=oldStore;}
});
test('pagina explícitamente con totales dentro de cada hoja',()=>{
 const r={fecha:db.ventas[0].fecha,cliente:db.clientes[1],items:Array.from({length:40},(_,i)=>({nombre:'Producto-'+i,precio:2,cant:1})),total:79.5};
 const html=remito.htmlRemito(r,16,empresa,'0001-00000003');
 assert.equal((html.match(/class="remito-hoja"/g)||[]).length,3);
 assert.match(html,/1 de 3/);assert.match(html,/3 de 3/);assert.match(html,/Subtotal de esta hoja/);assert.match(html,/TOTAL<\/span>/);assert.match(html,/79,50/);
 assert.equal((html.match(/Producto-\d+/g)||[]).length,40);
});
test('descripciones extraordinarias continúan sin perder texto ni duplicar importe',()=>{
 const nombre='x'.repeat(3000)+'FINAL';const r={fecha:db.ventas[0].fecha,cliente:db.clientes[0],items:[{nombre,precio:10,cant:2}],total:20};
 const html=remito.htmlRemito(r,16,empresa,'0001-00000004');assert.match(html,/FINAL/);assert.ok((html.match(/class="remito-hoja"/g)||[]).length>1);assert.equal((html.match(/data-item="0"/g)||[]).length,1);assert.match(html,/remito-continuacion/);
});
test('venta preserva nombre y dirección históricos aunque el cliente cambie',()=>{
 const venta={...db.ventas[0],clienteSnapshot:{id:'c2',nombre:'Ana original',extra:'Dirección original'}};
 const r=remito.prepararRemito({...db,ventas:[venta]},[]);assert.equal(r.cliente.nombre,'Ana original');assert.equal(r.cliente.extra,'Dirección original');r.cliente.nombre='Otro';assert.equal(venta.clienteSnapshot.nombre,'Ana original');
});
test('impresión mide hojas y reduce filas hasta que pie y detalle entren',async()=>{
 const oldD=globalThis.document,oldW=globalThis.window,oldStore=globalThis.Store;const events=new Map();let prints=0,mediciones=0;
 const box={innerHTML:'',style:{cssText:'color: red'},getBoundingClientRect:()=>({height:510}),replaceChildren(){},querySelectorAll(selector){if(selector==='img')return [];if(selector==='.remito-hoja'){mediciones++;const pages=this.innerHTML.split('class="remito-hoja"').slice(1);return pages.map(page=>{const rows=(page.match(/data-item=/g)||[]).length;return {getBoundingClientRect:()=>({bottom:510,height:510}),querySelectorAll:()=>[{getBoundingClientRect:()=>({bottom:rows>16?530:500})}]};});}return [];}};
 globalThis.document={getElementById:()=>box,body:{classList:{add(){},remove(){}}},fonts:{ready:Promise.resolve()}};
 globalThis.window={addEventListener:(n,cb)=>events.set(n,cb),removeEventListener:n=>events.delete(n),print(){prints++;assert.equal(box.style.cssText,'color: red');assert.equal((box.innerHTML.match(/class="remito-hoja"/g)||[]).length,3);events.get('afterprint')();}};
 globalThis.Store={remitoConfig:()=>empresa,remitoDeVenta:()=>null,emitirRemito:async()=>({id:'r1',numero:'0001-00000001'})};
 try{await globalThis.Remito.imprimir(db,Array.from({length:40},(_,i)=>({nombre:'P'+i,precio:1,cant:1})),'c1');assert.equal(prints,1);assert.ok(mediciones>1);}finally{globalThis.document=oldD;globalThis.window=oldW;globalThis.Store=oldStore;}
});
test('última venta impresa no es una compra histórica ni una venta anulada',()=>{const newer={...db.ventas[0],id:'historica',historica:true,items:[{nombre:'Antigua',cant:1,precio:1}],total:1};const d={...db,ventas:[newer,{...newer,historica:false,anulada:true},...db.ventas]};assert.equal(remito.prepararRemito(d,[]).items[0].nombre,'Lavandina');});

// --- numeración y datos del negocio ---

const KEY='almacen_mi_limpieza_v11';
function storage(dbini){let raw=JSON.stringify(dbini);return {getItem:k=>(k===KEY?raw:null),setItem:(k,v)=>{if(k===KEY)raw=v;},leer:()=>JSON.parse(raw)};}
async function storeLocal(){
 const st=storage({productos:[],proveedores:[],ventas:[],movimientos:[],pedidos:[],turnos:[],promociones:[],clientes:[{id:'c1',nombre:'Mostrador',deuda:0}],listasPrecios:[],remitos:[]});
 globalThis.localStorage=st;await import('../js/store.js');
 return {store:globalThis.MiLimpiezaStoreFactory(st,{productos:[],proveedores:[]}),st};
}

test('el remito toma la numeración correlativa',async()=>{
 const {store,st}=await storeLocal();
 const uno=store.emitirRemito({cliente:{nombre:'Ana'},items:[{nombre:'Lavandina',cant:1,precio:100}],subtotal:100,total:100});
 const dos=store.emitirRemito({cliente:{nombre:'Beto'},items:[{nombre:'Escoba',cant:2,precio:50}],subtotal:100,total:100});
 assert.equal(uno.numero,'0001-00000001');assert.equal(dos.numero,'0001-00000002');
 const estado=st.leer();assert.equal(estado.remitos.length,2);assert.equal(estado.remito.proximo,3);
});

test('una venta ya remitida se reimprime con su número',async()=>{
 const {store}=await storeLocal();
 const emitido=store.emitirRemito({ventaId:'v1',cliente:{nombre:'Ana'},items:[],subtotal:0,total:0});
 assert.deepEqual(store.remitoDeVenta('v1'),{id:emitido.id,numero:emitido.numero});
 assert.deepEqual(store.emitirRemito({ventaId:'v1'}),emitido);
 assert.equal(store.get().remito.proximo,2);
 assert.equal(store.remitoDeVenta('v2'),null);
});

test('configurarRemito normaliza punto de venta y próximo número',async()=>{
 const {store}=await storeLocal();
 store.configurarRemito({puntoVenta:'12',proximo:'7',empresa:{razonSocial:'  Mi Limpieza  ',cuit:'30-1'}});
 const cfg=store.remitoConfig();
 assert.equal(cfg.puntoVenta,'0012');assert.equal(cfg.proximo,7);assert.equal(cfg.empresa.razonSocial,'Mi Limpieza');
 assert.equal(store.emitirRemito({cliente:{nombre:'X'},items:[],subtotal:0,total:0}).numero,'0012-00000007');
});

// --- servidor ---

const password='business-password-long';
function dbSql(){
 const d=new DatabaseSync(':memory:');
 return {prepare(sql){return {args:[],bind(...a){this.args=a;return this;},async first(){return d.prepare(sql).get(...this.args)||null;},async all(){return {results:d.prepare(sql).all(...this.args)};},async run(){return {meta:{changes:Number(d.prepare(sql).run(...this.args).changes)}};}};},
  async batch(list){d.exec('BEGIN');try{const r=[];for(const s of list)r.push(await s.run());d.exec('COMMIT');return r;}catch(e){d.exec('ROLLBACK');throw e;}}};
}
async function estadoNegocio(env){return (await handleBusiness(new Request('https://app.test/api/business',{headers:{Cookie:'milimpieza_session='+await sessionCookie(password)}}),env)).json();}
const op=(revision,name,args)=>({id:crypto.randomUUID(),revision,op:name,args});

test('el worker comparte la numeración y rechaza remitos inválidos',async()=>{
 const env={DB:dbSql(),ADMIN_PASSWORD:password};
 const inicio=await estadoNegocio(env);
 assert.deepEqual(inicio.state.remitos,[]);
 const cfg=await transactBusiness(env,op(inicio.revision,'configurarRemito',[{puntoVenta:'0003',proximo:5,empresa:{razonSocial:'Mi Limpieza',cuit:'30-1'}}]));
 assert.equal((await estadoNegocio(env)).state.remito.puntoVenta,'0003');
 const uno=await transactBusiness(env,op(cfg.revision,'emitirRemito',[{cliente:{nombre:'Ana'},items:[{nombre:'Lavandina',cant:1,precio:100}],subtotal:100,total:100}]));
 assert.equal(uno.result.numero,'0003-00000005');
 const dos=await transactBusiness(env,op(uno.revision,'emitirRemito',[{cliente:{nombre:'Beto'},items:[],subtotal:0,total:0}]));
 assert.equal(dos.result.numero,'0003-00000006');
 assert.equal((await estadoNegocio(env)).state.remitos.length,2);
 await assert.rejects(transactBusiness(env,op(dos.revision,'emitirRemito',[null])),{status:400});
 await assert.rejects(transactBusiness(env,op(dos.revision,'emitirRemito',[{cliente:{nombre:'X'},items:'no',subtotal:0,total:0}])),{status:400});
 await assert.rejects(transactBusiness(env,op(dos.revision,'configurarRemito',[{puntoVenta:'12x'}])),{status:400});
});

test('reimprimir por ID respeta la venta elegida aunque haya una más reciente y un carrito abierto',()=>{
 const nueva={...db.ventas[0],id:'v2',items:[{nombre:'Compra nueva',cant:1,precio:300}],total:300};
 const anterior={...db.ventas[0],subtotal:200,total:180,descuento:20,descuentoPorcentaje:10};
 const datos={...db,ventas:[nueva,anterior]};
 const r=remito.prepararRemito(datos,[{nombre:'Carrito nuevo',cant:1,precio:7}],'c1','efectivo',{ventaId:'v1'});
 assert.equal(r.items[0].nombre,'Lavandina');
 assert.equal(r.total,180);
 assert.equal(r.descuento,20);
 assert.throws(()=>remito.prepararRemito(datos,[],null,null,{ventaId:'no-existe'}),/venta/i);
 assert.throws(()=>remito.prepararRemito({...datos,ventas:[{...anterior,anulada:true}]},[],null,null,{ventaId:'v1'}),/venta/i);
});
