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
