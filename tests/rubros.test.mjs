import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {handleBusiness, transactBusiness} from '../worker/business.mjs';
import {sessionCookie} from '../worker/security.mjs';

// El rubro no es una entidad: es el texto `categoria` de cada producto.
// Renombrar / fusionar / eliminar = mover los productos a otro rubro.

const KEY = 'almacen_mi_limpieza_v11';

function storage(db){
  let raw = db ? JSON.stringify(db) : null;
  return {
    getItem: k => (k === KEY ? raw : null),
    setItem: (k, v) => { if (k === KEY) raw = v; },
    leer: () => JSON.parse(raw)
  };
}
const producto = (id, categoria) => ({id, codigo:id, nombre:'Producto '+id, categoria, precio:100, stock:1, activo:true});
function base(productos){
  return {productos, proveedores:[], ventas:[], movimientos:[], pedidos:[], turnos:[], promociones:[],
    clientes:[{id:'c1', nombre:'Mostrador', deuda:0}], listasPrecios:[]};
}
async function storeLocal(db){
  const st = storage(db);
  globalThis.localStorage = st;
  await import('../js/store.js');
  return {store: globalThis.MiLimpiezaStoreFactory(st, {productos:[], proveedores:[]}), st};
}

test('renombrar un rubro mueve sólo sus productos', async () => {
  const {store, st} = await storeLocal(base([
    producto('a','Líquidos 1L'), producto('b','Líquidos 1L'), producto('c','Accesorios')
  ]));
  assert.equal(store.renombrarRubro('Líquidos 1L','Líquidos por litro'), 2);
  assert.deepEqual(st.leer().productos.map(p=>p.categoria), ['Líquidos por litro','Líquidos por litro','Accesorios']);
});

test('fusionar dos rubros deja uno solo y no toca los demás datos', async () => {
  const primero = Object.assign(producto('a','Liquidos 5 L'), {stock:7, precio:100});
  const {store, st} = await storeLocal(base([primero, producto('b','Líquidos 5L'), producto('c','Pileta')]));
  assert.equal(store.renombrarRubro('Liquidos 5 L','Líquidos 5L'), 1);
  const db = st.leer();
  assert.deepEqual(db.productos.map(p=>p.categoria), ['Líquidos 5L','Líquidos 5L','Pileta']);
  assert.equal(db.productos[0].stock, 7);
  assert.equal(db.productos[0].precio, 100);
});

test('eliminar un rubro pasa sus productos a General', async () => {
  const {store, st} = await storeLocal(base([producto('a','Rubro viejo'), producto('b','Accesorios')]));
  assert.equal(store.renombrarRubro('Rubro viejo',''), 1);
  assert.equal(st.leer().productos[0].categoria, 'General');
});

test('sin cambios no escribe, y sin rubro de origen falla', async () => {
  const {store} = await storeLocal(base([producto('a','Accesorios')]));
  assert.equal(store.renombrarRubro('Accesorios','Accesorios'), 0);
  assert.throws(() => store.renombrarRubro('','Otro'), /Elegí el rubro/);
});

// --- servidor: la mutación viaja al negocio online ---

const password = 'business-password-long';
function db(){
  const d = new DatabaseSync(':memory:');
  return {prepare(sql){
    return {args:[], bind(...args){this.args=args;return this;},
      async first(){return d.prepare(sql).get(...this.args)||null;},
      async all(){return {results:d.prepare(sql).all(...this.args)};},
      async run(){return {meta:{changes:Number(d.prepare(sql).run(...this.args).changes)}};}};
  }, async batch(list){d.exec('BEGIN');try{const r=[];for(const s of list)r.push(await s.run());d.exec('COMMIT');return r;}catch(e){d.exec('ROLLBACK');throw e;}}};
}
async function leerEstado(env){return (await handleBusiness(new Request('https://app.test/api/business',{headers:{Cookie:'milimpieza_session='+await sessionCookie(password)}}),env)).json();}
const op = (revision,name,args) => ({id:crypto.randomUUID(), revision, op:name, args});

test('el worker aplica renombrarRubro y rechaza argumentos inválidos', async () => {
  const env = {DB:db(), ADMIN_PASSWORD:password};
  const inicial = await leerEstado(env);
  const rubro = inicial.state.productos[0].categoria;
  const antes = inicial.state.productos.filter(p=>(p.categoria||'General')===rubro).length;
  assert.ok(antes > 0);

  const guardado = await transactBusiness(env, op(inicial.revision,'renombrarRubro',[rubro,'Rubro Nuevo']));
  const despues = (await leerEstado(env)).state.productos;
  assert.equal(despues.filter(p=>(p.categoria||'General')===rubro).length, 0);
  assert.equal(despues.filter(p=>p.categoria==='Rubro Nuevo').length, antes);

  await assert.rejects(transactBusiness(env, op(guardado.revision,'renombrarRubro',['','X'])), {status:400});
  await assert.rejects(transactBusiness(env, op(guardado.revision,'renombrarRubro',['Rubro Nuevo','Rubro Nuevo'])), {status:400});
  await assert.rejects(transactBusiness(env, op(guardado.revision,'renombrarRubro',['Rubro Nuevo','x'.repeat(81)])), {status:400});
});
