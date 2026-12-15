const numero = v => Number.isFinite(Number(v)) ? Number(v) : 0;
export function fechaArgentina(valor) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(valor))) return String(valor);
  const d = new Date(valor);
  if (!Number.isFinite(d.getTime())) return '';
  const partes = new Intl.DateTimeFormat('en-CA', {timeZone:'America/Argentina/Buenos_Aires',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d);
  const p = Object.fromEntries(partes.map(x=>[x.type,x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
export function enRango(fecha, desde='', hasta='') {
  const dia = fechaArgentina(fecha);
  return !!dia && (!desde || dia >= desde) && (!hasta || dia <= hasta);
}
export function listas(db) { return [{id:'mostrador',nombre:'Mostrador'},...(db.listasPrecios||[]).filter(l=>l.id!=='mostrador')]; }
const productosEnvase=(db,p)=>p.envaseId?(db.productos||[]).find(e=>e.id===p.envaseId):null;
export function precioLista(db,p,id='mostrador') {
  const particular = (db.listasPrecios||[]).find(l=>l.id===id)?.precios?.[p.id];
  const base=id!=='mostrador' && particular != null && Number.isFinite(Number(particular)) ? Number(particular) : numero(p.precio);
  const e=productosEnvase(db,p);
  const envaseParticular=e&&(db.listasPrecios||[]).find(l=>l.id===id)?.precios?.[e.id];
  const extras=(p.adicionales||[]).reduce((sum,c)=>{const a=(db.productos||[]).find(x=>x.id===c.id);if(!a)return sum;const particular=(db.listasPrecios||[]).find(l=>l.id===id)?.precios?.[a.id];return sum+numero(id!=='mostrador'&&particular!=null?particular:a.precio)*c.cant;},0);
  const complementos=extras+(e&&p.incluirEnvaseDefecto!==false?numero(id!=='mostrador'&&envaseParticular!=null?envaseParticular:e.precio):0);
  // El costo financiero es un % sobre el total: tambien alcanza al envase y a los adicionales.
  return Math.round((base+complementos*(1+(Number(p.costoFinanciero)||0)/100))*100)/100;
}
const red = v => Math.round(numero(v)*100)/100;
// Costo de la mercadería consumida por una venta: usa los consumos reales (incluye
// envases y adicionales) y, si la venta no los guardó, aproxima por sus líneas.
export function costoDeVenta(db, v) {
  const productos = db.productos || [];
  const consumos = v.consumosStock || [];
  if (consumos.length) return red(consumos.reduce((s,c)=>s+numero(productos.find(p=>p.id===c.id)?.costo)*numero(c.cant),0));
  return red((v.items||[]).reduce((s,i)=>s+(costoDeLinea(db,i)??0),0));
}
// Costo de una línea cobrada: producto (con su envase) o promoción (sus componentes).
export function costoDeLinea(db, i) {
  const productos = db.productos || [];
  const cant = numero(i.cant);
  const p = productos.find(x=>x.id===i.id);
  if (p) {
    const incluye = i.incluirEnvase===undefined ? p.incluirEnvaseDefecto!==false : i.incluirEnvase;
    const envase = incluye && p.envaseId ? productos.find(x=>x.id===p.envaseId) : null;
    return red(numero(p.costo)*cant + (envase?numero(envase.costo)*cant:0));
  }
  const promo = (db.promociones||[]).find(x=>x.id===i.id);
  if (!promo) return null;
  return red((promo.items||[]).reduce((s,c)=>{
    const cp = productos.find(x=>x.id===c.id); if(!cp) return s;
    const envase = cp.envaseId ? productos.find(x=>x.id===cp.envaseId) : null;
    return s + numero(cp.costo)*numero(c.cant)*cant + (envase?numero(envase.costo)*numero(c.cant)*cant:0);
  },0));
}
// Unidades que representa una línea: la promo vale por sus componentes.
export function unidadesDeLinea(db, i) {
  const cant = numero(i.cant);
  const promo = (db.promociones||[]).find(x=>x.id===i.id);
  if (!promo) return cant;
  return cant * (promo.items||[]).reduce((s,c)=>s+numero(c.cant),0);
}
export function crearInforme(db,op={}) {
  const tipo=op.tipo||'ventas', clientes=(db.clientes||[]).filter(c=>!c.archivadoEn), productos=db.productos||[];
  const cliente=clientes.find(c=>c.id===op.clienteId);
  const listaId=op.listaId||cliente?.listaPrecioId||'mostrador';
  const nombreLista=listas(db).find(l=>l.id===listaId)?.nombre||'Mostrador';
  const informe={titulo:'',subtitulo:'',columnas:[],filas:[],resumen:[]};
  const ventas=(db.ventas||[]).filter(v=>!v.archivadoEn&&!v.anulada&&!v.anulado&&enRango(v.fecha,op.desde,op.hasta)&&(!op.clienteId||v.clienteId===op.clienteId));
  const periodo=`Desde ${op.desde||'el inicio'} hasta ${op.hasta||'hoy'} · fechas de Argentina`;
  if(tipo==='precios') {
    Object.assign(informe,{titulo:`Lista de precios · ${nombreLista}`,subtitulo:cliente?`Para ${cliente.nombre}`:'Precios de venta',fotos:productos.filter(p=>p.activo!==false).map(p=>p.foto||''),columnas:['Código','Producto','Presentación','Venta'],filas:productos.filter(p=>p.activo!==false).map(p=>[p.codigo||'',p.nombre,p.presentacion||'',precioLista(db,p,listaId)])});
  } else if(tipo==='clientes') {
    Object.assign(informe,{titulo:'Clientes · uso interno',subtitulo:'Contiene datos privados y deuda actual',columnas:['Cliente','Teléfono','Dirección','Referencia','Rol','Lista asignada','Deuda actual'],filas:clientes.filter(c=>c.id!=='c1'&&(!op.clienteId||c.id===op.clienteId)).map(c=>[c.nombre,c.tel||'',c.extra||c.direccion||'',c.ref||'',c.rol||'—',listas(db).find(l=>l.id===(c.listaPrecioId||'mostrador'))?.nombre||'Mostrador',numero(c.deuda)])});
  } else if(tipo==='caja') {
    const movimientos=(db.movimientos||[]).filter(m=>!m.anulado&&(!m.archivadoEn||op.incluirArchivados)&&enRango(m.fecha,op.desde,op.hasta)).sort((a,b)=>String(b.fecha).localeCompare(String(a.fecha)));
    const ingreso=movimientos.filter(m=>m.tipo==='ingreso').reduce((s,m)=>s+numero(m.monto),0);
    const egreso=movimientos.filter(m=>m.tipo==='egreso').reduce((s,m)=>s+numero(m.monto),0);
    Object.assign(informe,{titulo:'Caja por período',subtitulo:periodo,columnas:['Fecha','Tipo','Medio','Concepto','Ingreso','Egreso'],filas:movimientos.map(m=>[fechaArgentina(m.fecha),m.tipo,m.medio||'',m.concepto||'',m.tipo==='ingreso'?numero(m.monto):'',m.tipo==='egreso'?numero(m.monto):'']),resumen:[`Ingresos: $${ingreso.toFixed(2)} · Egresos: $${egreso.toFixed(2)} · Neto: $${(ingreso-egreso).toFixed(2)}`]});
  } else if(tipo==='proveedores') {
    const eventos=[];
    for(const p of db.pedidos||[]) {
      if(p.anulado||p.anulada)continue;
      const proveedor=(db.proveedores||[]).find(x=>x.id===p.provId)?.nombre||'Sin proveedor';
      if(enRango(p.fecha,op.desde,op.hasta)) {
        const items=p.items?.length?p.items:[{nombre:p.detalle||'Sin detalle',cant:''}];
        items.forEach(i=>eventos.push([fechaArgentina(p.fecha),'Pedido',p.id||'',proveedor,p.estado||'',i.nombre||productos.find(x=>x.id===i.id)?.nombre||'',i.cant??'','','']));
      }
      const fechaPago=p.fechaPago||p.fechaRecibido;
      if(numero(p.montoPagado)>0&&enRango(fechaPago,op.desde,op.hasta))eventos.push([fechaArgentina(fechaPago),'Pago',p.id||'',proveedor,p.estado||'','Pago de pedido','',p.medioPago||'',numero(p.montoPagado)]);
    }
    eventos.sort((a,b)=>b[0].localeCompare(a[0]));
    Object.assign(informe,{titulo:'Pedidos y pagos a proveedores',subtitulo:periodo+' · pagos por fecha de pago o recepción registrada',columnas:['Fecha','Registro','Pedido','Proveedor','Estado','Detalle','Cantidad','Medio de pago','Pagado'],filas:eventos,resumen:[`Pagos del período: $${eventos.reduce((s,f)=>s+numero(f[8]),0).toFixed(2)}`]});
  } else if(tipo==='stock') {
    Object.assign(informe,{titulo:'Stock actual',subtitulo:'Existencias al '+new Intl.DateTimeFormat('es-AR',{timeZone:'America/Argentina/Buenos_Aires',dateStyle:'short',timeStyle:'short'}).format(new Date())+' (Argentina); no es stock histórico',columnas:['Código','Producto','Presentación','Stock','Venta'],filas:productos.filter(p=>p.activo!==false).map(p=>[p.codigo||'',p.nombre,p.presentacion||'',numero(p.stock),precioLista(db,p)])});
  } else if(tipo==='historial') {
    Object.assign(informe,{titulo:`Historial de compras · ${cliente?.nombre||'Todos los clientes'}`,subtitulo:periodo,columnas:['Compra','Fecha','Cliente','Tipo','Producto','Cantidad','Precio unitario','Subtotal','Total compra','Notas']});
    const frecuentes=new Map();
    ventas.sort((a,b)=>String(b.fecha).localeCompare(String(a.fecha))).forEach((v,index)=>{
      const vistos=new Set();
      for(const [linea,i] of (v.items||[]).entries()) {
        informe.filas.push([v.id||index+1,fechaArgentina(v.fecha),clientes.find(c=>c.id===v.clienteId)?.nombre||'Sin cliente',v.historica?'Histórica':'Operativa',i.nombre,numero(i.cant),numero(i.precio),numero(i.cant)*numero(i.precio),linea===0?numero(v.total):'',v.notas||'']);
        const key=i.id||i.nombre; const f=frecuentes.get(key)||{nombre:i.nombre,cantidad:0,compras:0}; f.cantidad+=numero(i.cant); if(!vistos.has(key)){f.compras++;vistos.add(key);} frecuentes.set(key,f);
      }
    });
    informe.resumen=[`${ventas.length} compras · Total: $${ventas.reduce((s,v)=>s+numero(v.total),0).toFixed(2)}`,'Productos habituales (hasta 10, por compras y unidades): '+([...frecuentes.values()].sort((a,b)=>b.compras-a.compras||b.cantidad-a.cantidad).slice(0,10).map(f=>`${f.nombre} (${f.compras} compras · ${f.cantidad} unidades)`).join(' · ')||'sin compras')];
  } else if(tipo==='rentabilidad') {
    const conCosto=ventas.filter(v=>!v.historica);
    const porDia=op.agrupar==='dia';
    const mapa=new Map();
    const sumar=(clave,fila,extra)=>{
      const f=mapa.get(clave)||{...fila,vendido:0,costo:0,unidades:0,ventas:0};
      f.vendido+=extra.vendido; f.costo+=extra.costo; f.unidades+=extra.unidades; f.ventas+=extra.ventas;
      mapa.set(clave,f);
    };
    for(const v of conCosto){
      const lineas=(v.items||[]).map(i=>({i,precio:numero(i.precio)*numero(i.cant)})).filter(l=>l.precio>0);
      const sumaLineas=lineas.reduce((s,l)=>s+l.precio,0);
      // Reparte la bonificación: lo cobrado es v.total aunque las líneas sumen más.
      const factor=sumaLineas>0?numero(v.total)/sumaLineas:1;
      if(porDia){
        sumar(fechaArgentina(v.fecha),{etiqueta:fechaArgentina(v.fecha),},{vendido:numero(v.total),costo:costoDeVenta(db,v),unidades:(v.items||[]).reduce((s,i)=>s+unidadesDeLinea(db,i),0),ventas:1});
        continue;
      }
      for(const l of lineas){
        const p=productos.find(x=>x.id===l.i.id);
        const promo=(db.promociones||[]).find(x=>x.id===l.i.id);
        const costo=costoDeLinea(db,l.i)??0;
        const nombre=p?.nombre||promo?.nombre||l.i.nombre||'Sin identificar';
        const clave=l.i.id||nombre;
        sumar(clave,{etiqueta:nombre,presentacion:p?.presentacion||(promo?'Promoción':''),codigo:p?.codigo||''},{vendido:red(l.precio*factor),costo:red(costo),unidades:unidadesDeLinea(db,l.i),ventas:1});
      }
    }
    let filas=[...mapa.values()].map(f=>{
      const ganancia=red(f.vendido-f.costo);
      const margen=f.vendido?Math.round(ganancia/f.vendido*10000)/100:'';
      return porDia
        ? [f.etiqueta,f.ventas,f.unidades,red(f.vendido),red(f.costo),ganancia,margen]
        : [f.codigo,f.etiqueta,f.presentacion,f.unidades,red(f.vendido),red(f.costo),ganancia,margen];
    });
    filas=porDia?filas.sort((a,b)=>String(a[0]).localeCompare(String(b[0]))):filas.sort((a,b)=>b[6]-a[6]);
    const vendido=conCosto.reduce((s,v)=>s+numero(v.total),0);
    const costo=red(conCosto.reduce((s,v)=>s+costoDeVenta(db,v),0));
    const ganancia=red(vendido-costo);
    const margen=vendido?Math.round(ganancia/vendido*10000)/100:0;
    Object.assign(informe,{
      titulo:'Rentabilidad '+(porDia?'por día':'por producto'),
      subtitulo:periodo+' · ventas operativas, costo de la mercadería consumida',
      columnas:porDia?['Fecha','Ventas','Unidades','Vendido','Costo','Ganancia','Margen %']:['Código','Producto','Presentación','Unidades','Vendido','Costo','Ganancia','Margen %'],
      filas,
      resumen:[`Vendido: $${vendido.toFixed(2)} · Costo: $${costo.toFixed(2)} · Ganancia: $${ganancia.toFixed(2)} · Margen: ${margen}%`,`${conCosto.length} ventas · ${filas.length} ${porDia?'días con ventas':'productos vendidos'}`]
    });
  } else if(tipo==='valorizado') {
    const conStock=productos.filter(p=>p.activo!==false&&numero(p.stock)>0);
    const filas=conStock.map(p=>{
      const venta=numero(p.precio);
      return [p.codigo||'',p.nombre,p.presentacion||'',numero(p.stock),numero(p.costo),red(numero(p.stock)*numero(p.costo)),venta,red(numero(p.stock)*venta)];
    }).sort((a,b)=>b[5]-a[5]);
    const aCosto=red(filas.reduce((s,f)=>s+f[5],0));
    const aVenta=red(filas.reduce((s,f)=>s+f[7],0));
    const potencial=red(aVenta-aCosto);
    const porRubro=new Map();
    for(const f of filas){const p=conStock.find(x=>x.codigo===f[0]&&x.nombre===f[1]);const rubro=p?.categoria||'Sin rubro';porRubro.set(rubro,(porRubro.get(rubro)||0)+(f[5]||0));}
    Object.assign(informe,{
      titulo:'Mercadería · stock valorizado',
      subtitulo:'Existencias al '+new Intl.DateTimeFormat('es-AR',{timeZone:'America/Argentina/Buenos_Aires',dateStyle:'short',timeStyle:'short'}).format(new Date())+' (Argentina), valuadas al costo y al precio de venta propio de cada producto (sin envases ni adicionales)',
      columnas:['Código','Producto','Presentación','Stock','Costo unitario','Valor a costo','Venta unitaria','Valor a venta'],
      filas,
      resumen:[
        `Mercadería a costo: $${aCosto.toFixed(2)} · A precio de venta: $${aVenta.toFixed(2)} · Ganancia potencial: $${potencial.toFixed(2)}${aCosto?` (${Math.round(potencial/aCosto*10000)/100}% sobre el costo)`:''}`,
        `${filas.length} productos con stock · por rubro (a costo): `+([...porRubro.entries()].sort((a,b)=>b[1]-a[1]).map(([r,v])=>`${r}: $${v.toFixed(2)}`).join(' · ')||'sin existencias')
      ]
    });
  } else {
    const operativas=ventas.filter(v=>op.incluirHistoricas||!v.historica);
    const fila=v=>{
      if(v.historica)return [fechaArgentina(v.fecha),clientes.find(c=>c.id===v.clienteId)?.nombre||'Mostrador','Sin efecto financiero','Histórica',numero(v.total),'','',''];
      const costo=costoDeVenta(db,v), ganancia=red(numero(v.total)-costo);
      const margen=numero(v.total)?Math.round(ganancia/numero(v.total)*10000)/100:'';
      return [fechaArgentina(v.fecha),clientes.find(c=>c.id===v.clienteId)?.nombre||'Mostrador',v.pago||'','Operativa',numero(v.total),costo,ganancia,margen];
    };
    const conCosto=operativas.filter(v=>!v.historica);
    const vendido=conCosto.reduce((s,v)=>s+numero(v.total),0);
    const costoTotal=red(conCosto.reduce((s,v)=>s+costoDeVenta(db,v),0));
    const gananciaTotal=red(vendido-costoTotal);
    const margenTotal=vendido?Math.round(gananciaTotal/vendido*10000)/100:0;
    Object.assign(informe,{titulo:'Ventas por período',subtitulo:periodo+(op.incluirHistoricas?' · incluye compras históricas':' · sólo ventas operativas'),columnas:['Fecha','Cliente','Pago','Tipo','Total','Costo','Ganancia','Margen %'],filas:operativas.map(fila),resumen:[`${operativas.length} ventas · Total: $${operativas.reduce((s,v)=>s+numero(v.total),0).toFixed(2)}`,`Costo de la mercadería: $${costoTotal.toFixed(2)} · Ganancia: $${gananciaTotal.toFixed(2)} · Margen: ${margenTotal}% (costo valuado al costo cargado hoy en cada producto)`]});
  }
  return informe;
}
