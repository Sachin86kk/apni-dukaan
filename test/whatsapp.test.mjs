import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {challenges,metaSender} from '../whatsapp.mjs';

test('scope, resend, expiry, attempts and replay',async()=>{
 let t=0,code;
 const c=challenges(()=>t),send=()=>c.send('demo','recipient',(_,x)=>{code=x});
 assert.ok(await send());
 assert.equal(await send(),false);
 assert.equal(c.verify('login',code),false);
 assert.ok(c.verify('demo',code));
 assert.equal(c.verify('demo',code),false);
 t+=60000;await send();
 for(let i=0;i<5;i++)assert.equal(c.verify('demo','000000'),false);
 assert.equal(c.verify('demo',code),false);
 t+=60000;await send();t+=300000;
 assert.equal(c.verify('demo',code),false);
});
const settings={WA_GRAPH_VERSION:'v99.0',WA_PHONE_NUMBER_ID:'123',WA_TOKEN:'mock',WA_TEMPLATE:'test_otp'};
test('direct provider only, redirects refused, no profile data',async()=>{
 assert.equal(metaSender({}),null);
 const sender=metaSender(settings,async(url,init)=>{
   assert.equal(url,'https://graph.facebook.com/v99.0/123/messages');
   assert.equal(init.redirect,'error');
   const body=JSON.parse(init.body);
   assert.deepEqual(Object.keys(body),['messaging_product','to','type','template']);
   assert.equal(body.to,'910000000000');
   return {ok:true,json:async()=>({messages:[{id:'mock'}]})};
 });
 await sender('0000000000','123456');
});
test('owner simulation and customer flow with fake transport', {timeout:20000},async t=>{
 const password='local-test-password';
 const child=spawn(process.execPath,['--input-type=module','-e',`
 let offset=0;
 const realNow=Date.now;
 Date.now=()=>realNow()+offset;
 process.on('message',()=>{offset+=61000;process.send('ready');});
 globalThis.fetch=async(url,opts)=>{
   if(!url.startsWith('https://graph.facebook.com/'))throw Error('unexpected request');
   process.send(JSON.parse(opts.body).template.components[0].parameters[0].text);
   return {ok:true,json:async()=>({messages:[{id:'mock'}]})};
 };
 await import('./server.mjs');`],{stdio:['ignore','pipe','inherit','ipc'],env:{
   ...settings,WA_CUSTOMER_LOGIN:'true',ADMIN_EMAIL:'owner@example.com',ADMIN_PASSWORD:password,
   DB_PATH:':memory:',PORT:'0',HOST:'127.0.0.1',AUTH_MODE:'password'}});
 t.after(()=>child.kill());
 const port=String((await once(child.stdout,'data'))[0]).match(/port (\d+)/)[1];
 let cookie='';
 async function call(path,data,status=200){
   const r=await fetch('http://127.0.0.1:'+port+path,{redirect:'manual',headers:{cookie},
     ...(data?{method:'POST',body:new URLSearchParams(data)}:{})});
   if(r.headers.has('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];
   const body=await r.text();
   assert.equal(r.status,status,path+' '+body.match(/role="alert">([^<]+)/)?.[1]);
   return body;
 }
 const csrf=html=>html.match(/data-csrf="([^"]+)"/)[1];
 await call('/admin/login',{login:'owner@example.com',password},303);
 const token=csrf(await call('/admin/whatsapp'));
 await call('/admin/whatsapp/demo',{},403);
 const html=await call('/admin/whatsapp/demo',{csrf:token});
 const code=html.match(/Test code <strong>(\d{6})/)[1];
 assert.match(await call('/admin/whatsapp/check-demo',{csrf:token,code}),/Simulation passed/);
 assert.match(await call('/admin/whatsapp/check-demo',{csrf:token,code}),/Invalid or expired/);
 cookie='';
 const mobile='9000000000';
 await call('/register',{name:'Test',mobile,password},303);
 const customer=csrf(await call('/account'));
 await call('/admin/whatsapp',undefined,303);
 const receive=once(child,'message');
 await call('/account/whatsapp/send',{csrf:customer},303);
 const [otp]=await receive;
 await call('/account/whatsapp/verify',{csrf:customer,current:password,code:otp},303);
 cookie='';
 await call('/otp/verify',{mobile,code:otp},400);
 assert.match(await call('/login'),/Sign in with WhatsApp/);
 const tick=once(child,'message');
 child.send('advance');await tick;
 const login=once(child,'message');
 await call('/otp/send',{mobile});
 assert.equal(cookie,'');
 const [loginCode]=await login;
 await call('/otp/verify',{mobile,code:loginCode},303);
 assert.match(await call('/account'),/verified mobile/);
 cookie='';
 await call('/otp/verify',{mobile,code:loginCode},400);
});

import {EventEmitter} from 'node:events';
import {linkedDevice} from '../sender.mjs';
import {mkdtempSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('Baileys phone pairing, restart, scoped test delivery and disconnect',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'wa-device-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 let sock,delivery,number;
 function fake({auth}){
   const ev=new EventEmitter();
   sock={ev,auth,end(){},async logout(){},async requestPairingCode(n){number=n;return 'ABCD1234';},
     async sendMessage(jid,body){delivery={jid,body};return {key:{id:'test'}};}};
   setImmediate(()=>ev.emit('connection.update',{qr:'ready'}));
   return sock;
 }
 const device=await linkedDevice(join(dir,'store.sqlite'),fake);
 await assert.rejects(device.send('9000000000','123456'));
 assert.equal(await device.pair('919000000001'),'ABCD1234');
 assert.equal(number,'919000000001');
 assert.equal(device.ready(),false);
 sock.auth.creds.account={details:Buffer.from('fixture')};
 sock.ev.emit('creds.update',{});
 sock.ev.emit('connection.update',{isNewLogin:true});
 sock.ev.emit('connection.update',{connection:'close',lastDisconnect:{error:{output:{statusCode:515}}}});
 assert.equal(device.status(),'Reconnecting');
 const previous=sock;
 await new Promise(resolve=>setTimeout(resolve,1200));
 assert.notEqual(previous,sock);
 sock.ev.emit('connection.update',{connection:'open'});
 assert.ok(device.ready());
 await assert.rejects(device.pair('919000000002'));
 const codes=challenges();
 await codes.send('real','9000000000',device.send);
 assert.equal(delivery.jid,'919000000000@s.whatsapp.net');
 const otp=delivery.body.text.match(/\d{6}/)[0];
 assert.ok(codes.verify('real',otp));
 assert.ok(!codes.verify('real',otp));
 assert.ok(existsSync(join(dir,'.wa-device/device.sqlite')));
 await device.disconnect();
 assert.ok(!device.ready());
 assert.ok(!existsSync(join(dir,'.wa-device/device.sqlite')));
});

test('Baileys owner page is available without API credentials, pairing requires owner password',{timeout:15000},async t=>{
 const password='fixture-only-secret';
 const child=spawn(process.execPath,['server.mjs'],{stdio:['ignore','pipe','inherit'],env:{
    ADMIN_EMAIL:'owner@example.com',ADMIN_PASSWORD:password,
    DB_PATH:':memory:',PORT:'0',HOST:'127.0.0.1',AUTH_MODE:'password'}});
 t.after(()=>child.kill());
 const base='http://127.0.0.1:'+String((await once(child.stdout,'data'))[0]).match(/port (\d+)/)[1];
 const login=await fetch(base+'/admin/login',{method:'POST',redirect:'manual',body:new URLSearchParams({login:'owner@example.com',password})});
 const headers={cookie:login.headers.get('set-cookie').split(';')[0]};
 const page=await (await fetch(base+'/admin/whatsapp',{headers})).text();
 assert.match(page,/Get pairing code/);
 assert.doesNotMatch(page,/WA_TOKEN/);
 const csrf=page.match(/data-csrf="([^"]+)"/)[1];
 const r=await fetch(base+'/admin/whatsapp/pair',{headers,method:'POST',body:new URLSearchParams({current:'wrong',mobile:'9000000000',csrf})});
 assert.equal(r.status,403);
});

test('reopen saved Baileys identity without requesting a second pairing code',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'wa-resume-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const {mkdirSync}=await import('node:fs');
 const {useSqliteAuthState}=await import('@whiskeysockets/baileys');
 mkdirSync(join(dir,'.wa-device'));
 const auth=await useSqliteAuthState({dbPath:join(dir,'.wa-device/device.sqlite'),driver:'node:sqlite'});
 auth.state.creds.account={details:Buffer.from('test')};
 await auth.saveCreds();
 auth.close();
 const ev=new EventEmitter();
 const device=await linkedDevice(join(dir,'shop.sqlite'),()=>({ev,end(){},async logout(){}}));
 assert.equal(device.status(),'Connecting');
 ev.emit('connection.update',{connection:'open'});
 assert.ok(device.ready());
 await device.disconnect();
});
