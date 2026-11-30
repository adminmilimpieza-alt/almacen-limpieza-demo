// Uso de la app: latido de equipos abiertos y resumen de actividad.
//
// No identifica personas: la app usa una sola clave de operador. Lo que se
// registra es el equipo (id aleatorio del navegador), cuándo se conectó y qué
// operaciones se confirmaron en el negocio. Sirve para responder "¿se está
// usando la app?" sin depender de los registros de Cloudflare, que duran días.
import {authenticated} from './security.mjs';

const ZONA='-3 hours'; // Argentina: el día se cuenta en hora local, no UTC.
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const texto=(value,max)=>String(value??'').replace(/[\u0000-\u001f\u007f]/g,'').trim().slice(0,max);

export function diaLocal(date){const shifted=new Date(date.getTime()-3*60*60*1000);return shifted.toISOString().slice(0,10);}

export function navegadorDe(ua){
 const texto=String(ua||'');
 const sistema=/iPhone|iPad|iPod/i.test(texto)?'iPhone/iPad':/Android/i.test(texto)?'Android':/Mac OS X|Macintosh/i.test(texto)?'macOS':/Windows/i.test(texto)?'Windows':/Linux/i.test(texto)?'Linux':'otro sistema';
 const navegador=/Edg\//i.test(texto)?'Edge':/OPR\/|Opera/i.test(texto)?'Opera':/Firefox|FxiOS/i.test(texto)?'Firefox':/Chrome|CriOS/i.test(texto)?'Chrome':/Safari/i.test(texto)?'Safari':'otro navegador';
 return `${navegador} · ${sistema}`;
}

const preparadas=new WeakSet();
export async function asegurarUso(env){
 if(preparadas.has(env.DB))return;
 await env.DB.batch([
  env.DB.prepare('CREATE TABLE IF NOT EXISTS usage_devices (device_id TEXT PRIMARY KEY,alias TEXT NOT NULL DEFAULT \'\',user_agent TEXT NOT NULL DEFAULT \'\',first_seen TEXT NOT NULL,last_seen TEXT NOT NULL)'),
  env.DB.prepare('CREATE TABLE IF NOT EXISTS usage_days (day TEXT NOT NULL,device_id TEXT NOT NULL,first_seen TEXT NOT NULL,last_seen TEXT NOT NULL,PRIMARY KEY(day,device_id))')
 ]);
 preparadas.add(env.DB);
}

export async function registrarLatido(env,{deviceId,userAgent='',alias=''}={},now=new Date()){
 const id=texto(deviceId,64);
 if(!/^[\w-]{8,64}$/.test(id))throw fail('Equipo inválido.');
 const marca=now.toISOString(),dia=diaLocal(now),equipo=texto(alias,40),agente=texto(userAgent,200);
 await asegurarUso(env);
 await env.DB.batch([
  env.DB.prepare(`INSERT INTO usage_devices(device_id,alias,user_agent,first_seen,last_seen) VALUES(?,?,?,?,?)
   ON CONFLICT(device_id) DO UPDATE SET alias=COALESCE(NULLIF(excluded.alias,''),usage_devices.alias),user_agent=excluded.user_agent,last_seen=excluded.last_seen`)
   .bind(id,equipo,agente,marca,marca),
  env.DB.prepare(`INSERT INTO usage_days(day,device_id,first_seen,last_seen) VALUES(?,?,?,?)
   ON CONFLICT(day,device_id) DO UPDATE SET first_seen=usage_days.first_seen,last_seen=excluded.last_seen`)
   .bind(dia,id,marca,marca)
 ]);
 return {ok:true,equipo:id.slice(0,8),dia};
}

const filas=async(env,sql,...args)=>{
 try{return (await env.DB.prepare(sql).bind(...args).all()).results||[];}
 catch(error){if(/no such table/i.test(error.message||''))return [];throw error;}
};
const valor=async(env,sql,...args)=>{
 try{return (await env.DB.prepare(sql).bind(...args).first())||{};}
 catch(error){if(/no such table/i.test(error.message||''))return {};throw error;}
};
const minutos=(desde,ahora)=>desde?Math.max(0,Math.round((ahora-Date.parse(desde))/60000)):null;

export async function resumenUso(env,{dias=14,now=new Date()}={}){
 await asegurarUso(env);
 const hoy=diaLocal(now),desdeDias=diaLocal(new Date(now.getTime()-(dias-1)*86400000)),desdeSemana=diaLocal(new Date(now.getTime()-6*86400000));
 const desdeInstante=new Date(Date.parse(desdeDias+'T00:00:00-03:00')).toISOString();
 const equipos=await filas(env,'SELECT device_id,alias,user_agent,first_seen,last_seen FROM usage_devices ORDER BY last_seen DESC LIMIT 60');
 const presencia=await filas(env,'SELECT day,COUNT(DISTINCT device_id) AS equipos FROM usage_days WHERE day>=? GROUP BY day ORDER BY day DESC LIMIT 60',desdeDias);
 const escrituras=await filas(env,"SELECT date(created_at,'-3 hours') AS dia,COUNT(*) AS cantidad FROM business_operations WHERE created_at IS NOT NULL AND created_at>=? GROUP BY dia ORDER BY dia DESC LIMIT 60",desdeInstante);
 const ultima=await valor(env,'SELECT MAX(created_at) AS fecha FROM business_operations');
 const totalEscrituras=await valor(env,'SELECT COUNT(*) AS total FROM business_operations');
 const totalEquipos=await valor(env,'SELECT COUNT(*) AS total FROM usage_devices');
 const ventas=await filas(env,`SELECT date(json_extract(data,'$.fecha'),'-3 hours') AS dia,COUNT(*) AS cantidad,ROUND(SUM(COALESCE(json_extract(data,'$.total'),0)),2) AS total
  FROM business_records WHERE collection='ventas' AND json_extract(data,'$.fecha') IS NOT NULL
   AND json_extract(data,'$.historica') IS NOT 1 AND json_extract(data,'$.anulada') IS NOT 1
  GROUP BY dia ORDER BY dia DESC LIMIT 60`);
 const presenciaHoy=presencia.find(p=>p.day===hoy)?.equipos||0;
 const presenciaSemana=new Set((await filas(env,'SELECT DISTINCT device_id FROM usage_days WHERE day>=?',desdeSemana)).map(r=>r.device_id)).size;
 const ahoraMs=now.getTime();
 const conectados=equipos.filter(e=>ahoraMs-Date.parse(e.last_seen)<15*60000);
 return {
  generado:now.toISOString(),
  hoy,
  ahora:conectados.map(e=>({equipo:e.device_id.slice(0,8),alias:e.alias||'',navegador:navegadorDe(e.user_agent),ultimo:e.last_seen,haceMin:minutos(e.last_seen,ahoraMs)})),
  equipos:{hoy:presenciaHoy,semana:presenciaSemana,total:Number(totalEquipos.total||0),primeraVez:equipos.reduce((min,e)=>!min||e.first_seen<min?e.first_seen:min,null)},
  ultimos:equipos.slice(0,15).map(e=>({equipo:e.device_id.slice(0,8),alias:e.alias||'',navegador:navegadorDe(e.user_agent),ultimo:e.last_seen,haceMin:minutos(e.last_seen,ahoraMs)})),
  escrituras:{total:Number(totalEscrituras.total||0),ultima:ultima.fecha||null,porDia:escrituras.map(e=>({dia:e.dia,cantidad:Number(e.cantidad)})),hoy:Number(escrituras.find(e=>e.dia===hoy)?.cantidad||0)},
  ventas:{porDia:ventas.map(v=>({dia:v.dia,cantidad:Number(v.cantidad),total:Number(v.total)})),hoy:ventas.find(v=>v.dia===hoy)||{dia:hoy,cantidad:0,total:0}},
  presencia:presencia.map(p=>({dia:p.day,equipos:Number(p.equipos)}))
 };
}

const mismoOrigen=request=>request.headers.get('Origin')===new URL(request.url).origin;

export async function handleUsage(request,env){
 if(!await authenticated(request,env.ADMIN_PASSWORD))throw fail('Iniciá sesión de operador.',401);
 if(request.method!=='GET')throw fail('Método no permitido.',405);
 return json(await resumenUso(env));
}

export async function handleHeartbeat(request,env){
 if(!await authenticated(request,env.ADMIN_PASSWORD))throw fail('Iniciá sesión de operador.',401);
 if(request.method!=='POST')throw fail('Método no permitido.',405);
 if(!mismoOrigen(request))throw fail('Origen no autorizado.',403);
 let body={};try{body=await request.json();}catch{body={};}
 const deviceId=request.headers.get('X-Device-ID')||body?.deviceId;
 const equipo=await registrarLatido(env,{deviceId,userAgent:request.headers.get('User-Agent')||'',alias:body?.alias});
 return json(equipo);
}
