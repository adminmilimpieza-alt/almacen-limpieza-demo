// Panel de uso: equipos conectados y actividad confirmada en el negocio.
// Los datos salen de /api/uso; el latido lo manda OnlineBusiness mientras la
// app está abierta. No identifica personas, solo equipos y operaciones.
const Uso=(()=>{
 const $=id=>document.getElementById(id);
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const money=n=>Number(n||0).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2});
 const dia=texto=>{const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(texto||''));return m?`${m[3]}/${m[2]}`:String(texto||'');};
 const fecha=iso=>{const d=new Date(iso);return Number.isNaN(d.getTime())?'—':d.toLocaleString('es-AR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});};
 const hace=min=>min==null?'—':min<2?'ahora':min<60?`hace ${min} min`:min<1440?`hace ${Math.round(min/60)} h`:`hace ${Math.round(min/1440)} días`;
 let cargando=false;
 const estado=t=>{if($('uso-estado'))$('uso-estado').textContent=t||'';};

 function pintar(u){
  const ahora=u.ahora||[],equipos=u.equipos||{},escrituras=u.escrituras||{},ventas=u.ventas||{};
  const hoyVentas=ventas.hoy||{cantidad:0,total:0};
  $('uso-resumen').innerHTML=`<div class="uso-tarjetas">
   <div class="uso-tarjeta"><span>Conectados en los últimos 15 min</span><strong>${ahora.length}</strong><small>${ahora.length?ahora.map(e=>esc(e.alias||('Equipo '+e.equipo))).join(' · '):'Ningún equipo con la app abierta'}</small></div>
   <div class="uso-tarjeta"><span>Equipos hoy</span><strong>${equipos.hoy||0}</strong><small>${equipos.semana||0} en los últimos 7 días · ${equipos.total||0} vistos desde el inicio</small></div>
   <div class="uso-tarjeta"><span>Operaciones hoy</span><strong>${escrituras.hoy||0}</strong><small>${escrituras.total||0} desde que se activó el registro</small></div>
   <div class="uso-tarjeta"><span>Ventas hoy</span><strong>${hoyVentas.cantidad||0}</strong><small>$${money(hoyVentas.total)}</small></div>
  </div>
  <p class="hint">${escrituras.ultima?`Última operación guardada: ${fecha(escrituras.ultima)}.`:'Todavía no se registró ninguna operación con fecha.'} ${equipos.primeraVez?`Primer equipo visto: ${fecha(equipos.primeraVez)}.`:''}</p>`;

  const dias=new Map();
  for(const p of u.presencia||[])dias.set(p.dia,{dia:p.dia,equipos:p.equipos,ops:0,ventas:0,total:0});
  for(const e of escrituras.porDia||[]){const r=dias.get(e.dia)||{dia:e.dia,equipos:0,ventas:0,total:0};r.ops=e.cantidad;dias.set(e.dia,r);}
  for(const v of ventas.porDia||[]){const r=dias.get(v.dia)||{dia:v.dia,equipos:0,ops:0};r.ventas=v.cantidad;r.total=v.total;dias.set(v.dia,r);}
  const orden=[...dias.values()].filter(d=>d.equipos||d.ops||d.ventas).sort((a,b)=>b.dia.localeCompare(a.dia));
  $('uso-dias').innerHTML=orden.length?`<table><thead><tr><th>Día</th><th>Equipos</th><th>Operaciones</th><th>Ventas</th><th>Total vendido</th></tr></thead><tbody>${orden.slice(0,30).map(d=>`<tr><td>${dia(d.dia)}</td><td>${d.equipos||0}</td><td>${d.ops||0}</td><td>${d.ventas||0}</td><td>${d.total?`$${money(d.total)}`:'—'}</td></tr>`).join('')}</tbody></table>`:'<p class="hint">Sin actividad registrada en los últimos días.</p>';

  const equiposVistos=u.ultimos||[];
  $('uso-equipos').innerHTML=equiposVistos.length?`<table><thead><tr><th>Equipo</th><th>Nombre</th><th>Navegador</th><th>Última conexión</th></tr></thead><tbody>${equiposVistos.map(e=>`<tr><td>${esc(e.equipo)}</td><td>${e.alias?esc(e.alias):'<span class="hint">sin nombre</span>'}</td><td>${esc(e.navegador)}</td><td>${fecha(e.ultimo)} <small>${hace(e.haceMin)}</small></td></tr>`).join('')}</tbody></table>`:'<p class="hint">Todavía no se registró ningún equipo.</p>';
 }

 async function render(){
  if(!$('uso-resumen')||cargando)return;
  cargando=true;estado('Consultando el uso…');
  try{
   if($('uso-nombre'))$('uso-nombre').value=OnlineBusiness.nombreEquipo();
   pintar(await OnlineBusiness.uso());
   estado('Actualizado '+new Date().toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit'})+'.');
  }catch(e){estado('No se pudo consultar: '+e.message);}
  finally{cargando=false;}
 }

 function init(){
  if(!$('uso-actualizar'))return;
  $('uso-actualizar').onclick=render;
  $('uso-guardar').onclick=async()=>{
   const nombre=$('uso-nombre').value;
   try{await OnlineBusiness.guardarNombreEquipo(nombre);estado('Nombre guardado. Este equipo aparece como "'+(nombre||'sin nombre')+'".');await render();}
   catch(e){estado('No se pudo guardar el nombre: '+e.message);}
  };
 }
 return {init,render};
})();
