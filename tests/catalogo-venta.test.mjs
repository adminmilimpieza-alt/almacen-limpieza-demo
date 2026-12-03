import {test} from 'node:test';
import assert from 'node:assert/strict';

// catalogoVenta() devuelve precio y disponibilidad de todo el catálogo en una
// sola pasada. Reemplaza a precioParaCliente()/disponibilidadVenta() llamadas
// dos veces por tarjeta (cada una recargaba el negocio entero). Estos tests
// fijan que el resultado sea idéntico al de las consultas individuales.

const KEY = 'almacen_mi_limpieza_v11';

function storage(db){
  let raw = JSON.stringify(db);
  return {getItem: k => (k === KEY ? raw : null), setItem: (k, v) => { if (k === KEY) raw = v; }, leer: () => JSON.parse(raw)};
}

// 1 L normal, 5 L con bidón, un adicional y una lista propia para "revendedores".
function negocio(){
  return {
    productos:[
      {id:'agua1', codigo:'1', nombre:'Lavandina 1 L', categoria:'Líquidos 1L', presentacion:'1 Lt', costo:100, precio:200, margen:100, stock:9, activo:true, adicionales:[{id:'pulv', cant:1}]},
      {id:'agua5', codigo:'5', nombre:'Lavandina 5 L', categoria:'Líquidos 5L', presentacion:'5 Lt', costo:500, precio:1000, margen:100, stock:4, activo:true, envaseId:'bidon', incluirEnvaseDefecto:true},
      {id:'bidon', codigo:'B', nombre:'Bidón 5 L', categoria:'Accesorios', presentacion:'5 Lt', costo:300, precio:600, margen:100, stock:2, activo:true},
      {id:'pulv', codigo:'P', nombre:'Pulverizador', categoria:'Adicionales', presentacion:'', costo:50, precio:100, margen:100, stock:20, activo:true},
      {id:'escoba', codigo:'E', nombre:'Escoba', categoria:'Accesorios', presentacion:'', costo:80, precio:160, margen:100, stock:0, activo:true},
      {id:'viejo', codigo:'V', nombre:'Oculto', categoria:'Accesorios', presentacion:'', costo:10, precio:20, margen:100, stock:5, activo:false}
    ],
    proveedores:[], ventas:[], movimientos:[], pedidos:[], turnos:[], promociones:[],
    clientes:[{id:'c1', nombre:'Mostrador', deuda:0}, {id:'c2', nombre:'Mayorista', deuda:0, listaPrecioId:'revendedores'}],
    listasPrecios:[{id:'revendedores', nombre:'Revendedores', precios:{agua1:150}}]
  };
}

async function store(db){
  const st = storage(db);
  globalThis.localStorage = st;
  await import('../js/store.js');
  return {store: globalThis.MiLimpiezaStoreFactory(st, {productos:[], proveedores:[]}), st};
}

test('catalogoVenta coincide con las consultas individuales', async () => {
  const {store: s} = await store(negocio());
  const mapa = s.catalogoVenta('c1');
  assert.equal(Object.keys(mapa).length, 6);
  for(const p of s.get().productos){
    assert.equal(mapa[p.id].precio, s.precioParaCliente(p.id, 'c1'), 'precio de '+p.nombre);
    assert.equal(mapa[p.id].disponible, s.disponibilidadVenta(p.id), 'disponible de '+p.nombre);
  }
});

test('la disponibilidad descuenta el envase y el producto oculto no está disponible', async () => {
  const {store: s} = await store(negocio());
  const mapa = s.catalogoVenta('c1');
  assert.equal(mapa.agua5.disponible, 2, 'el bidón limita la venta del líquido de 5 L');
  assert.equal(mapa.escoba.disponible, 0, 'sin stock');
  assert.equal(mapa.viejo.disponible, 0, 'oculto no se ofrece');
});

test('cada cliente ve el precio de su lista', async () => {
  const {store: s} = await store(negocio());
  const mostrador = s.catalogoVenta('c1'), mayorista = s.catalogoVenta('c2');
  assert.equal(mostrador.agua1.precio, 300);   // 200 + pulverizador 100
  assert.equal(mayorista.agua1.precio, 250);   // lista propia 150 + pulverizador 100
  assert.equal(mayorista.agua5.precio, mostrador.agua5.precio, 'sin precio propio usa mostrador');
});

test('un cliente desconocido cae en mostrador', async () => {
  const {store: s} = await store(negocio());
  assert.deepEqual(s.catalogoVenta('inexistente'), s.catalogoVenta('c1'));
});
