import {test} from 'node:test';import assert from 'node:assert/strict';import '../js/store.js';
function store(){let raw=JSON.stringify({productos:[{id:'l',nombre:'Lavandina 5 Lts',categoria:'Líquidos 5L',presentacion:'5 Lts',costo:100,precio:150,stock:10,activo:true,envaseId:'b'},{id:'b',nombre:'BIDON 5 Lts',presentacion:'5 Lts',categoria:'Accesorios',costo:50,precio:100,stock:5,activo:true}],clientes:[{id:'c1',nombre:'Mostrador',deuda:0}],proveedores:[],turnos:[{id:'t',estado:'abierto',saldo_inicial:0}],ventas:[],movimientos:[],catalogo:{envases:{bidonId:'b'}},listasPrecios:[]});return globalThis.MiLimpiezaStoreFactory({getItem:()=>raw,setItem:(k,v)=>raw=v});}
test('IVA y dos porcentajes vinculados sobre valores netos con redondeo final',()=>{const s=store(),p=s.previsualizarPrecioProducto({costo:100,iva:21,margen:50,envasePrecio:100,modo:'costo'});assert.equal(p.precioBase,181.5);assert.equal(p.precioFinal,281.5);assert.equal(p.margenVenta,33.33);const r=s.previsualizarPrecioProducto({costo:100,iva:21,precioFinal:300,envasePrecio:100,modo:'precioFinal'});assert.equal(r.precioBase,200);assert.equal(r.margen,65.29);assert.throws(()=>s.previsualizarPrecioProducto({costo:100,iva:21,margenVenta:100,modo:'margenVenta'}));});
test('bonificación exige elección expresa y sólo admite efectivo/transferencia',()=>{const s=store(),lines=[{id:'l',precio:250,cant:1}];assert.equal(s.totalesCobro(lines,'efectivo').total,250);assert.equal(s.totalesCobro(lines,'efectivo',{bonificacion:true}).total,225);assert.equal(s.totalesCobro(lines,'banco',{bonificacion:true}).total,225);assert.equal(s.totalesCobro(lines,'mercadopago',{bonificacion:true}).total,250);});
test('mismo producto con y sin bidón comparte stock y precio según la elección',()=>{const s=store();assert.equal(s.precioParaCliente('l','c1',false),150);s.cobrar([{id:'l',nombre:'L',precio:150,cant:2,incluirEnvase:false},{id:'l',nombre:'L',precio:250,cant:1,incluirEnvase:true}],'efectivo','c1',{bonificacion:false});assert.equal(s.get().productos[0].stock,7);assert.equal(s.get().productos[1].stock,4);assert.equal(s.get().ventas[0].total,550);s.anularVenta(s.get().ventas[0].id);assert.equal(s.get().productos[1].stock,5);});
test('promos usan precio propio, validan stock agregado y guardan componentes para anular',()=>{const s=store(),p=s.guardarPromocion({nombre:'Dos lavandinas',precio:400,items:[{id:'l',cant:2,incluirEnvase:true}],activo:true});assert.equal(s.precioParaCliente(p.id),400);assert.equal(s.disponibilidadVenta(p.id),2);assert.throws(()=>s.comprobarStockVenta([{id:p.id,tipo:'promo',cant:3}]),/stock/i);s.cobrar([{id:p.id,tipo:'promo',nombre:p.nombre,precio:400,cant:2}],'banco','c1',{bonificacion:true});assert.equal(s.get().ventas[0].total,720);assert.equal(s.get().productos[0].stock,6);assert.equal(s.get().productos[1].stock,1);s.guardarPromocion({...p,items:[{id:'l',cant:1,incluirEnvase:false}]});s.anularVenta(s.get().ventas[0].id);assert.equal(s.get().productos[1].stock,5);});
test('snapshot MP incluye promoción y componentes canónicos',()=>{const s=store(),p=s.guardarPromocion({nombre:'Promo',precio:200,items:[{id:'l',cant:2,incluirEnvase:false}],activo:true}),lines=s.prepararItemsVenta([{id:p.id,tipo:'promo',nombre:'Promo',precio:200,cant:1}]);s.registrarPagoMP({id:'mpx',payment_id:'1',status:'approved',items:lines,total:200});assert.equal(s.get().productos[0].stock,8);assert.equal(s.get().productos[1].stock,5);});
test('CSV conserva IVA y precio actual si aún no se eligió tasa',()=>{const s=store(),p=s.get().productos[0];s.guardarProductoEdicion({...p,iva:21,precio:181.5,margen:50},p);s.actualizarPrecios([{nombre:p.nombre,costo:200,margen:50}]);assert.equal(s.get().productos[0].precio,363);const legacy=store();legacy.actualizarPrecios([{nombre:p.nombre,costo:200,margen:50}]);assert.equal(legacy.get().productos[0].precio,150);});
test('un líquido de 1 L puede venderse sin su botella y recordar esa elección',()=>{
 let raw=JSON.stringify({productos:[{id:'l',nombre:'Lavandina 1 Lts',categoria:'Líquidos 1L',presentacion:'1 Lts',costo:100,precio:150,stock:10,activo:true,envaseId:'b'},{id:'b',nombre:'BOTELLA 1 Lt',presentacion:'1 Lt',categoria:'Accesorios',costo:50,precio:240,stock:5,activo:true}],clientes:[{id:'c1',nombre:'Mostrador',deuda:0}],proveedores:[],turnos:[{id:'t',estado:'abierto',saldo_inicial:0}],ventas:[],movimientos:[],catalogo:{envases:{botellaId:'b'}},listasPrecios:[]});
 const s=globalThis.MiLimpiezaStoreFactory({getItem:()=>raw,setItem:(k,v)=>raw=v});
 assert.equal(s.precioParaCliente('l','c1'),390,'líquido 150 + botella 240');
 assert.equal(s.precioParaCliente('l','c1',false),150,'la elección de vender sin botella ya no se rechaza');
 const p=s.get().productos[0];s.guardarProductoEdicion({...p,incluirEnvaseDefecto:false},p);
 assert.equal(s.precioParaCliente('l','c1'),150,'con la opción apagada la botella no se cobra por defecto');
 const promo=s.guardarPromocion({nombre:'Dos 1 L sin botella',precio:300,items:[{id:'l',cant:2,incluirEnvase:false}],activo:true});
 assert.equal(s.precioParaCliente(promo.id),300);
});
test('editar precio de lista sin bidón no resta su valor',()=>{const s=store(),p=s.get().productos[0];s.guardarProductoEdicion({...p,incluirEnvaseDefecto:false},p);s.editarPrecioLista('revendedores','l','precio',500);assert.equal(s.precioEnLista('l','revendedores'),500);});

test('la calculadora suma el costo financiero como recargo sobre el subtotal con IVA y despeja ganancia desde el precio de venta',()=>{
  const s=store();
  const input={costo:1000,iva:21,margen:50,costoFinanciero:10};
  const calculado=s.previsualizarPrecioProducto(input);
  assert.equal(calculado.precioFinal.toFixed(2),'1996.50');
  assert.equal(calculado.ivaImporte,315);
  assert.equal(calculado.financieroImporte.toFixed(2),'181.50');
  const manual=s.previsualizarPrecioProducto({...input,modo:'precioFinal',precioFinal:2260.5,envasePrecio:240});
  assert.equal(manual.precioBase.toFixed(2),'1996.50','(1815 + 240) x 1,10 = 2260,50: el CF tambien alcanza al envase');
  assert.equal(manual.margen.toFixed(2),'50.00');
  const dobleCF=s.previsualizarPrecioProducto({costo:1000,iva:21,margen:50,costoFinanciero:10,envasePrecio:240});
  assert.equal(dobleCF.precioFinal.toFixed(2),'2260.50');
  assert.equal(dobleCF.financieroImporte.toFixed(2),'205.50','10% de (1815 + 240)');
  const perdida=s.previsualizarPrecioProducto({...input,iva:0,modo:'precioFinal',precioFinal:500});
  assert.equal(perdida.margen.toFixed(2),'-54.55');
  assert.throws(()=>s.previsualizarPrecioProducto({...input,costoFinanciero:100}),/financiero/i);
});

test('guardar la calculadora conserva el financiero y el precio comercial sin cobrar dos veces el bidón',()=>{
  const s=store();
  const base=s.get().productos[0];
  s.guardarProductoEdicion({...base,costo:1000,precio:2000,iva:21,margen:48.7603305785,costoFinanciero:10},base);
  assert.equal(s.get().productos[0].costoFinanciero,10);
  assert.equal(s.precioParaCliente('l'),2110,'2000 del liquido + 100 de bidon con 10% de costo financiero');
  s.editarPrecio('l','margen',50);
  assert.equal(s.precioParaCliente('l'),2106.5);
  const sinCosto=s.previsualizarPrecioProducto({costo:0,iva:0,costoFinanciero:10,modo:'precioFinal',precioFinal:200});
  assert.equal(sinCosto.margen,null);
  assert.equal(sinCosto.precioFinal,200);
});
