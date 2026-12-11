import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {handleBusiness,transactBusiness,replayBusiness,comprobarTicket} from '../worker/business.mjs';
import {sessionCookie} from '../worker/security.mjs';
const password='business-password-long';
function db(){const d=new DatabaseSync(':memory:');const reads=[],writes=[];return {reads,writes,prepare(sql){if(sql.startsWith('SELECT'))reads.push(sql);return {args:[],bind(...args){this.args=args;return this;},async first(){return d.prepare(sql).get(...this.args)||null;},async all(){return {results:d.prepare(sql).all(...this.args)};},async run(){writes.push({sql,args:this.args});return {meta:{changes:Number(d.prepare(sql).run(...this.args).changes)}};},sql};},async batch(list){d.exec('BEGIN');try{const r=[];for(const s of list)r.push(await s.run());d.exec('COMMIT');return r;}catch(e){d.exec('ROLLBACK');throw e;}}};}
async function read(env,auth=true){return handleBusiness(new Request('https://app.test/api/business',{headers:auth?{Cookie:'milimpieza_session='+await sessionCookie(password)}:{}}),env);}
const op=(revision,name,args,id=crypto.randomUUID())=>({id,revision,op:name,args:name==='cobrar'&&Array.isArray(args)&&args.length===3?[...args,{bonificacion:false}]:args});
test('private initialization, shared customers, stock, receipts and stale revision',async()=>{
 const env={DB:db(),ADMIN_PASSWORD:password};await assert.rejects(read(env,false),{status:401});
 let first=await (await read(env)).json();assert.equal(Object.keys(first.state.cfg||{}).length,0);assert.ok(first.state.productos.length);
 let saved=await transactBusiness(env,op(first.revision,'upsertEntidad',['clientes',{id:'c2',nombre:'Ana',deuda:0}]));
 assert.ok((await (await read(env)).json()).state.clientes.some(c=>c.id==='c2'));
 await assert.rejects(transactBusiness(env,op(first.revision,'abrirTurno',[0])),{status:409});
 saved=await transactBusiness(env,op(saved.revision,'abrirTurno',[0]));
 const p=saved.state.productos[0];const draft={...p,stock:1};saved=await transactBusiness(env,op(saved.revision,'guardarProductoEdicion',[draft,p]));
 const sale=op(saved.revision,'cobrar',[[{id:p.id,nombre:p.nombre,precio:p.precio,cant:1}],'efectivo','c2']);
 const [a,b]=await Promise.allSettled([transactBusiness(env,sale),transactBusiness(env,op(saved.revision,'cobrar',sale.args))]);assert.equal([a,b].filter(x=>x.status==='fulfilled').length,1);
 const replay=await transactBusiness(env,sale);assert.equal(replay.state.ventas.length,1);assert.equal(replay.state.productos[0].stock,0);
 await assert.rejects(transactBusiness(env,{...sale,args:[]}),{status:409});
 await assert.rejects(transactBusiness(env,op(replay.revision,'registrarPagoMP',[{}])),{status:400});
 await assert.rejects(transactBusiness(env,op(replay.revision,'upsertEntidad',['ventas',{id:'bad'}])),{status:400});
});
test('endpoint requires same origin, rejects device config and invalid quantities',async()=>{
 const env={DB:db(),ADMIN_PASSWORD:password};const current=await (await read(env)).json();
 const headers={Cookie:'milimpieza_session='+await sessionCookie(password),'Content-Type':'application/json'};
 await assert.rejects(handleBusiness(new Request('https://app.test/api/business',{method:'POST',headers:{...headers,Origin:'https://evil.test'},body:JSON.stringify(op(current.revision,'abrirTurno',[0]))}),env),{status:403});
 const changed=await transactBusiness(env,op(current.revision,'abrirTurno',[0]));const p=changed.state.productos[0];
 for(const cant of [-1,0])await assert.rejects(transactBusiness(env,op(changed.revision,'cobrar',[[{id:p.id,precio:p.precio,cant}],'efectivo','c1'])),{status:400});
 await assert.rejects(transactBusiness(env,op(changed.revision,'cobrar',[[{id:p.id,precio:p.precio,cant:1},{id:p.id,precio:p.precio,cant:1}],'efectivo','c1'])),{status:400});
 await assert.rejects(transactBusiness(env,op(changed.revision,'upsertEntidad',['cfg',{id:'private'}])),{status:400});
 const response=await handleBusiness(new Request('https://app.test/api/business?since='+changed.revision,{headers}),env);assert.deepEqual(await response.json(),{revision:changed.revision,unchanged:true});
});
test('unchanged polling reads only one metadata row and performs no DDL',async()=>{
 const env={DB:db(),ADMIN_PASSWORD:password};const first=await (await read(env)).json();env.DB.reads.length=0;
 const headers={Cookie:'milimpieza_session='+await sessionCookie(password)};
 for(let i=0;i<3;i++){const r=await handleBusiness(new Request('https://app.test/api/business?since='+first.revision,{headers}),env);assert.equal((await r.json()).unchanged,true);}
 assert.deepEqual(env.DB.reads,Array(3).fill('SELECT revision FROM business_meta WHERE id=1'));
});
test('all business mutations preserve stock, debts, supplier orders and cash closure',async()=>{
 const env={DB:db(),ADMIN_PASSWORD:password};let current=await (await read(env)).json();
 const run=async(name,args)=>{current=await transactBusiness(env,op(current.revision,name,args));return current;};
 await run('upsertEntidad',['proveedores',{id:'prov-test',nombre:'Proveedor'}]);
 await run('upsertEntidad',['clientes',{id:'cust-test',nombre:'Cliente',deuda:0}]);
 await run('upsertEntidad',['clientes',{id:'remove-me',nombre:'Temporal',deuda:0}]);await run('delEntidad',['clientes','remove-me']);
 const product={id:'product-test',nombre:'Prueba',codigo:'TEST',categoria:'Prueba',presentacion:'1',stock:8,costo:100,precio:150,margen:50,activo:true,provId:'prov-test'};
 await run('guardarProductoEdicion',[product,null]);await run('toggleActivo',[product.id,false]);await run('toggleActivo',[product.id,true]);
 await run('editarPrecio',[product.id,'costo','120']);assert.equal(current.state.productos.find(p=>p.id===product.id).precio,180);
 await run('actualizarPrecios',[[{codigo:'TEST',costo:100,margen:50,precio:150}],'Prueba']);await run('aplicarMargen',['propio','Prueba']);await run('aplicarMargen',[50,'Prueba']);
 await run('asignarProveedor',[[product.id],'prov-test']);
 await run('abrirTurno',['100']);
 const line={id:product.id,nombre:product.nombre,cant:2,precio:150};await run('cobrar',[[line],'cuenta','cust-test']);
 assert.equal(current.state.clientes.find(c=>c.id==='cust-test').deuda,300);
 await run('cobrarDeuda',['cust-test','100','efectivo']);assert.equal(current.state.clientes.find(c=>c.id==='cust-test').deuda,200);
 const paidSale=current.state.ventas[0];await assert.rejects(run('anularVenta',[paidSale.id]),{status:400});
 await run('cobrar',[[line],'efectivo','cust-test']);const sale=current.state.ventas[0];await run('anularVenta',[sale.id]);assert.equal(current.state.productos.find(p=>p.id===product.id).stock,6);
 await run('addMovimiento',[{id:'manual-test',tipo:'ingreso',medio:'banco',concepto:'Aporte',monto:200}]);await run('conciliar',['manual-test',true]);
 await run('upsertPedido',[{id:'pedido-test',provId:'prov-test',estado:'pendiente',items:[{id:product.id,cant:3,precio:100}]}]);
 await run('recibirPedido',['pedido-test','250','efectivo']);assert.equal(current.state.productos.find(p=>p.id===product.id).stock,9);
 const revision=current.revision;await assert.rejects(run('recibirPedido',['pedido-test','250','efectivo']),{status:400});assert.equal((await (await read(env)).json()).revision,revision);
 await run('delPedido',['pedido-test']);
 await run('cerrarTurno',[{efectivo:0,banco:200,mercadopago:0},'Cierre']);assert.equal(current.state.turnos[0].estado,'cerrado');
 await run('guardarProductoEdicion',[{...product,id:'remove-product',codigo:'REMOVE'},null]);await run('eliminar',['remove-product']);
 await run('upsertEntidad',['proveedores',{id:'remove-prov',nombre:'Temporal'}]);await run('delEntidad',['proveedores','remove-prov']);
});
test('verified MP records sale and provider receipt atomically, failure rolls everything back',async()=>{
 const env={DB:db(),ADMIN_PASSWORD:password};let current=await (await read(env)).json();
 await env.DB.prepare('CREATE TABLE orders(id TEXT PRIMARY KEY,registered_at TEXT)').run();
 current=await transactBusiness(env,op(current.revision,'abrirTurno',[0]));const p=current.state.productos[0];
 const order={id:crypto.randomUUID(),status:'approved',payment_id:'payment-1',cliente_id:'c1',items:[{id:p.id,nombre:p.nombre,cant:1,precio:p.precio}],total:p.precio};
 const operation={...op(current.revision,'registrarPagoMP',[order]),verifiedMP:true};
 await env.DB.prepare('INSERT INTO orders(id) VALUES(?)').bind(order.id).run();
 const saved=await transactBusiness(env,operation);assert.ok((await env.DB.prepare('SELECT registered_at FROM orders WHERE id=?').bind(order.id).first()).registered_at);
 assert.equal(saved.state.ventas[0].mpOrderId,order.id);assert.equal(saved.state.productos[0].stock,p.stock-1);
 assert.equal((await transactBusiness(env,operation)).state.ventas.length,1);
 await env.DB.prepare('DROP TABLE orders').run();const second={...order,id:crypto.randomUUID(),payment_id:'payment-2'};
 await assert.rejects(transactBusiness(env,{...op(saved.revision,'registrarPagoMP',[second]),verifiedMP:true}));
 const after=await (await read(env)).json();assert.equal(after.revision,saved.revision);assert.equal(after.state.ventas.length,1);assert.equal(after.state.productos[0].stock,p.stock-1);
});
test('datos compartidos rechazan etiquetas activas y URL de foto inyectada',async()=>{const env={DB:db(),ADMIN_PASSWORD:password};let current=await (await read(env)).json();await assert.rejects(transactBusiness(env,op(current.revision,'upsertEntidad',['clientes',{id:'unsafe',nombre:'<img src=x onerror=alert(1)>',deuda:0}])),{status:400});const p=current.state.productos[0];await assert.rejects(transactBusiness(env,op(current.revision,'guardarProductoEdicion',[{...p,foto:'x" onerror="alert(1)'},p])),{status:400});assert.equal((await (await read(env)).json()).revision,current.revision);});
test('sales upsert only changed records while preserving historical order and replay',async()=>{
 const env={DB:db(),ADMIN_PASSWORD:password};let current=await (await read(env)).json();current=await transactBusiness(env,op(current.revision,'abrirTurno',[0]));
 const p=current.state.productos[0],args=[[{id:p.id,nombre:p.nombre,cant:1,precio:p.precio}],'efectivo','c1'];
 const first=await transactBusiness(env,op(current.revision,'cobrar',args));env.DB.writes.length=0;
 const operation=op(first.revision,'cobrar',args);const second=await transactBusiness(env,operation);
 const upserts=env.DB.writes.filter(w=>w.sql.startsWith('INSERT INTO business_records'));
 assert.deepEqual(upserts.map(w=>[w.args[0],JSON.parse(w.args[1]).length]).sort(),[['movimientos',1],['productos',1],['ventas',1]]);
 assert.equal(env.DB.writes.some(w=>w.sql.startsWith('DELETE FROM business_records')),false);
 const readback=await (await read(env)).json();assert.deepEqual(readback.state.ventas.map(v=>v.id),second.state.ventas.map(v=>v.id));assert.equal(readback.state.ventas[1].id,first.state.ventas[0].id);
 env.DB.writes.length=0;assert.equal((await transactBusiness(env,operation)).state.ventas.length,2);assert.equal(env.DB.writes.length,0);
});
test('server replay helper matches verified MP order identity after payment status changes',async()=>{
 const env={DB:db(),ADMIN_PASSWORD:password};let current=await (await read(env)).json();await env.DB.prepare('CREATE TABLE orders(id TEXT PRIMARY KEY,registered_at TEXT)').run();current=await transactBusiness(env,op(current.revision,'abrirTurno',[0]));
 const p=current.state.productos[0],order={id:crypto.randomUUID(),status:'approved',payment_id:'payment-a',cliente_id:'c1',items:[{id:p.id,cant:1,precio:p.precio}],total:p.precio};await env.DB.prepare('INSERT INTO orders(id) VALUES(?)').bind(order.id).run();
 const operation={...op(current.revision,'registrarPagoMP',[order]),verifiedMP:true};await transactBusiness(env,operation);
 const replay=await replayBusiness(env,{id:operation.id,op:'registrarPagoMP',args:[{id:order.id,status:'refunded'}]});assert.equal(replay.state.ventas.length,1);
 await assert.rejects(replayBusiness(env,{id:operation.id,op:'registrarPagoMP',args:[{id:crypto.randomUUID()}]}),{status:409});
});
test('reintentar una ficha antigua no pisa campos modificados por otro equipo',async()=>{const env={DB:db(),ADMIN_PASSWORD:password};let s=await (await read(env)).json();s=await transactBusiness(env,op(s.revision,'upsertEntidad',['clientes',{id:'ficha',nombre:'Antes',tel:'1',extra:'Dirección A',deuda:0},null]));const base={...s.state.clientes.find(c=>c.id==='ficha')};s=await transactBusiness(env,op(s.revision,'upsertEntidad',['clientes',{...base,nombre:'Nombre nuevo'},base]));s=await transactBusiness(env,op(s.revision,'upsertEntidad',['clientes',{...base,tel:'2'},base]));assert.equal(s.state.clientes.find(c=>c.id==='ficha').nombre,'Nombre nuevo');assert.equal(s.state.clientes.find(c=>c.id==='ficha').tel,'2');await assert.rejects(transactBusiness(env,op(s.revision,'upsertEntidad',['clientes',{...base,nombre:'Otra edición'},base])),{status:400});});
test('precios redondeados, lista por cliente, comparación explícita e históricos son compartidos',async()=>{const env={DB:db(),ADMIN_PASSWORD:password};let s=await (await read(env)).json();const run=async(name,args)=>s=await transactBusiness(env,op(s.revision,name,args));const p=s.state.productos[0];await run('editarPrecio',[p.id,'precio',1000]);assert.equal(s.state.productos[0].precio,1000);await run('guardarListaPrecios',[{id:'lista-mayorista',nombre:'Mayoristas'}]);await run('editarPrecioLista',['lista-mayorista',p.id,'precio',900]);await run('upsertEntidad',['clientes',{id:'mayorista',nombre:'Cliente mayorista',deuda:0,listaPrecioId:'lista-mayorista'},null]);await run('abrirTurno',[0]);await assert.rejects(run('cobrar',[[{id:p.id,nombre:p.nombre,cant:1,precio:1000}],'efectivo','mayorista']),{status:400});await run('cobrar',[[{id:p.id,nombre:p.nombre,cant:1,precio:900}],'efectivo','mayorista']);assert.equal(s.state.ventas[0].total,900);assert.equal(s.state.ventas[0].descuento,0);const stock=s.state.productos[0].stock,movs=s.state.movimientos.length,deuda=s.state.clientes.find(c=>c.id==='mayorista').deuda;await run('registrarCompraHistorica',[{clienteId:'mayorista',fecha:'2025-03-15',items:[{id:p.id,nombre:p.nombre,cant:3,precio:800}]}]);assert.equal(s.state.productos[0].stock,stock);assert.equal(s.state.movimientos.length,movs);assert.equal(s.state.clientes.find(c=>c.id==='mayorista').deuda,deuda);await run('aplicarComparacionCostos',[[{id:p.id,costoAnterior:p.costo,costoNuevo:650}]]);assert.equal(s.state.productos[0].precio,1000);assert.equal(s.state.listasPrecios.find(l=>l.id==='lista-mayorista').precios[p.id],900);const fresh=await (await read(env)).json();assert.ok(fresh.state.listasPrecios.some(l=>l.id==='revendedores'));assert.equal(fresh.state.ventas.filter(v=>v.historica).length,1);});
test('comparación confirma aumento de venta general y listas; una baja mantiene ambas ventas',async()=>{const env={DB:db(),ADMIN_PASSWORD:password};let s=await(await read(env)).json();const run=async(name,args)=>s=await transactBusiness(env,op(s.revision,name,args));const id=s.state.productos[0].id;await run('editarPrecio',[id,'costo',100]);await run('editarPrecio',[id,'precio',150]);await run('editarPrecioLista',['revendedores',id,'precio',130]);await run('aplicarComparacionCostos',[[{id,costoAnterior:100,costoNuevo:120}]]);assert.equal(s.state.productos.find(p=>p.id===id).precio,180);assert.equal(s.state.listasPrecios.find(l=>l.id==='revendedores').precios[id],156);await run('aplicarComparacionCostos',[[{id,costoAnterior:120,costoNuevo:110}]]);const fresh=await(await read(env)).json();assert.equal(fresh.state.productos.find(p=>p.id===id).precio,180);assert.equal(fresh.state.listasPrecios.find(l=>l.id==='revendedores').precios[id],156);assert.ok(fresh.state.productos.find(p=>p.id===id).margen>50);});

test('envases compartidos validan precio y stock en backend, con replay y anulación',async()=>{
 const env={DB:db(),ADMIN_PASSWORD:password};let s=await (await read(env)).json();
 const run=async(name,args,id)=>s=await transactBusiness(env,op(s.revision,name,args,id));
 const producto=s.state.productos.find(p=>p.categoria==='Líquidos 1L'&&p.presentacion==='1 Lt');
 const envase=(id,nombre,presentacion,precio,stock)=>({id,nombre,presentacion,precio,stock,categoria:'Accesorios',costo:0,activo:true});
 await run('guardarProductoEdicion',[envase('bottle-test','BOTELLA 1 Lt','1 Lt',240,3),null]);
 await run('guardarProductoEdicion',[envase('bidon-test','BIDON 5 Lts','5 Lts',1070,3),null]);
 await run('configurarEnvases',[{botellaId:'bottle-test',bidonId:'bidon-test'}]);await run('abrirTurno',[0]);
 const price=producto.precio+240,line={id:producto.id,nombre:producto.nombre,cant:2,precio:price};
 const snapshot=comprobarTicket(s.state,[line],'c1');assert.deepEqual(snapshot[0].consumosStock,[{id:producto.id,cant:2/2},{id:'bottle-test',cant:1}]);
 assert.throws(()=>comprobarTicket(s.state,[line,{id:'bottle-test',nombre:'Botella',precio:240,cant:2}],'c1'),/stock/i);
 await assert.rejects(run('cobrar',[[{...line,precio:producto.precio}],'efectivo','c1']),{status:400});
 await assert.rejects(run('cobrar',[[line,{id:'bottle-test',nombre:'Botella',precio:240,cant:2}],'efectivo','c1']),/stock/i);
 const id=crypto.randomUUID(),revision=s.revision;await run('cobrar',[[line],'efectivo','c1'],id);
 assert.equal(s.state.productos.find(p=>p.id==='bottle-test').stock,1);assert.equal(s.state.ventas[0].total,Math.round(price*2*100)/100);
 const replay=await transactBusiness(env,op(revision,'cobrar',[[line],'efectivo','c1'],id));assert.equal(replay.state.productos.find(p=>p.id==='bottle-test').stock,1);
 await run('anularVenta',[s.state.ventas[0].id]);assert.equal(s.state.productos.find(p=>p.id==='bottle-test').stock,3);
});

test('flujo nuevo: promos compartidas, bidón opcional, IVA y bonificación explícita',async()=>{
 const env={DB:db(),ADMIN_PASSWORD:password};let s=await(await read(env)).json();const run=async(opname,args)=>s=await transactBusiness(env,op(s.revision,opname,args));
 const p=s.state.productos.find(p=>p.categoria==='Líquidos 5L'&&p.presentacion==='5 Lts'),bidon=s.state.productos.find(p=>/^BIDON 5/.test(p.nombre));
 await run('guardarProductoEdicion',[{id:'env1',nombre:'BOTELLA 1 Lt',presentacion:'1 Lt',categoria:'Accesorios',costo:0,precio:240,stock:100,activo:true},null]);
 await run('configurarEnvases',[{botellaId:'env1',bidonId:bidon.id}]);await run('abrirTurno',[0]);
 const base=s.state.productos.find(x=>x.id===p.id);await run('guardarProductoEdicion',[{...base,costo:100,precio:181.5,iva:21,margen:50,incluirEnvaseDefecto:false},base]);
 assert.equal(s.state.productos.find(x=>x.id===p.id).margen,50);
 await run('guardarPromocion',[{nombre:'Dos sin bidón',precio:300,items:[{id:p.id,cant:2,incluirEnvase:false}],activo:true}]);const promo=s.result;
 await assert.rejects(run('cobrar',[[{id:promo.id,tipo:'promo',precio:1,cant:1}],'banco','c1']),{status:400});
 const before=s.state.productos.find(x=>x.id===bidon.id).stock;
 await run('cobrar',[[{id:promo.id,tipo:'promo',precio:300,cant:1,consumosStock:[{id:bidon.id,cant:1000}]}],'banco','c1',{bonificacion:true}]);
 assert.equal(s.state.ventas[0].total,270);assert.equal(s.state.productos.find(x=>x.id===bidon.id).stock,before);const sale=s.state.ventas[0];
 await run('guardarPromocion',[{...promo,items:[{id:p.id,cant:1,incluirEnvase:true}]}]);await run('anularVenta',[sale.id]);assert.equal(s.state.productos.find(x=>x.id===bidon.id).stock,before);
 await run('configurarRespaldoDrive',[{email:'milimpiezainsumos@gmail.com'}]);const rev=s.state.catalogo.respaldoDrive.revision;await run('configurarRespaldoDrive',[{email:'otra@example.com'}]);assert.notEqual(s.state.catalogo.respaldoDrive.revision,rev);
 await assert.rejects(run('addMovimiento',[{tipo:'ingreso',categoria:'retiro-socio',medio:'efectivo',monto:100,concepto:'Retiro'}]),{status:400});
});

test('un navegador anterior no puede cobrar con una bonificación distinta de la mostrada',async()=>{const env={DB:db(),ADMIN_PASSWORD:password};let s=await(await read(env)).json();s=await transactBusiness(env,op(s.revision,'abrirTurno',[0]));const p=s.state.productos[0];await assert.rejects(transactBusiness(env,{id:crypto.randomUUID(),revision:s.revision,op:'cobrar',args:[[{id:p.id,precio:p.precio,cant:1}],'efectivo','c1']}),{status:409});assert.equal((await(await read(env)).json()).state.ventas.length,0);});

test('adicionales compartidos: precio, comprobación de link, venta y anulación',async()=>{
 const env={DB:db(),ADMIN_PASSWORD:password};let s=await(await read(env)).json();const run=async(name,args)=>s=await transactBusiness(env,op(s.revision,name,args));
 await run('guardarProductoEdicion',[{id:'extra-test',nombre:'Pulverizador',categoria:'Adicionales',precio:100,costo:50,stock:3,activo:true},null]);
 await run('guardarProductoEdicion',[{id:'base-test',nombre:'Producto de prueba',categoria:'Otros',precio:500,costo:200,stock:10,activo:true,adicionales:[{id:'extra-test',cant:1}]},null]);await run('abrirTurno',[0]);
 const line={id:'base-test',nombre:'Producto de prueba',precio:600,cant:2};assert.deepEqual(comprobarTicket(s.state,[line],'c1')[0].consumosStock,[{id:'base-test',cant:1},{id:'extra-test',cant:1}]);
 await assert.rejects(run('cobrar',[[{...line,precio:500}],'banco','c1']),{status:400});await run('cobrar',[[line],'banco','c1']);assert.equal(s.state.productos.find(p=>p.id==='extra-test').stock,1);assert.equal(s.state.ventas[0].total,1200);
 const sale=s.state.ventas[0];await run('anularVenta',[sale.id]);assert.equal(s.state.productos.find(p=>p.id==='extra-test').stock,3);
});

test('iniciar un período archiva la caja sin romper ventas, remitos ni stock',async()=>{
 const env={DB:db(),ADMIN_PASSWORD:password};
 let current=await (await read(env)).json();
 const run=async(name,args)=>current=await transactBusiness(env,op(current.revision,name,args));
 await run('abrirTurno',[100]);
 const producto=current.state.productos[0];
 await run('cobrar',[[{id:producto.id,nombre:producto.nombre,cant:1,precio:producto.precio}],'efectivo','c1']);
 const venta=current.state.ventas[0];
 await run('emitirRemito',[{ventaId:venta.id,cliente:{nombre:'Mostrador'},items:venta.items,subtotal:venta.total,total:venta.total}]);
 const antes=current.state;
 await assert.rejects(run('iniciarPeriodoCaja',[{turnos:1,movimientos:0}]),/cambiaron/i);
 await run('iniciarPeriodoCaja',[{turnos:1,movimientos:1}]);
 assert.equal(current.state.turnos.find(t=>t.id===venta.turnoId).estado,'archivado');
 assert.ok(current.state.movimientos[0].archivadoEn);
 assert.deepEqual(current.state.ventas,antes.ventas);
 assert.deepEqual(current.state.remitos,antes.remitos);
 assert.deepEqual(current.state.productos,antes.productos);

 await run('abrirTurno',[0]);
 const nuevo=current.state.turnos.find(t=>t.estado==='abierto');
 await run('addMovimiento',[{tipo:'ingreso',medio:'efectivo',concepto:'Período nuevo',monto:25}]);
 assert.deepEqual(current.state.movimientos.filter(m=>!m.archivadoEn).map(m=>m.turnoId),[nuevo.id]);
});

test('archivar clientes e historial conserva Mostrador, ventas, remitos y stock para el respaldo',async()=>{
 const env={DB:db(),ADMIN_PASSWORD:password};
 let current=await (await read(env)).json();
 const run=async(name,args)=>current=await transactBusiness(env,op(current.revision,name,args));
 await run('upsertEntidad',['clientes',{id:'archivo-cliente',nombre:'Cliente anterior',deuda:0},null]);
 await run('abrirTurno',[0]);
 const p=current.state.productos[0];
 const linea={id:p.id,nombre:p.nombre,cant:1,precio:p.precio};
 await run('cobrar',[[linea],'efectivo','archivo-cliente']);
 const venta=current.state.ventas[0];
 await run('emitirRemito',[{ventaId:venta.id,cliente:{nombre:'Cliente anterior'},items:venta.items,subtotal:venta.total,total:venta.total}]);
 const antes=current.state;
 await run('archivarClientesEHistorial',[{clientes:1,ventas:1}]);
 assert.deepEqual(current.state.clientes.filter(c=>!c.archivadoEn).map(c=>c.id),['c1']);
 assert.equal(current.state.ventas[0].id,venta.id);
 assert.ok(current.state.ventas[0].archivadoEn);
 assert.deepEqual(current.state.remitos,antes.remitos);
 assert.deepEqual(current.state.productos,antes.productos);
 const {crearInforme}=await import('../js/reportes-datos.mjs');
 assert.equal(crearInforme(current.state,{tipo:'ventas'}).filas.length,0);
 assert.equal(crearInforme(current.state,{tipo:'historial'}).filas.length,0);
 await assert.rejects(run('cobrar',[[linea],'efectivo','archivo-cliente']),/cliente activo/i);
 await run('cobrar',[[linea],'efectivo','c1']);
 assert.equal(crearInforme(current.state,{tipo:'ventas'}).filas.length,1);
});
test('la configuración de ajustes se guarda online y valida rangos',async()=>{
 const env={DB:db(),ADMIN_PASSWORD:password};
 let current=await (await read(env)).json();
 let saved=await transactBusiness(env,op(current.revision,'guardarAjustes',[{costoFinanciero:12.5,bonificacion:15,redondeo:50,margen:35}]));
 assert.equal(saved.state.cfg.costoFinanciero,12.5);
 assert.equal(saved.state.cfg.bonificacion,15);
 assert.equal(saved.state.cfg.redondeo,50);
 assert.equal(saved.state.cfg.margen,35);
 for(const malo of [{costoFinanciero:100},{bonificacion:60},{redondeo:25},{margen:-101},{otra:1}]){
  await assert.rejects(transactBusiness(env,op(saved.revision,'guardarAjustes',[malo])),{status:400});
 }
 const leido=await (await read(env)).json();
 assert.equal(leido.state.cfg.costoFinanciero,12.5);
});
