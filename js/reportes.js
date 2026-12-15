// Todos los formatos comparten la misma instantánea del informe visible.
const Reportes = (() => {
  const $=id=>document.getElementById(id);
  const datos=import('./reportes-datos.mjs?v=7');
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let actual=null;
  const opts=()=>({tipo:$('rep-tipo')?.value||'ventas',desde:$('rep-desde')?.value||'',hasta:$('rep-hasta')?.value||'',clienteId:$('rep-cli')?.value||'',listaId:$('rep-lista')?.value||'',incluirArchivados:$('rep-archivados')?.checked||false,agrupar:$('rep-agrupar')?.value||'producto'});
  function tabla(columnas,filas) {
    return `<div class="rep-tabla"><table><thead><tr>${columnas.map(c=>`<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${filas.map(f=>`<tr>${f.map(c=>`<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  function mostrar(informe) {
    actual=informe;
    const contenido=tabla(informe.columnas,informe.filas);
    $('rep-informe').innerHTML=`<h3>${esc(informe.titulo)}</h3><p>${esc(informe.subtitulo)}</p>${informe.resumen.map(s=>`<p>${esc(s)}</p>`).join('')}${contenido}${informe.filas.length?'':'<p>No hay datos para estos filtros.</p>'}`;
    document.querySelectorAll('[data-rep-export]').forEach(b=>b.disabled=false);
  }
  async function ver() {
    if(!$('rep-informe'))return;
    const op=opts();
    if(op.desde&&op.hasta&&op.desde>op.hasta){alert('La fecha desde debe ser anterior o igual a hasta.');return;}
    mostrar((await datos).crearInforme(Store.get(),op));
  }
  function opciones(id,entries,primera) {
    const el=$(id);if(!el)return; const prev=el.value;
    el.innerHTML=(primera?`<option value="">${esc(primera)}</option>`:'')+entries.map(e=>`<option value="${esc(e.id)}">${esc(e.nombre)}</option>`).join('');
    if([...el.options].some(o=>o.value===prev))el.value=prev;
  }
  function filtros() {
    const tipo=$('rep-tipo')?.value;
    document.querySelectorAll('[data-rep-fechas]').forEach(el=>el.hidden=!['ventas','caja','proveedores','rentabilidad'].includes(tipo));
    if($('rep-agrupar-wrap'))$('rep-agrupar-wrap').hidden=tipo!=='rentabilidad';
    document.querySelectorAll('[data-rep-cliente]').forEach(el=>el.hidden=!['ventas','clientes','precios'].includes(tipo));
    if($('rep-lista-wrap'))$('rep-lista-wrap').hidden=tipo!=='precios';
    if($('rep-archivados-wrap'))$('rep-archivados-wrap').hidden=tipo!=='caja';
  }
  async function render() {
    if($('rep-tipo')){
      const db=Store.get(); const helpers=await datos;
      opciones('rep-cli',(db.clientes||[]).filter(c=>!c.archivadoEn),'Todos los clientes');
      opciones('rep-lista',helpers.listas(db));
      filtros(); await ver();
    }
    renderVentas();
  }
  function renderVentas() {
    const box=$('ventas');if(!box)return;const db=Store.get();box.replaceChildren();
    const ventas=(db.ventas||[]).filter(v=>!v.historica&&!v.archivadoEn).slice(0,50);
    if(!ventas.length){box.textContent='Todavía no hay ventas operativas.';return;}
    ventas.forEach(v=>{
      const row=document.createElement('div');row.className='venta';
      row.innerHTML=`<b>${esc(new Date(v.fecha).toLocaleString('es-AR'))}</b> · ${esc(v.pago)} · ${esc(db.clientes.find(c=>c.id===v.clienteId)?.nombre||'Mostrador')} · <b>$${esc(v.total)}</b>${v.anulada?' · anulada':''}${v.descuento>0?' · Bonificación 10%: −$'+esc(v.descuento):''}<br>${(v.items||[]).map(i=>`${esc(i.nombre)} × ${esc(i.cant)}`).join(', ')}`;
      if(!v.anulada&&v.id&&v.items?.length){
        const imprimir=document.createElement('button');imprimir.type='button';imprimir.textContent='Imprimir remito';
        imprimir.onclick=()=>{
          if(typeof Remito==='undefined'){alert('La impresión está cargando. Volvé a intentarlo en un momento.');return;}
          Remito.imprimirVenta(Store.get(),v.id);
        };
        row.append(imprimir);
      }
      if(!v.anulada&&v.id){const b=document.createElement('button');b.textContent='Anular';b.onclick=async()=>{if(confirm(`¿Anular venta de $${v.total}? Vuelve el stock.`)){try{await Store.anularVenta(v.id);Stock.render();Caja.refresh();await render();}catch(e){alert(e.message);}}};row.append(b);}
      box.append(row);
    });
  }
  async function init() {
    if(!$('rep-tipo')){renderVentas();return;}
    $('rep-ver').onclick=ver;
    ['rep-tipo','rep-desde','rep-hasta','rep-cli','rep-lista','rep-archivados','rep-agrupar'].forEach(id=>$(id).addEventListener('change',async()=>{
      if(id==='rep-cli'){$('rep-lista').value=Store.get().clientes.find(c=>c.id===$('rep-cli').value)?.listaPrecioId||'mostrador';}
      filtros(); await ver();
    }));
    document.querySelectorAll('[data-rep-export]').forEach(b=>b.onclick=async()=>{if(!actual)return;try{b.disabled=true;if(b.dataset.repExport==='imprimir')await ExportarInforme.imprimir(actual);else await ExportarInforme.exportar(b.dataset.repExport,actual);}catch(e){alert(e.message);}finally{b.disabled=false;}});
    const hoy=(await datos).fechaArgentina(new Date());$('rep-desde').value=hoy;$('rep-hasta').value=hoy;
    await render();
  }
  return {init,render,renderVentas};
})();
