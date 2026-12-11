import {test} from 'node:test';import assert from 'node:assert/strict';import '../js/store.js';
function store(cfg){let raw=JSON.stringify({productos:[{id:'l',nombre:'Lavandina 5 Lts',categoria:'Líquidos 5L',presentacion:'5 Lts',costo:100,precio:150,stock:10,activo:true}],clientes:[{id:'c1',nombre:'Mostrador',deuda:0}],proveedores:[],turnos:[{id:'t',estado:'abierto',saldo_inicial:0}],ventas:[],movimientos:[],catalogo:{},listasPrecios:[],...cfg});return globalThis.MiLimpiezaStoreFactory({getItem:()=>raw,setItem:(k,v)=>{raw=v}});}

test('los ajustes traen los valores por defecto cuando el negocio no los fijó',()=>{
  const s=store();
  const a=s.ajustes();
  assert.equal(a.costoFinanciero,10);
  assert.equal(a.bonificacion,10);
  assert.equal(a.redondeo,0);
  assert.equal(a.margen,null);
});

test('guardar ajustes valida rangos y conserva lo que no se toca',()=>{
  const s=store();
  s.guardarAjustes({costoFinanciero:12.5,bonificacion:15,redondeo:50,margen:35});
  const a=s.ajustes();
  assert.equal(a.costoFinanciero,12.5);
  assert.equal(a.bonificacion,15);
  assert.equal(a.redondeo,50);
  assert.equal(a.margen,35);
  assert.equal(s.ajustes().costoFinanciero,12.5);
  assert.throws(()=>s.guardarAjustes({costoFinanciero:100}),/financiero/i);
  assert.throws(()=>s.guardarAjustes({bonificacion:60}),/bonificaci/i);
  assert.throws(()=>s.guardarAjustes({redondeo:25}),/redondeo/i);
  assert.throws(()=>s.guardarAjustes({margen:-101}),/margen/i);
  assert.equal(s.ajustes().costoFinanciero,12.5,'un valor inválido no pisa lo guardado');
});

test('la bonificación del cobro sale de la configuración y no del 10% fijo',()=>{
  const s=store();
  s.guardarAjustes({bonificacion:15});
  const t=s.totalesCobro([{id:'l',precio:250,cant:1}],'efectivo',{bonificacion:true});
  assert.equal(t.descuentoPorcentaje,15);
  assert.equal(t.total,212.5);
  s.guardarAjustes({bonificacion:0});
  assert.equal(s.totalesCobro([{id:'l',precio:250,cant:1}],'efectivo',{bonificacion:true}).total,250);
});

test('el costo financiero configurado se aplica al calcular el precio',()=>{
  const s=store();
  s.guardarAjustes({costoFinanciero:20});
  const r=s.previsualizarPrecioProducto({costo:1000,iva:21,margen:50,costoFinanciero:20});
  assert.equal(r.precioFinal.toFixed(2),'2178.00');
});
