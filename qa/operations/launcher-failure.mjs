import http from 'node:http';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
const server=http.createServer((req,res)=>{res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({service:'unrelated-qa-fixture',ready:true}));});
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(3000,'127.0.0.1',resolve);});
try{
 const child=spawn(process.execPath,['scripts/start-local.mjs','--no-browser'],{stdio:['ignore','pipe','pipe'],windowsHide:true});
 let output='';child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>output+=b);
 const code=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',resolve);});
 assert.equal(code,1);assert.match(output,/KHONG MO DUOC/);assert.doesNotMatch(output,/DA SAN SANG/);
 console.log('Launcher rejects an unrelated HTTP server and reports KHONG MO DUOC; exit=1.');
}finally{await new Promise(resolve=>server.close(resolve));}
