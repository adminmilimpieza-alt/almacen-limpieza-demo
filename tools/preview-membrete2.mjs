// Vista previa v2: membrete del cliente dentro del remito A5 (sin duplicar datos).
import {readFileSync, writeFileSync} from 'node:fs';

const css = readFileSync(new URL('../css/remito.css', import.meta.url), 'utf8');

const items = [
  {n:'LAVANDINA CONCENTRADA 5 Lts', c:2, p:5025, extra:' · 5 L'},
  {n:'DETERGENTE LIMÓN 1 Lt', c:3, p:1575, extra:''},
  {n:'LIMPIAVIDRIOS 500 ml', c:1, p:1166, extra:''},
  {n:'TRAPO DE PISO DE ALGODÓN', c:12, p:850, extra:''},
  {n:'ESCOBA DE CERDA', c:2, p:3200, extra:''},
  {n:'JABÓN LÍQUIDO PARA MANOS 5 Lts', c:1, p:6890, extra:' · Recarga'}
];
const money = v => Number(v).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2});
const filas = items.map(i=>`<tr><td class="remito-cantidad">${i.c}</td><td class="remito-descripcion">${i.n+i.extra}</td><td class="remito-importe">${money(i.p)}</td><td class="remito-importe">${money(i.p*i.c)}</td></tr>`).join('');

const cliente = `<div class="remito-cliente">
 <div><span>Señor/es</span><strong>Supermercado La Esquina SRL</strong><small>Responsable Inscripto</small></div>
 <div><span>Domicilio</span><strong>Av. Colón 1234, Villa María</strong></div>
 <div><span>Teléfono</span><strong>353 400-0000</strong></div>
 <div><span>CUIT / DNI</span><strong>30-71234567-8</strong></div></div>`;

const tabla = `<table class="remito-detalle"><colgroup><col style="width:11%"><col style="width:53%"><col style="width:18%"><col style="width:18%"></colgroup>
 <thead><tr><th>Cant.</th><th>Descripción</th><th>P. unitario</th><th>Importe</th></tr></thead><tbody>${filas}</tbody></table>`;

const pie = `<div class="remito-bottom"><div class="remito-pie">
 <div class="remito-firmas"><div><span>Recibí conforme</span><small>Firma y aclaración</small></div><div><span>Entregado por</span><small>Firma y aclaración</small></div></div>
 <div class="remito-totales"><div><span>Subtotal</span><strong>$ 34.079,00</strong></div><div><span>Bonificación 10%</span><strong>− $ 3.407,90</strong></div><div class="remito-total"><span>TOTAL</span><strong>$ 30.671,10</strong></div></div></div>
 <div class="remito-legal">DOCUMENTO NO VÁLIDO COMO FACTURA · MI LIMPIEZA · Remito Nº 0001-00000042</div></div>`;

const caja = () => `<div class="remito-comprobante"><div class="remito-comprobante-titulo">REMITO</div><div class="remito-comprobante-num">Nº 0001-00000042</div>
 <dl><div><dt>Fecha:</dt><dd>1/12/2026</dd></div><div><dt>Hora:</dt><dd>10:20</dd></div><div class="remito-hoja-num"><dt>Hoja:</dt><dd>1 de 1</dd></div></dl></div>`;

const hoja = (variante, cabecera) => `<div class="remito-hoja v-${variante}">${cabecera}${cliente}${tabla}${pie}</div>`;

const A = hoja('a', `<img class="membrete full" src="membrete-prueba.jpg" alt=""><div class="fila-num">${caja()}</div>`);
const B = hoja('b', `<div class="fila-cabecera"><img class="membrete chico" src="membrete-prueba.jpg" alt="">${caja()}</div>`);
const C = hoja('c', `<div class="fondo"><img class="membrete tenue" src="membrete-prueba.jpg" alt=""></div><div class="fila-num">${caja()}</div>`);

const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Remito A5 con membrete</title>
<style>
${css}
/* --- membrete --- */
.membrete{display:block;height:auto}
.remito-hoja.v-a .membrete.full{width:198mm;margin:0 0 1mm}
.remito-hoja.v-a .fila-num{display:flex;justify-content:flex-end;margin-bottom:1.5mm}
.remito-hoja.v-b .fila-cabecera{display:flex;align-items:center;gap:3mm;margin-bottom:1.5mm}
.remito-hoja.v-b .membrete.chico{width:118mm}
.remito-hoja.v-b .remito-comprobante{flex:0 0 74mm}
.remito-hoja.v-c{position:relative}
.remito-hoja.v-c .fondo{position:absolute;inset:0;overflow:hidden}
.remito-hoja.v-c .membrete.tenue{width:198mm;height:135mm;object-fit:cover;opacity:.18}
.remito-hoja.v-c>*:not(.fondo){position:relative;z-index:1}
.remito-hoja.v-c .fila-num{display:flex;justify-content:flex-end;margin-bottom:1.5mm}
/* --- presentación --- */
body{margin:0;padding:6mm;background:#e9e9e9;font:12px Arial,Helvetica,sans-serif}
#remito-print{display:block!important}
.muestra{margin:0 auto 10mm;max-width:210mm}
.muestra-titulo{background:#22306b;color:#fff;font-weight:bold;padding:6px 10px;border-radius:4px 4px 0 0}
.remito-hoja{box-shadow:0 2mm 6mm rgba(0,0,0,.25);background:#fff;margin:0 auto;overflow:hidden}
@media print{@page{size:210mm 148mm;margin:0}body{background:#fff;padding:0}.muestra-titulo{display:none}.remito-hoja{box-shadow:none}}
</style></head><body><section id="remito-print">
<div class="muestra"><div class="muestra-titulo">A · Membrete completo arriba (198 × 51 mm) + caja del número debajo</div>${A}</div>
<div class="muestra"><div class="muestra-titulo">B · Membrete reducido a la izquierda (118 mm) + caja del número al lado</div>${B}</div>
<div class="muestra"><div class="muestra-titulo">C · Membrete de fondo, atenuado, con todo el contenido encima</div>${C}</div>
</section></body></html>`;

writeFileSync(new URL('../remito-membrete.html', import.meta.url), html);
console.log('remito-membrete.html regenerado');
