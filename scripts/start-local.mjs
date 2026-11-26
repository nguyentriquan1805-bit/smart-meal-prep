import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
process.chdir(root);
const url='http://127.0.0.1:3000/kitchen/ingredients';
const noBrowser=process.argv.includes('--no-browser');
const children=[];
let stopping=false;
function run(args){const c=spawn(process.execPath,args,{cwd:root,stdio:'inherit',windowsHide:true});children.push(c);return c;}
function done(c){return new Promise((resolve,reject)=>{c.once('error',reject);c.once('exit',code=>code===0?resolve():reject(new Error('Tien trinh dung voi ma '+code)));});}
async function webReady(){try{const r=await fetch('http://127.0.0.1:3000/api/health',{signal:AbortSignal.timeout(1500)});const status=await r.json();return r.ok&&status.service==='smart-meal-prep'&&status.ready===true;}catch{return false;}}
async function waitFor(check,child,seconds){for(let i=0;i<seconds;i++){if(child?.exitCode!==null&&child?.exitCode!==undefined)throw new Error('Tien trinh khoi dong da dung. Xem loi o tren.');if(await check())return;await new Promise(r=>setTimeout(r,1000));}throw new Error('Khoi dong qua lau. Xem loi o tren.');}
function open(){console.log('\nDA SAN SANG: '+url+'\nGiu cua so nay mo trong khi dung web. Ctrl+C de dung.\n');if(!noBrowser&&process.platform==='win32'){const b=spawn('cmd.exe',['/c','start','',url],{stdio:'ignore',windowsHide:true});b.on('error',()=>{});b.unref();}}
function stop(){if(stopping)return;stopping=true;for(const c of children)if(c.exitCode===null)c.kill();}
process.on('SIGINT',()=>{stop();process.exit(0);});
process.on('SIGTERM',()=>{stop();process.exit(0);});
try {
 if(await webReady()){open();process.exit(0);}
 const {Pool}=await import('pg');
 const database=new Pool({connectionString:'postgresql://mealprep:mealprep_local@127.0.0.1:54329/mealprep',connectionTimeoutMillis:1000,max:1});
 const dbReady=async()=>{try{await database.query('SELECT 1');return true;}catch{return false;}};
 let db;
 if(!await dbReady()){
   console.log('Dang mo database local...');
   db=run([path.join(root,'node_modules/@electric-sql/pglite-socket/dist/scripts/server.js'),'--db=.local/pglite','--host=127.0.0.1','--port=54329','--max-connections=10']);
   await waitFor(dbReady,db,45);
 }
 console.log('Dang kiem tra cau truc du lieu...');
 await done(run(['--import','tsx','scripts/migrate.ts']));
 const hasUsers=Number((await database.query('SELECT count(*) FROM users')).rows[0].count)>0;
 if(!hasUsers)await done(run(['--import','tsx','scripts/seed.ts']));
 await database.end();
 const mode=existsSync(path.join(root,'.next/BUILD_ID'))?'start':'dev';
 console.log('Dang mo web local...');
 const web=run([path.join(root,'node_modules/next/dist/bin/next'),mode,'--hostname','127.0.0.1']);
 await waitFor(webReady,web,120);open();
 await done(web);stop();
}catch(e){console.error('\nKHONG MO DUOC: '+e.message+'\nKiem tra Node.js da duoc cai va khong co ban local khac dang khoi dong.');stop();process.exitCode=1;}
