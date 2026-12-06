// remito.mjs — remito A5 (media hoja A4) numerado.
// El número lo asigna el negocio online (Store.emitirRemito) para que dos
// equipos no emitan el mismo: el correlativo es del talonario, no del navegador.
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=value=>Number(value).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2});
export function prepararRemito(db,carrito=[],clienteId,pago,options={}){
 const ventas=db.ventas||[];
 const imprimible=v=>!v.archivadoEn&&!v.historica&&!v.anulada&&v.items?.length;
 const venta=options.ventaId
  ? ventas.find(v=>v.id===options.ventaId&&imprimible(v))
  : carrito.length?null:ventas.find(imprimible);
 if(options.ventaId&&!venta)throw new Error('La venta seleccionada ya no está disponible para imprimir.');
 const source=venta?.items||carrito;
 if(!source?.length)throw new Error('Armá un ticket o registrá una venta antes de imprimir el remito.');
 const items=source.map(i=>({...i}));
 if(items.some(i=>!Number.isFinite(Number(i.precio))||Number(i.precio)<0||!Number.isFinite(Number(i.cant))||Number(i.cant)<=0))throw new Error('El ticket tiene cantidades o precios inválidos.');
 const cliente={...(venta?.clienteSnapshot||db.clientes?.find(c=>c.id===(venta?.clienteId||clienteId))||{nombre:'Mostrador',extra:''})};
 const subtotal=venta?.subtotal??Math.round(items.reduce((sum,i)=>sum+Number(i.precio)*Number(i.cant),0)*100)/100;
 const descuentoPorcentaje=venta?(venta.descuentoPorcentaje||0):(options.bonificacion===true&&['efectivo','banco'].includes(pago)?10:0);
 const descuento=venta?(venta.descuento||0):Math.round(subtotal*descuentoPorcentaje)/100;
 return {fecha:venta?.fecha||new Date().toISOString(),cliente,items,subtotal,descuento,descuentoPorcentaje,
  total:venta?.total??Math.round((subtotal-descuento)*100)/100,ventaId:venta?.id||null};
}
// A row unit reserves 5 mm; descriptions are split before layout so even a
// single exceptionally long product can continue on the next physical sheet.
export function paginasRemito(remito,capacidad=16){
 const paginas=[];let pagina={filas:[],subtotal:0},usadas=0;
 remito.items.forEach((item,index)=>{
  const descripcion=String(item.nombre??'')+(item.incluirEnvase===false&&/(?:^|\s)5\s*l/i.test(item.pres||item.nombre)?' · Recarga':'')+(item.pres&&!String(item.nombre).includes(item.pres)?' · '+item.pres:'');
  const partes=descripcion.match(/[\s\S]{1,64}/g)||[''];
  partes.forEach((texto,parte)=>{
   const unidades=Math.max(1,Math.ceil(texto.length/54));
   if(usadas+unidades>capacidad&&pagina.filas.length){paginas.push(pagina);pagina={filas:[],subtotal:0};usadas=0;}
   const importe=parte===0?Number(item.precio)*Number(item.cant):0;
   pagina.filas.push({item,index,texto,continuacion:parte>0});pagina.subtotal+=importe;usadas+=unidades;
  });
 });
 if(pagina.filas.length)paginas.push(pagina);
 return paginas;
}
function datosNegocio(cfg){
 const e=cfg?.empresa||{};
 const razon=escape(e.razonSocial||'Mi Limpieza');
 const lineas=[];
 if(e.cuit)lineas.push('CUIT: '+escape(e.cuit));
 if(e.domicilio)lineas.push(escape(e.domicilio));
 if(e.localidad)lineas.push(escape(e.localidad));
 const contacto=[e.telefono?'Tel. '+escape(e.telefono):'',e.instagram?escape(e.instagram):'',e.email?escape(e.email):''].filter(Boolean).join(' · ');
 if(contacto)lineas.push(contacto);
 if(e.inicioActividades)lineas.push('Inicio de actividades: '+escape(e.inicioActividades));
 return {razon,lineas};
}
export function htmlRemito(remito,capacidad=16,cfg={},numero=''){
 const fecha=new Date(remito.fecha).toLocaleDateString('es-AR',{timeZone:'America/Argentina/Cordoba'});
 const hora=new Date(remito.fecha).toLocaleTimeString('es-AR',{timeZone:'America/Argentina/Cordoba',hour:'2-digit',minute:'2-digit',hour12:false});
 const paginas=paginasRemito(remito,capacidad);
 const {razon,lineas}=datosNegocio(cfg);
 const cliente=remito.cliente||{};
 // Sin cliente identificado (o el genérico "Mostrador") el remito va a consumidor final.
 const nombreCliente=String(cliente.nombre||'').trim();
 const esConsumidorFinal=!nombreCliente||/^mostrador$/i.test(nombreCliente);
 const nombreMostrado=esConsumidorFinal?'CONSUMIDOR FINAL':nombreCliente;
 const condicion=String(cliente.condicionIva||'').trim()||(esConsumidorFinal?'Consumidor Final':'');
 return paginas.map((pagina,n)=>{
  const rows=pagina.filas.map(({item:i,index,texto,continuacion})=>`<tr ${continuacion?'class="remito-continuacion"':`data-item="${index}"`}><td class="remito-cantidad">${continuacion?'':escape(Number(i.cant).toLocaleString('es-AR',{maximumFractionDigits:3}))}</td><td class="remito-descripcion">${escape(texto)}</td><td class="remito-importe">${continuacion?'':money(i.precio)}</td><td class="remito-importe">${continuacion?'':money(Number(i.precio)*Number(i.cant))}</td></tr>`).join('');
  const ultima=n===paginas.length-1;
  const totales=ultima
   ?`<div><span>Subtotal</span><strong>$ ${money(remito.subtotal)}</strong></div>${remito.descuento>0?`<div><span>Bonificación ${escape(remito.descuentoPorcentaje)}%</span><strong>− $ ${money(remito.descuento)}</strong></div>`:''}<div class="remito-total"><span>TOTAL</span><strong>$ ${money(remito.total)}</strong></div>`
   :`<div><span>Subtotal de esta hoja</span><strong>$ ${money(pagina.subtotal)}</strong></div><p>Continúa en la hoja siguiente. Este subtotal no es el total final.</p>`;
  return `<div class="remito-hoja">
  <div class="remito-top">
   <div class="remito-marca"><img src="data/remito-logo.jpg" alt=""><div class="remito-marca-datos"><strong>${razon}</strong>${lineas.map(l=>`<span>${l}</span>`).join('')}</div></div>
   <div class="remito-comprobante"><div class="remito-comprobante-titulo">REMITO</div><div class="remito-comprobante-num">Nº ${escape(numero||'—')}</div><dl><div><dt>Fecha:</dt><dd>${escape(fecha)}</dd></div><div><dt>Hora:</dt><dd>${escape(hora)}</dd></div><div class="remito-hoja-num"><dt>Hoja:</dt><dd>${n+1} de ${paginas.length}</dd></div></dl></div>
  </div>
  <div class="remito-cliente">
   <div><span>Señor/es</span><strong>${escape(nombreMostrado)}</strong>${condicion?`<small>${escape(condicion)}</small>`:''}</div>
   <div><span>Domicilio</span><strong>${escape(cliente.extra||'—')}</strong></div>
   <div><span>Teléfono</span><strong>${escape(cliente.tel||'—')}</strong></div>
   <div><span>CUIT / DNI</span><strong>${escape(cliente.documento||'—')}</strong></div>
  </div>
  <table class="remito-detalle"><colgroup><col style="width:11%"><col style="width:53%"><col style="width:18%"><col style="width:18%"></colgroup><thead><tr><th>Cant.</th><th>Descripción</th><th>P. unitario</th><th>Importe</th></tr></thead><tbody>${rows}</tbody></table>
  <div class="remito-bottom"><div class="remito-pie"><div class="remito-firmas"><div><span>Recibí conforme</span><small>Firma y aclaración</small></div><div><span>Entregado por</span><small>Firma y aclaración</small></div></div><div class="remito-totales">${totales}</div></div>
  <div class="remito-legal">DOCUMENTO NO VÁLIDO COMO FACTURA · ${razon} · Remito Nº ${escape(numero||'—')}</div></div>
 </div>`;
 }).join('');
}
let printing=false;
async function imprimir(db,carrito,clienteId,pago,options={}){
 if(printing)return;printing=true;let cleanup=()=>{};
 try{
  const remito=prepararRemito(db,carrito,clienteId,pago,options);
  const cfg=(typeof Store!=='undefined'&&Store.remitoConfig)?Store.remitoConfig():{empresa:{},puntoVenta:'0001'};
  // Un remito por venta: si esa venta ya se emitió, se reimprime el mismo número.
  let numero='';
  const previo=remito.ventaId&&typeof Store!=='undefined'&&Store.remitoDeVenta?Store.remitoDeVenta(remito.ventaId):null;
  if(previo)numero=previo.numero;
  else{
   if(typeof Store==='undefined'||!Store.emitirRemito)throw new Error('No se pudo asignar el número de remito.');
   const emitido=await Store.emitirRemito({fecha:remito.fecha,cliente:remito.cliente,items:remito.items,
    subtotal:remito.subtotal,descuento:remito.descuento,descuentoPorcentaje:remito.descuentoPorcentaje,
    total:remito.total,ventaId:remito.ventaId});
   numero=emitido.numero;
  }
  if(!String(cfg?.empresa?.cuit||'').trim())
   console.warn('Remito sin CUIT: completá los datos del negocio en Respaldo → Datos del remito.');
  let box=document.getElementById('remito-print');
  if(!box){box=document.createElement('section');box.id='remito-print';document.body.append(box);}
  const previousStyle=box.style?.cssText;
  const canMeasure=Boolean(box.style&&box.querySelectorAll&&typeof box.getBoundingClientRect==='function');
  const restoreStyle=()=>{if(box.style&&previousStyle!==undefined)box.style.cssText=previousStyle;};
  cleanup=()=>{restoreStyle();box.replaceChildren();};
  try{
   if(canMeasure)box.style.cssText+=';display:block;position:absolute;visibility:hidden;width:198mm;left:-10000px;top:0';
   if(document.fonts?.ready)await document.fonts.ready;
   for(let capacidad=canMeasure?22:16;capacidad>=4;capacidad-=2){
    box.innerHTML=htmlRemito(remito,capacidad,cfg,numero);
    const logos=box.querySelectorAll?Array.from(box.querySelectorAll('img')):[box.querySelector('img')];
    await Promise.all(logos.map(logo=>logo?.decode?logo.decode():Promise.resolve()));
    const hojas=canMeasure?Array.from(box.querySelectorAll('.remito-hoja')):[];
    if(!hojas.length||typeof hojas[0].getBoundingClientRect!=='function')break;
    const fits=hojas.every(hoja=>{
     const bounds=hoja.getBoundingClientRect();
     return bounds.height>0&&Array.from(hoja.querySelectorAll('.remito-bottom, .remito-detalle tr')).every(el=>el.getBoundingClientRect().bottom<=bounds.bottom+.5);
    });
    if(fits)break;
    if(capacidad===4)throw new Error('El encabezado o los datos son demasiado largos para media hoja. Acortá el nombre o la dirección del cliente antes de imprimir.');
   }
  }finally{restoreStyle();}
  document.body.classList.remove('print-ticket','print-cierre');
  document.body.classList.add('print-remito');
  cleanup=()=>{document.body.classList.remove('print-remito');box.replaceChildren();printing=false;window.removeEventListener('afterprint',cleanup);};
  window.addEventListener('afterprint',cleanup);
  window.print();
 }catch(error){cleanup();printing=false;alert('No se pudo imprimir el remito. '+error.message);}
}
globalThis.Remito={imprimir,imprimirVenta:(db,ventaId)=>imprimir(db,[],null,null,{ventaId})};
