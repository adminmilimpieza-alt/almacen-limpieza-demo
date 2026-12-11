// config.js — pestaña Configuración: ajustes generales que valen para toda la app.
// Se guardan en el negocio online (guardaAjustes) y los lee Store.ajustes().
const Config = (() => {
  const $ = id => document.getElementById(id);
  const DEF = {costoFinanciero:10, bonificacion:10, redondeo:0, margen:null};

  function leer(){
    try{
      const a = (typeof Store!=='undefined' && Store.ajustes) ? Store.ajustes() : null;
      return {...DEF, ...(a||{})};
    }catch{ return {...DEF}; }
  }

  function pintar(){
    if(!$('cfg-financiero')) return;
    const a = leer();
    $('cfg-financiero').value = a.costoFinanciero;
    $('cfg-bonificacion').value = a.bonificacion;
    $('cfg-redondeo').value = String(a.redondeo ?? 0);
    $('cfg-margen').value = a.margen == null ? '' : a.margen;
  }

  async function guardar(){
    const estado = $('cfg-estado');
    if(estado) estado.textContent = 'Guardando…';
    try{
      await Store.guardarAjustes({
        costoFinanciero: $('cfg-financiero').value,
        bonificacion: $('cfg-bonificacion').value,
        redondeo: Number($('cfg-redondeo').value),
        margen: $('cfg-margen').value
      });
      pintar();
      if(estado) estado.textContent = 'Guardado.';
      if(typeof Stock!=='undefined' && Stock.actualizarAjustes) Stock.actualizarAjustes();
      setTimeout(()=>{ if(estado && estado.textContent==='Guardado.') estado.textContent=''; }, 4000);
    }catch(error){
      if(estado) estado.textContent = error.message;
    }
  }

  function render(){ pintar(); }

  function init(){
    if(!$('cfg-guardar')) return;
    $('cfg-guardar').onclick = guardar;
    if($('cfg-remito-ir')) $('cfg-remito-ir').onclick = () => {
      const boton = document.querySelector('.main-nav [data-go="mod-respaldo"]');
      if(boton) boton.click();
    };
    pintar();
  }

  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  return {init, render, guardar};
})();
