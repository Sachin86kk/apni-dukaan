import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {DatabaseSync} from 'node:sqlite';
test('production password-only trial: signup, database login, no OTP and isolated roles',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'dukaan-pw-')),dbpath=join(dir,'db.sqlite');
 const child=spawn(process.execPath,['server.mjs'],{cwd:new URL('..',import.meta.url),env:{...process.env,NODE_ENV:'production',AUTH_MODE:'password',REQUIRE_VERIFIED_SIGNUP:'false',PUBLIC_URL:'https://store.test',DB_PATH:dbpath,PORT:'0',HOST:'127.0.0.1',ADMIN_EMAIL:'owner@store.test',ADMIN_PASSWORD:'UniqueOwnerTestPass123!',DEMO_DATA:'false',TWILIO_ACCOUNT_SID:'',TWILIO_AUTH_TOKEN:'',TWILIO_VERIFY_SERVICE_SID:''},stdio:['ignore','pipe','pipe']});
 try{const port=await new Promise((ok,bad)=>{const timer=setTimeout(()=>bad(Error('timeout')),7000);child.stdout.on('data',x=>{const m=String(x).match(/listening on port (\d+)/);if(m){clearTimeout(timer);ok(m[1]);}});child.once('exit',n=>{clearTimeout(timer);bad(Error('exit '+n));});});
 const call=async(path,data,cookie='')=>{const r=await fetch('http://127.0.0.1:'+port+path,{method:data?'POST':'GET',headers:{Cookie:cookie,Origin:'https://store.test',...(data?{'Content-Type':'application/json'}:{})},body:data?JSON.stringify(data):undefined,redirect:'manual'});return {status:r.status,headers:r.headers,body:await r.text()};};
 const reg={name:'Buyer',email:'buyer@store.test',password:'UniqueBuyerPass123!'};
 assert.doesNotMatch((await call('/register')).body,/SMS verification code/);
 assert.equal((await call('/register',{...reg,password:'short'})).status,400);
 const signed=await call('/register',reg);assert.equal(signed.status,303);assert.match(signed.headers.get('set-cookie'),/HttpOnly; SameSite=Lax.*Secure/);const cookie=signed.headers.get('set-cookie').split(';')[0];
 const db=new DatabaseSync(dbpath);const user=db.prepare('SELECT * FROM users WHERE email=?').get(reg.email);assert.equal(user.mobile_verified,0);assert.notEqual(user.password,reg.password);db.close();
 assert.equal((await call('/register',reg)).status,400);assert.equal((await call('/login',{login:reg.email,password:'wrong'})).status,401);assert.equal((await call('/login',{login:reg.email,password:reg.password})).status,303);assert.equal((await call('/admin',null,cookie)).status,303);assert.equal((await call('/orders',null,cookie)).status,200);
 assert.equal((await call('/otp/send',{mobile:'9123456789'})).status,503);assert.equal((await call('/register/send',{mobile:'9123456789'})).status,503);
 assert.equal((await call('/admin/login',{login:'owner@store.test',password:'UniqueOwnerTestPass123!'})).headers.get('location'),'/admin');
 }finally{if(child.exitCode===null){child.kill();await once(child,'exit');}rmSync(dir,{recursive:true,force:true});}
});
