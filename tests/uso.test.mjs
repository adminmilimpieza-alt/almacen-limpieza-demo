import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {transactBusiness,readBusiness} from '../worker/business.mjs';
import {registrarLatido,resumenUso,handleUsage,handleHeartbeat,diaLocal,navegadorDe} from '../worker/usage.mjs';
import {sessionCookie} from '../worker/security.mjs';

const password='clave-operador-uso-pruebas';

function database(){
 const sql=new DatabaseSync(':memory:');
 sql.exec(readFileSync(new URL('../migrations/0001.sql',import.meta.url),'utf8'));
 return {
  prepare(query){const stmt=sql.prepare(query);return {args:[],bind(...args){this.args=args;return this;},async first(){return stmt.get(...this.args)||null;},async all(){return {results:stmt.all(...this.args)};},async run(){return {meta:{changes:Number(stmt.run(...this.args).changes)}};}};},
  async batch(list){sql.exec('BEGIN');try{const out=[];for(const stmt of list)out.push(await stmt.run());sql.exec('COMMIT');return out;}catch(error){sql.exec('ROLLBACK');throw error;}}
 };
}
const env=()=>({DB:database(),ADMIN_PASSWORD:password});
const cookie=async()=>'milimpieza_session='+await sessionCookie(password);

test('el latido registra un equipo y su día sin duplicar filas',async()=>{
 const e=env();
 await registrarLatido(e,{deviceId:'equipo-uno-1234',userAgent:'Mozilla/5.0 (Macintosh) Chrome/120.0 Safari/537.36',alias:'Caja mostrador'},new Date('2026-11-30T15:00:00Z'));
 await registrarLatido(e,{deviceId:'equipo-uno-1234',userAgent:'Mozilla/5.0 (Macintosh) Chrome/120.0 Safari/537.36',alias:''},new Date('2026-11-30T15:05:00Z'));
 const devices=await e.DB.prepare('SELECT * FROM usage_devices').all();
 assert.equal(devices.results.length,1);
 assert.equal(devices.results[0].alias,'Caja mostrador','el nombre no se borra con un latido sin nombre');
 assert.equal(devices.results[0].last_seen,'2026-11-30T15:05:00.000Z');
 const dias=await e.DB.prepare('SELECT * FROM usage_days').all();
 assert.equal(dias.results.length,1,'el mismo día no repite la fila');
 assert.equal(dias.results[0].day,'2026-11-30');
 assert.equal(dias.results[0].first_seen,'2026-11-30T15:00:00.000Z');
 assert.equal(dias.results[0].last_seen,'2026-11-30T15:05:00.000Z');
});

test('el día del uso se cuenta en hora de Argentina y el cambio de día abre otra fila',async()=>{
 assert.equal(diaLocal(new Date('2026-11-01T02:00:00Z')),'2026-10-31');
 const e=env();
 await registrarLatido(e,{deviceId:'equipo-dos-1234'},new Date('2026-11-01T02:00:00Z'));
 await registrarLatido(e,{deviceId:'equipo-dos-1234'},new Date('2026-11-01T12:00:00Z'));
 const dias=(await e.DB.prepare('SELECT day FROM usage_days ORDER BY day').all()).results.map(r=>r.day);
 assert.deepEqual(dias,['2026-10-31','2026-11-01']);
 assert.equal(navegadorDe('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit/605.1.15 Version/17.0 Mobile Safari/604.1'),'Safari · iPhone/iPad');
});

test('el resumen cuenta operaciones con fecha y ventas del día sin anuladas ni históricas',async()=>{
 const e=env();
 const actual=await readBusiness(e);
 const producto=actual.state.productos[0];
 await transactBusiness(e,{id:crypto.randomUUID(),revision:actual.revision,op:'toggleActivo',args:[producto.id,false]});
 const op=await e.DB.prepare('SELECT created_at FROM business_operations').first();
 assert.ok(op.created_at,'cada operación confirmada guarda su fecha');

 const hoy=new Date().toISOString();
 const venta=(id,total,extra={})=>e.DB.prepare('INSERT INTO business_records(collection,id,data,position) VALUES(?,?,?,?)').bind('ventas',id,JSON.stringify({id,fecha:hoy,total,items:[],...extra}),0).run();
 await venta('v-uso-1',1500);
 await venta('v-uso-2',2500,{anulada:true});
 await venta('v-uso-3',9000,{historica:true});

 const uso=await resumenUso(e);
 assert.ok(uso.escrituras.total>=1);
 assert.ok(uso.escrituras.hoy>=1);
 assert.ok(uso.escrituras.ultima);
 assert.equal(uso.ventas.hoy.cantidad,1,'sólo cuenta la venta operativa');
 assert.equal(uso.ventas.hoy.total,1500);
 assert.equal(uso.equipos.hoy,0,'sin latidos no hay equipos hoy');
});

test('el resumen muestra los equipos conectados y los días con actividad',async()=>{
 const e=env();
 await registrarLatido(e,{deviceId:'equipo-tres-1234',userAgent:'Mozilla/5.0 (Windows NT 10.0) Chrome/120',alias:'Depósito'});
 const uso=await resumenUso(e);
 assert.equal(uso.equipos.hoy,1);
 assert.equal(uso.equipos.total,1);
 assert.equal(uso.ahora.length,1);
 assert.equal(uso.ahora[0].alias,'Depósito');
 assert.equal(uso.ahora[0].navegador,'Chrome · Windows');
 assert.equal(uso.presencia[0].equipos,1);
});

test('la API de uso exige sesión y el latido exige mismo origen y equipo válido',async()=>{
 const e=env();
 await assert.rejects(()=>handleUsage(new Request('https://app.test/api/uso'),e),error=>error.status===401);
 const sesion=await cookie();
 const resumen=await handleUsage(new Request('https://app.test/api/uso',{headers:{Cookie:sesion}}),e);
 assert.equal(resumen.status,200);
 assert.ok((await resumen.json()).equipos);

 const latido=(headers={})=>handleHeartbeat(new Request('https://app.test/api/uso/latido',{method:'POST',body:JSON.stringify({alias:'Caja'}),headers:{Cookie:sesion,'X-Device-ID':'equipo-cuatro-1234',Origin:'https://app.test',...headers}}),e);
 assert.equal((await latido()).status,200);
 await assert.rejects(()=>latido({Origin:'https://otro.test'}),error=>error.status===403);
 await assert.rejects(()=>latido({'X-Device-ID':'corto'}),/Equipo inválido/);
 await assert.rejects(()=>handleHeartbeat(new Request('https://app.test/api/uso/latido',{method:'POST',headers:{'X-Device-ID':'equipo-cuatro-1234',Origin:'https://app.test'}}),e),error=>error.status===401);
});
