// caja.js — módulo Caja (punto 1: ventas + ingresos/egresos + conciliación)
// Venta fraccionada: el código interno es el mismo por producto; la presentación
// (1L / 5L) se elige en la tarjeta o en la línea. Si el ticket suma 5 litros
// sueltos, se optimiza solo al bidón de 5L cuando conviene.
const Caja = (() => {
  let carrito = []; // {id,nombre,precio,cant,pres}
  const $ = id => document.getElementById(id);
  let ticketBloqueado=false;
  let clienteAnterior='', ultimaVentaCobrada=null;
  let catalogoTipo='productos', movPagina=0;
  const es5=p=>{if(!p?.envaseId||!['Líquidos 1L','Líquidos 5L','Pileta'].includes(p?.categoria))return false;const text=String(p.presentacion||p.nombre||'').trim();return /(?:^|\s)(?:1|5)\s*(?:l|lt|lts|litro|litros)\b/i.test(text)&&!/(?:^|\s)10\s*(?:l|lt|lts|litro|litros)\b/i.test(text);};
  const incluir=p=>p.incluirEnvaseDefecto!==false;
  const nombreEnvase=p=>/(?:^|\s)5\s*(?:l|lt|lts|litro|litros)\b/i.test(String(p?.presentacion||p?.nombre||''))?'bidón':'botella';
  const disponible=(p,env=incluir(p))=>Store.disponibilidadVenta(p.id,env);
  const opcionesCobro=()=>({bonificacion:!!$('bonificacion')?.checked && ['efectivo','banco'].includes($('pago').value)});
  function alcanza(items){try{Store.comprobarStockVenta(items);return true;}catch(e){alert(e.message);return false;}}
  const precio = (p,env=incluir(p)) => Store.precioParaCliente(p.id, $('f-cliente')?.value || null,env);
  const bloquearTicket=value=>{ticketBloqueado=value;if($('caja-controles'))$('caja-controles').disabled=value;};
  const pres = p => p.categoria==='Líquidos 5L' ? '5L' : (p.categoria==='Líquidos 1L' ? '1L' : 'U');
  const variantes = code => Store.get().productos.filter(x=>(x.codigo||'')===code && x.activo!==false);
  function nombreBase(p){ return p.nombre.replace(/\s*(1|5|10)\s*(Lt|Lts|L)\b\.?\s*$/i,'').trim(); }
  function prod(id){ return Store.get().productos.find(x=>x.id===id)||(Store.get().promociones||[]).find(x=>x.id===id); }
  const norm = s => (s||'').toString().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  // Icono por tipo de producto para la foto demo (si el producto no tiene URL de imagen).
  const EMOJIS = [
    [/cloro|lavandina|blanqueador|alcohol|desinfect|desodorante|aerosol|lysoform|poett|ayudin|cif/i,'🧪'],
    [/papel|rollo|servilleta|bobina|tissue/i,'🧻'],
    [/esponja|virulana|acero|rejilla|paño|trapo|franela|mopa|microfibra/i,'🧽'],
    [/escob|cepillo|secador|pala|lampazo|plumero|sopapa|barre|pasar|mata mosca|cabo/i,'🧹'],
    [/balde|cesto|canasta|fuenton|palangana|bolsa/i,'🪣'],
    [/guante/i,'🧤'],
    [/jabon|jabón/i,'🧼'],
    [/suavizante|perfume|brillo|cera/i,'✨'],
    [/vidrio|ventana|cortina|barral/i,'🪟'],
    [/detergente|desengrasante|quitamancha|quitasarro|limpiador|limpia/i,'🧴'],
    [/insect|derribante|mosca/i,'🪳'],
    [/destapa|cañer|soda/i,'🚿'],
    [/percarbonato|oxi/i,'🫧']
  ];
  function placeholder(p){
    const emoji = (EMOJIS.find(([re])=>re.test(p.nombre||''))||[null,'🫧'])[1];
    const bg = (typeof ICONOS!=='undefined' && ICONOS[p.categoria]) || '#F7F6F3';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><rect width="240" height="240" fill="${bg}"/><text x="120" y="140" font-size="108" text-anchor="middle" dominant-baseline="middle">${emoji}</text></svg>`;
    return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
  }
  // Un lector USB escribe el código en pocos milisegundos: redibujar el catálogo
  // completo en cada tecla bloqueaba la caja varios segundos. Se dibuja una sola
  // vez al terminar la ráfaga; las sugerencias siguen siendo inmediatas.
  let tCatalogo = 0;
  function renderCatalogoDiferido(q){
    clearTimeout(tCatalogo);
    tCatalogo = setTimeout(()=>{ tCatalogo = 0; renderCatalogo(q); }, 120);
  }
  function renderCatalogoAhora(q){
    clearTimeout(tCatalogo); tCatalogo = 0;
    renderCatalogo(q);
  }
  function renderCatalogo(q){
    const box = $('catalogo'); if(!box) return;
    const f = norm(q);
    const db = Store.get();
    const list = (catalogoTipo==='promos' ? (db.promociones||[]).map(p=>({...p,tipo:'promo'})) : db.productos).filter(p => p.activo!==false && (!f || norm(p.nombre+' '+(p.codigo||'')+' '+(p.categoria||'')+' '+(p.presentacion||'')).includes(f)));
    // Precio y disponible de todo el catálogo en una sola consulta: antes eran
    // dos consultas por tarjeta y cada una recargaba el negocio completo.
    let venta = {};
    try{ venta = Store.catalogoVenta($('f-cliente')?.value || null) || {}; }catch{ venta = {}; }
    const count = $('catalogo-count');
    if(count) count.textContent = f ? `${list.length} resultado${list.length===1?'':'s'}` : `${list.length} productos`;
    box.innerHTML='';
    if(!list.length){ box.innerHTML='<p class="hint catalogo-empty">Nada coincide con la búsqueda.</p>'; return; }
    list.forEach(p=>{
      const card = document.createElement('button'); card.type='button'; card.className='prod-card';
      const info = venta[p.id];
      const disp = info ? info.disponible : disponible(p);
      if(disp<=0) card.classList.add('sin-stock');
      else if(disp<=5) card.classList.add('bajo-stock');
      card.disabled = disp<=0 && (!es5(p)||disponible(p,false)<=0);
      const img = document.createElement('img'); img.loading='lazy'; img.alt = p.nombre;
      img.src = p.foto || p.img || (p.tipo==='promo'?db.productos.find(x=>x.id===p.items?.[0]?.id)?.foto:null) || placeholder(p);
      img.onerror = ()=>{ img.onerror=null; img.src = placeholder(p); };
      const body = document.createElement('div'); body.className='pc-body';
      const nm = document.createElement('span'); nm.className='pc-name'; nm.textContent = p.nombre;
      const meta = document.createElement('span'); meta.className='pc-meta';
      const cod = document.createElement('span'); cod.textContent = p.codigo||'—';
      const price = document.createElement('span'); price.className='pc-price'; price.textContent = '$'+(info?info.precio:precio(p));
      meta.appendChild(cod); meta.appendChild(price);
      const st = document.createElement('span'); st.className='pc-stock';
      st.textContent = disp>0 ? 'Stock: '+disp : 'Sin stock';
      body.appendChild(nm); body.appendChild(meta); body.appendChild(st);
      card.appendChild(img); card.appendChild(body);
      card.onclick = ()=>{let env=incluir(p);if(es5(p)&&env&&disponible(p)<=0){if(!confirm('No hay '+nombreEnvase(p)+'s disponibles. ¿Agregar sólo el líquido, sin '+nombreEnvase(p)+'?'))return;env=false;}agregar(p,env); flash('Agregado: '+p.nombre+' ('+pres(p)+')'); };
      if(es5(p)&&p.tipo!=='promo'){
        const offer=document.createElement('div');offer.className='prod-card-option';
        const sin=document.createElement('button');sin.type='button';sin.className='sin-bidon';sin.textContent='Sin '+nombreEnvase(p)+' · $'+precio(p,false);sin.disabled=disponible(p,false)<=0;sin.onclick=()=>{agregar(p,false);};offer.appendChild(card);offer.appendChild(sin);box.appendChild(offer);
      }else box.appendChild(card);
    });
  }
  function sugerencias(q){
    const box = $('sugerencias'); if(!box) return;
    const f = norm(q).trim();
    if(!f){ cerrarSugerencias(); return; }
    const db = Store.get();
    const seen = new Set(); const out = [];
    db.productos
      .filter(p => p.activo!==false && norm(p.nombre+' '+(p.codigo||'')+' '+(p.categoria||'')+' '+(p.presentacion||'')).includes(f))
      .forEach(p=>{ if(seen.has(p.codigo) || out.length>=8) return; seen.add(p.codigo); out.push(p); });
    box.innerHTML='';
    if(!out.length){ cerrarSugerencias(); return; }
    out.forEach(p=>{
      const vars = variantes(p.codigo).sort((a,b)=>pres(a).localeCompare(pres(b)));
      const row = document.createElement('div'); row.className='sug';
      const info = document.createElement('div'); info.className='sug-info';
      info.innerHTML = `<b>${nombreBase(vars[0])}</b><small>${p.codigo||''} · ${vars.map(v=>pres(v)+':'+disponible(v)).join(' / ')}</small>`;
      row.appendChild(info);
      vars.forEach(v=>{
        const b = document.createElement('button'); b.className='sug-btn';
        b.textContent = (vars.length>1 ? pres(v)+' · ' : '') + (disponible(v)>0 ? '$'+precio(v) : 'Sin stock');
        b.disabled = disponible(v)<=0;
        b.onmousedown = e=>e.preventDefault();
        b.onclick = ()=>{ agregar(v); cerrarSugerencias(); const s=$('scan'); if(s){ s.value=''; s.focus(); } renderCatalogo(''); };
        row.appendChild(b);
      });
      box.appendChild(row);
    });
    box._items = [...box.querySelectorAll('button:not([disabled])')];
    box.hidden = false;
  }
  function cerrarSugerencias(){ const box=$('sugerencias'); if(!box) return; box.hidden=true; box._items=[]; }
  function primerSugerencia(){ const box=$('sugerencias'); const it = box && box._items && box._items[0]; if(it){ it.click(); return true; } return false; }
  function agregar(p,env=incluir(p)){
    if(ticketBloqueado)return;
    const linea={id:p.id,nombre:p.nombre,precio:precio(p,env),cant:1,pres:p.tipo==='promo'?'Promo':pres(p),codigo:p.codigo,...(p.tipo==='promo'?{tipo:'promo'}:{incluirEnvase:env})};
    if(!alcanza([...carrito,linea]))return;
    const it=carrito.find(x=>x.id===p.id && x.incluirEnvase===linea.incluirEnvase);
    if(it)it.cant++;else carrito.push(linea);
    optimizar(false);
    renderCarrito();
  }
  function cambiarEnvase(it,env){
    if(ticketBloqueado)return false;
    const other=carrito.find(x=>x!==it&&x.id===it.id&&x.incluirEnvase===env);
    const revised=carrito.filter(x=>x!==it&&x!==other);
    revised.push({...it,incluirEnvase:env,precio:precio(prod(it.id),env),cant:it.cant+(other?.cant||0)});
    if(!alcanza(revised))return false;
    carrito=revised;renderCarrito();return true;
  }
  // Si se juntan 5 litros sueltos del mismo código y hay bidón con stock,
  // se convierte solo y avisa el ahorro. Standard de venta fraccionada.
  function optimizar(silencioso){
    const db = Store.get();
    if(carrito.some(i=>db.productos.find(p=>p.id===i.id)?.envaseId))return 0;
    let ahorro = 0; const avisos = [];
    const bases = [...new Set(carrito.map(i=>i.codigo).filter(Boolean))];
    bases.forEach(code=>{
      const v1 = db.productos.find(p=>p.codigo===code && p.categoria==='Líquidos 1L' && p.activo!==false);
      const v5 = db.productos.find(p=>p.codigo===code && p.categoria==='Líquidos 5L' && p.activo!==false);
      if(!v1 || !v5 || (v1.adicionales||[]).length || (v5.adicionales||[]).length) return;
      const lin1 = carrito.filter(i=>i.id===v1.id);
      const tot1 = lin1.reduce((a,i)=>a+i.cant,0);
      if(tot1 < 5) return;
      const bid = Math.floor(tot1/5), resto = tot1%5;
      if(v5.stock < bid + carrito.filter(i=>i.id===v5.id).reduce((n,i)=>n+i.cant,0)) return;
      const unitario1=lin1[0].precio, unitario5=carrito.find(i=>i.id===v5.id)?.precio??precio(v5);
      const antes = lin1.reduce((total,i)=>total+i.cant*i.precio,0), ahora = bid*unitario5 + resto*unitario1;
      if(ahora >= antes) return;
      carrito = carrito.filter(i=>i.id!==v1.id);
      if(resto>0) carrito.push({id:v1.id, nombre:v1.nombre, precio:unitario1, cant:resto, pres:'1L', codigo:code});
      const l5 = carrito.find(i=>i.id===v5.id);
      if(l5) l5.cant += bid;
      else carrito.push({id:v5.id, nombre:v5.nombre, precio:unitario5, cant:bid, pres:'5L', codigo:code});
      ahorro += antes-ahora;
      avisos.push(`${nombreBase(v1)}: ${tot1}x1L → ${bid}x5L${resto?` + ${resto}x1L`:''}`);
    });
    if(ahorro>0 && !silencioso) flash(`Se pasó a bidón 5L y ahorrás $${ahorro}. ${avisos.join(' · ')}`);
    return ahorro;
  }
  function catDe(it){
    const p = prod(it.id);
    if(p && p.categoria) return p.categoria;
    return it.pres==='1L' ? 'Líquidos 1L' : (it.pres==='5L' ? 'Líquidos 5L' : '');
  }
  function categoriaAlterna(cat){
    return cat==='Líquidos 1L' ? 'Líquidos 5L' : (cat==='Líquidos 5L' ? 'Líquidos 1L' : '');
  }
  function otraPres(it){
    const destino = categoriaAlterna(catDe(it));
    if(!destino) return null;
    const vars = variantes(it.codigo).filter(v=>v.id!==it.id);
    return vars.find(v=>v.categoria===destino) || vars[0] || null;
  }
  function renderRemitos(){
    const ventas=Store.get().ventas||[];
    const imprimible=v=>!v.archivadoEn&&!v.historica&&!v.anulada&&v.items?.length;
    const boton=$('t-print');
    const rotulo=(typeof boton.querySelector==='function'&&boton.querySelector('.btn-remito-texto'))||boton;
    rotulo.textContent=carrito.length?'Imprimir remito':'Imprimir último remito';
    boton.title=carrito.length?'Imprime el ticket actual':'Imprime el último remito registrado';
    boton.disabled=!carrito.length&&!ventas.some(imprimible);
    const venta=ultimaVentaCobrada&&ventas.find(v=>v.id===ultimaVentaCobrada.id&&imprimible(v));
    const aviso=$('cobro-confirmado');
    if(aviso){
      aviso.hidden=!venta;
      $('cobro-confirmado-total').textContent=venta?'Venta cobrada por $'+Number(venta.total).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2}):'';
    }
  }
  function renderCarrito(){
    const box = $('carrito'); box.innerHTML='';
    if(!carrito.length){ box.innerHTML='<tr class="vacio"><td colspan="4" class="hint">Sin líneas. Escaneá el primer producto.</td></tr>'; }
    carrito.forEach((it,idx)=>{
      const d = document.createElement('tr');
      const cod = document.createElement('td'); cod.className='c-cod'; cod.textContent = it.codigo||'';
      const info = document.createElement('td'); info.className='c-desc';
      info.innerHTML = `<b>${it.nombre}</b> <span class="tag info">${it.pres||''}</span><div class="hint">$${it.precio} c/u</div>`;
      if(it.tipo!=='promo' && es5(prod(it.id))){
        const label=document.createElement('label');label.className='chk';
        const check=document.createElement('input');check.type='checkbox';check.checked=it.incluirEnvase!==false;
        check.onchange=()=>{if(!cambiarEnvase(it,check.checked))check.checked=!check.checked;};label.append(check,document.createTextNode(' Incluir '+nombreEnvase(prod(it.id))));info.appendChild(label);
      }
      const qty = document.createElement('td'); qty.className='c-cant';
      const menos = document.createElement('button'); menos.textContent='−';
      menos.onclick=()=>{ it.cant--; if(it.cant<=0) carrito.splice(idx,1); renderCarrito(); };
      const n = document.createElement('b'); n.textContent = 'x'+it.cant;
      const mas = document.createElement('button'); mas.textContent='+';
      mas.onclick=()=>{if(!alcanza([...carrito,{...it,cant:1}]))return;it.cant++;renderCarrito();};
      qty.appendChild(menos); qty.appendChild(n); qty.appendChild(mas);
      const alt = it.tipo==='promo'?null:otraPres(it);
      if(alt){
        const sw = document.createElement('button'); sw.textContent='→ '+pres(alt); sw.title='Cambiar a '+pres(alt); sw.setAttribute('aria-label','Cambiar a presentación '+pres(alt));
        sw.onclick=()=>{
          const enCarro = carrito.filter(x=>x.id===alt.id).reduce((a,i)=>a+i.cant,0);
          if(enCarro+it.cant > disponible(alt)){ alert('Sin stock en '+pres(alt)); return; }
          if(!alcanza([...carrito.filter(x=>x!==it),{id:alt.id,cant:it.cant,incluirEnvase:incluir(alt)}]))return;
          const ex = carrito.find(x=>x.id===alt.id && x.incluirEnvase===incluir(alt));
          if(ex){ ex.cant += it.cant; carrito.splice(idx,1); }
          else { it.id=alt.id; it.nombre=alt.nombre; it.incluirEnvase=incluir(alt);it.precio=precio(alt); it.pres=pres(alt); }
          optimizar(false); renderCarrito();
        };
        qty.appendChild(sw);
      }
      const tot = document.createElement('td'); tot.className='c-total'; tot.textContent = '$'+(it.precio*it.cant);
      d.appendChild(cod); d.appendChild(info); d.appendChild(qty); d.appendChild(tot); box.appendChild(d);
    });
    const importes=Store.totalesCobro(carrito,$('pago').value,opcionesCobro());
    if($('bonificacion-pct')){try{$('bonificacion-pct').textContent=String(Store.ajustes().bonificacion).replace('.',',')+'%';}catch(e){}}
    $('total').textContent = importes.total.toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2});
    if($('mobile-total'))$('mobile-total').textContent=$('total').textContent;
    if($('bonificacion-detalle')){ $('bonificacion-detalle').hidden=false; $('bonificacion-detalle').textContent='Subtotal: $'+importes.subtotal.toLocaleString('es-AR')+' · Bonificación: −$'+importes.descuento.toLocaleString('es-AR'); }
    const n = carrito.reduce((a,i)=>a+i.cant,0);
    $('nitems').textContent = n + (n===1?' ítem':' ítems');
    renderRemitos();
    const sc = box.closest('.ticket-scroll'); if(sc) sc.scrollTop = sc.scrollHeight;
  }
  function esCumpleHoy(nac){
    if(!nac) return false;
    const p=String(nac).split('-').map(Number),h=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/Argentina/Cordoba',month:'numeric',day:'numeric'}).formatToParts(new Date()).map(x=>[x.type,x.value]));return p[1]===Number(h.month)&&p[2]===Number(h.day);
  }
  function renderClientes(){
    const db = Store.get();
    const selected=$('f-cliente').value;
    const activos=db.clientes.filter(c=>!c.archivadoEn);
    $('f-cliente').innerHTML = activos.map(c=>{
      const ref = (c.ref || c.extra) ? ' · '+(c.ref || c.extra) : '';
      const cumple = esCumpleHoy(c.nac) ? ' 🎂' : '';
      return `<option value="${c.id}">${c.nombre}${ref}${cumple}</option>`;
    }).join('');
    if(activos.some(c=>c.id===selected)) $('f-cliente').value=selected;
    clienteAnterior=$('f-cliente').value;
  }
  function renderMovimientos(){
    const value=id=>$(id)?.value||'';
    const fecha=m=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Argentina/Cordoba'}).format(new Date(m.fecha));
    const list=Store.get().movimientos.filter(m=>(!m.archivadoEn||$('mov-archivados')?.checked)&&(!value('mov-desde')||fecha(m)>=value('mov-desde'))&&(!value('mov-hasta')||fecha(m)<=value('mov-hasta'))&&(!value('mov-tipo')||(value('mov-tipo')==='retiro-socio'?m.categoria==='retiro-socio':m.tipo===value('mov-tipo')))&&(!value('mov-medio')||m.medio===value('mov-medio'))&&norm(m.concepto).includes(norm(value('mov-concepto'))));
    const ingresos=list.filter(m=>m.tipo==='ingreso').reduce((n,m)=>n+Number(m.monto),0),egresos=list.filter(m=>m.tipo==='egreso').reduce((n,m)=>n+Number(m.monto),0);
    if($('mov-totales'))$('mov-totales').textContent=`Ingresos: $${ingresos.toLocaleString('es-AR')} · Egresos: $${egresos.toLocaleString('es-AR')} · Saldo neto: $${(ingresos-egresos).toLocaleString('es-AR')}`;
    const pages=Math.max(1,Math.ceil(list.length/30));movPagina=Math.min(movPagina,pages-1);
    const box=$('movimientos');box.innerHTML='';
    if(!list.length)box.textContent='Sin movimientos para estos filtros.';
    list.slice(movPagina*30,(movPagina+1)*30).forEach(m=>{
      const row=document.createElement('div');row.className='venta movimiento '+m.tipo;
      const check=document.createElement('input');check.type='checkbox';check.checked=!!m.conciliado;check.disabled=!!m.archivadoEn;check.title='Conciliado MP/Banco';check.onchange=async()=>{try{await Store.conciliar(m.id,check.checked);Reportes.render();}catch(e){check.checked=!!m.conciliado;alert(e.message);}};
      const text=document.createElement('span');text.textContent=` ${m.tipo==='ingreso'?'+':'−'}$${Number(m.monto).toLocaleString('es-AR')} · ${m.categoria==='retiro-socio'?'Retiro de socio':m.tipo} · ${m.medio} · ${m.concepto}${m.archivadoEn?' · Archivado':''} · ${new Date(m.fecha).toLocaleString('es-AR',{timeZone:'America/Argentina/Cordoba'})}`;row.append(check,text);box.appendChild(row);
    });
    if($('mov-pagina'))$('mov-pagina').textContent=`Página ${movPagina+1} de ${pages} · ${list.length} movimientos`;
    if($('mov-prev'))$('mov-prev').disabled=movPagina===0;if($('mov-next'))$('mov-next').disabled=movPagina>=pages-1;
  }
  function flash(msg){
    const box = $('scan-flash'); if(!box) return;
    box.innerHTML = `<div class="flash">${msg}</div>`;
    clearTimeout(flash._t); flash._t = setTimeout(()=>{ box.innerHTML=''; }, 2600);
  }
  // El código interno es el mismo en 1L y 5L: el escáner suma la presentación
  // de 1L por defecto (venta suelta) y en el ticket se puede cambiar a 5L.
  function scanAgregar(codigo){
    if(ticketBloqueado)return false;
    const code = (codigo||'').trim(); if(!code) return false;
    const vars = variantes(code);
    if(!vars.length) return false;
    const p = vars.find(v=>v.categoria==='Líquidos 1L') || vars[0];
    agregar(p);
    flash(`Agregado: ${p.nombre} (${pres(p)})`);
    if(typeof Beep!=='undefined')Beep.ok();
    return true;
  }
  function init(){
    ['mov-desde','mov-hasta','mov-tipo','mov-medio','mov-concepto','mov-archivados'].forEach(id=>{if($(id))$(id).oninput=()=>{movPagina=0;renderMovimientos();};});
    if($('mov-prev'))$('mov-prev').onclick=()=>{movPagina--;renderMovimientos();};if($('mov-next'))$('mov-next').onclick=()=>{movPagina++;renderMovimientos();};
    renderCarrito(); renderClientes(); renderMovimientos(); renderCatalogo('');
    const scan = $('scan');
    $('f-cliente').addEventListener('change',()=>{
      const select=$('f-cliente');
      if(ticketBloqueado || (carrito.length && !confirm('¿Cambiar cliente y recalcular el ticket con su lista de precios?'))){select.value=clienteAnterior;return;}
      clienteAnterior=select.value;
      carrito.forEach(item=>{ const p=prod(item.id); if(p) item.precio=precio(p,item.incluirEnvase!==false); });
      optimizar(true); renderCarrito(); cerrarSugerencias(); renderCatalogo(scan.value);
    });
    const intentar = v => {
      if(ticketBloqueado)return;
      const code = (v||'').trim(); if(!code) return;
      if(scanAgregar(code)){ cerrarSugerencias(); scan.value=''; scan.focus(); renderCatalogoAhora(''); return; }
      if(primerSugerencia()) return;
      flash(`Código no encontrado: ${code}`); if(typeof Beep!=='undefined')Beep.err(); scan.select();
    };
    scan.addEventListener('input', ()=>{ sugerencias(scan.value); renderCatalogoDiferido(scan.value); });
    scan.addEventListener('keydown', e=>{
      if(e.key==='Enter'){ e.preventDefault(); intentar(scan.value); }
      else if(e.key==='Escape'){ cerrarSugerencias(); scan.value=''; renderCatalogo(''); }
    });
    document.addEventListener('click', e=>{ if(!e.target.closest('.scan-wrap')) cerrarSugerencias(); });
    document.getElementById('pos-left').addEventListener('click', e=>{
      if(e.target.tagName!=='INPUT' && e.target.tagName!=='SELECT' && e.target.tagName!=='BUTTON') scan.focus();
    });
    setTimeout(()=>scan.focus(), 300);
    if(typeof ScanCam!=='undefined') ScanCam.init('scan', code=>{ scan.value=code; intentar(code); });
    $('vaciar').onclick = ()=>{ carrito=[]; renderCarrito(); scan.focus(); };
    $('t-print').onclick = ()=>{
      if(typeof Remito==='undefined'){alert('La impresión está cargando. Volvé a intentarlo en un momento.');return;}
      Remito.imprimir(Store.get(),carrito,$('f-cliente').value,$('pago').value,opcionesCobro());
    };
    $('t-print-confirmado').onclick=()=>{
      if(typeof Remito==='undefined'){alert('La impresión está cargando. Volvé a intentarlo en un momento.');return;}
      if(ultimaVentaCobrada)Remito.imprimirVenta(Store.get(),ultimaVentaCobrada.id);
    };
    $('pago').onchange=()=>{const check=$('bonificacion');if(check){check.disabled=!['efectivo','banco'].includes($('pago').value);if(check.disabled)check.checked=false;}renderCarrito();};
    if($('bonificacion'))$('bonificacion').onchange=renderCarrito;
    ['productos','promos'].forEach(tipo=>{const tab=$('tab-'+tipo);if(tab)tab.onclick=()=>{catalogoTipo=tipo;['productos','promos'].forEach(t=>$('tab-'+t).setAttribute('aria-selected',String(t===tipo)));renderCatalogo(scan.value);};});
    $('cobrar').onclick = async ()=>{
      if(!carrito.length){ alert('Carrito vacío'); return; }
      const button=$('cobrar'); if(button.disabled)return;
      const revisados=carrito.map(i=>{const p=prod(i.id);return {...i,precio:p?precio(p,i.incluirEnvase!==false):i.precio};});
      if(revisados.some((i,n)=>Math.abs(i.precio-carrito[n].precio)>.005)){carrito=revisados;renderCarrito();alert('Cambiaron los precios. Revisá el ticket actualizado antes de cobrar.');return;}
      const items=carrito.map(i=>({...i})); button.disabled=true;bloquearTicket(true);
      try{
        const venta = await Store.cobrar(items, $('pago').value, $('f-cliente').value,{...opcionesCobro(),devolverVenta:true});
        confirmarRecuperacion(items,venta);
        if(!venta?.id)alert('Venta cobrada: $'+venta);
        scan.focus();
        Stock.render(); renderMovimientos(); Reportes.render();
      }catch(e){ alert(e.message); }
      finally{button.disabled=false;if(typeof OnlineBusiness==='undefined'||!OnlineBusiness.hasPending())bloquearTicket(false);}
    };
    $('m-agregar').onclick = async ()=>{
      try{
        const monto = Number($('m-monto').value);
        if(!($('m-concepto').value.trim()) || !(monto>0)){ alert('Concepto y monto'); return; }
        await Store.addMovimiento({tipo:$('m-tipo').value==='retiro-socio'?'egreso':$('m-tipo').value, ...($('m-tipo').value==='retiro-socio'?{categoria:'retiro-socio'}:{}), medio:$('m-medio').value, concepto:$('m-concepto').value.trim(), monto,...($('m-fecha')?.value?{fecha:new Date($('m-fecha').value).toISOString()}:{})});
        $('m-concepto').value=''; $('m-monto').value='';
        renderMovimientos(); Reportes.render();
      }catch(e){ alert(e.message); }
    };
    $('linkmp').onclick = async ()=>{
      if(!carrito.length){ alert('Armá el ticket primero'); return; }
      if(!Store.turnoAbierto()){ alert('Abrí la caja primero.'); return; }
      if($('pago').value!=='mercadopago'||$('bonificacion')?.checked){$('pago').value='mercadopago';$('pago').onchange();alert('Mercado Pago cobra el importe completo, sin bonificación. Revisá el total y volvé a elegir Link de pago para generar el enlace.');return;}
      const items=carrito.map(i=>({...i}));
      const btn=$('linkmp');btn.disabled=true;btn.textContent='Generando…';bloquearTicket(true);
      // Freeze the ticket while its immutable payment snapshot is created.
      const controls=[...document.querySelectorAll('#pos-left button, #pos-left input, #pos-left select, #pos-right button, #pos-right input, #pos-right select')];
      const previous=controls.map(el=>el.disabled);controls.forEach(el=>el.disabled=true);
      try{
        const order=await Pagos.crearLink({items,clienteId:$('f-cliente').value});
        carrito=[];renderCarrito();
        const out=$('linkmp-out');out.replaceChildren();
        const text=document.createElement('p');text.textContent='Enlace generado por $'+order.total+'. El cobro está pendiente. Verificá el pago y registrá la venta en “Cobros de Mercado Pago”.';
        const a=document.createElement('a');a.href=order.init_point;a.textContent='Abrir enlace de pago';a.target='_blank';a.rel='noopener noreferrer';out.append(text,a);
      }catch(e){alert('No se pudo generar: '+e.message);}
      finally{controls.forEach((el,i)=>el.disabled=previous[i]);btn.disabled=false;btn.textContent='Generar link de pago';bloquearTicket(false);}
    };
  }
  function confirmarRecuperacion(items,venta){
    if(venta?.id){ultimaVentaCobrada=venta;renderRemitos();}
    if(JSON.stringify(carrito)!==JSON.stringify(items)) return false;
    carrito=[]; if($('bonificacion'))$('bonificacion').checked=false;renderCarrito(); return true;
  }
  return {init, confirmarRecuperacion, bloquearTicket, refresh:()=>{renderCarrito(); renderClientes(); renderMovimientos(); renderCatalogo($('scan')?$('scan').value:''); if(typeof Turnos!=='undefined') Turnos.status();if(typeof Cumple!=='undefined')Cumple.render();}};
})();
