// Genera una vista previa del remito con datos de ejemplo, para revisar la estética.
import {readFileSync, writeFileSync} from 'node:fs';
import {htmlRemito} from '../js/remito.mjs';

const css = readFileSync(new URL('../css/remito.css', import.meta.url), 'utf8');
const cfg = {empresa:{
  razonSocial:'Mi Limpieza', cuit:'', domicilio:'Buenos Aires 770',
  localidad:'Villa María, Córdoba', telefono:'353 409 8633', instagram:'@milimpieza',
  email:'ventas@milimpieza.com.ar', inicioActividades:'01/03/2019'}};

const remito = {
  fecha:'2026-12-01T13:20:00.000Z',
  cliente:{nombre:'Supermercado La Esquina SRL', extra:'Av. Colón 1234, Villa María', tel:'353 400-0000', documento:'30-71234567-8', condicionIva:'Responsable Inscripto'},
  items:[
    {nombre:'LAVANDINA CONCENTRADA 5 Lts', cant:2, precio:5025, pres:'5 L'},
    {nombre:'DETERGENTE LIMÓN 1 Lt', cant:3, precio:1575},
    {nombre:'LIMPIAVIDRIOS 500 ml', cant:1, precio:1166},
    {nombre:'TRAPO DE PISO DE ALGODÓN', cant:12, precio:850},
    {nombre:'ESCOBA DE CERDA', cant:2, precio:3200},
    {nombre:'JABÓN LÍQUIDO PARA MANOS 5 Lts', cant:1, precio:6890, incluirEnvase:false, pres:'5 L'}
  ],
  subtotal:34079, descuento:3407.9, descuentoPorcentaje:10, total:30671.1
};

const consumidorFinal = {...remito, cliente:{nombre:'Mostrador', extra:''}};
const hojas = htmlRemito(remito,12,cfg,'0001-00000042') + htmlRemito(consumidorFinal,12,cfg,'0001-00000043');

const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Remito A5 — vista previa</title>
<style>
${css}
/* Vista previa: la hoja se muestra tal cual sale impresa. */
#remito-print{display:block!important;margin:0 auto}
body{margin:0;padding:0;background:#e9e9e9}
.remito-hoja{box-shadow:0 2mm 6mm rgba(0,0,0,.25);background:#fff;margin-bottom:4mm}
@media print{@page{size:210mm 148mm;margin:0}body{background:#fff}.remito-hoja{box-shadow:none;margin:0}}
</style></head><body><section id="remito-print">${hojas}</section></body></html>`;

writeFileSync(new URL('../remito-preview.html', import.meta.url), html);
console.log('remito-preview.html generado');
