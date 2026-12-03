// remito-config.js — datos del negocio y numeración del remito.
// Vive en el negocio online: el correlativo es uno solo para todos los equipos.
const RemitoConfig = (() => {
  const $ = id => document.getElementById(id);
  const campos = {razonSocial:'rm-razon', cuit:'rm-cuit', domicilio:'rm-domicilio', localidad:'rm-localidad', telefono:'rm-telefono', instagram:'rm-instagram', email:'rm-email', inicioActividades:'rm-inicio'};

  function render(){
    if(!$('rm-razon')) return;
    let cfg = {empresa:{}, puntoVenta:'0001', proximo:1};
    try{ cfg = (typeof Store!=='undefined' && Store.remitoConfig) ? Store.remitoConfig() : cfg; }catch{ /* sin sesión */ }
    const e = cfg.empresa || {};
    for(const [campo,id] of Object.entries(campos)){ if($(id)) $(id).value = e[campo] || ''; }
    if($('rm-punto')) $('rm-punto').value = cfg.puntoVenta || '0001';
    if($('rm-proximo')) $('rm-proximo').value = cfg.proximo || 1;
    const punto = cfg.puntoVenta || '0001', proximo = Number(cfg.proximo) || 1;
    const estado = $('rm-estado');
    if(estado && !estado.textContent)
      estado.textContent = 'Próximo remito: ' + punto + '-' + String(proximo).padStart(8,'0') + '.';
  }

  async function guardar(){
    const estado = $('rm-estado');
    if(!String($('rm-razon').value||'').trim()){ if(estado) estado.textContent = 'Escribí la razón social antes de guardar.'; return; }
    const empresa = {};
    for(const [campo,id] of Object.entries(campos)) empresa[campo] = String($(id)?.value||'').trim();
    const puntoVenta = String($('rm-punto').value||'').replace(/\D/g,'').slice(-4).padStart(4,'0') || '0001';
    const proximo = Math.max(1, Math.floor(Number($('rm-proximo').value)||1));
    try{
      await Store.configurarRemito({empresa, puntoVenta, proximo});
      if(estado) estado.textContent = 'Guardado. Próximo remito: ' + puntoVenta + '-' + String(proximo).padStart(8,'0') + '.';
      render();
    }catch(error){
      if(estado) estado.textContent = error.message;
    }
  }

  function init(){
    if(!$('rm-guardar')) return;
    $('rm-guardar').onclick = guardar;
    render();
  }

  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  return {init, render};
})();
