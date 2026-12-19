import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
test('UPI partial and full amounts, owner recipient snapshot, ledger, and authorization',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'dukaan-upi-')),dbpath=join(dir,'db.sqlite'),password='UniqueOwnerTestPass123!';
 const child=spawn(process.execPath,['server.mjs'],{cwd:new URL('..',import.meta.url),env:{...process.env,NODE_ENV:'test',AUTH_MODE:'password',REQUIRE_VERIFIED_SIGNUP:'false',PUBLIC_URL:'',COOKIE_SECURE:'false',DB_PATH:dbpath,PORT:'0',HOST:'127.0.0.1',ADMIN_EMAIL:'owner@example.com',ADMIN_PASSWORD:password,DEMO_DATA:'false',BREVO_API_KEY:'',RESEND_API_KEY:''},stdio:['ignore','pipe','inherit']});
 try{
 const port=await new Promise((ok,bad)=>{const timer=setTimeout(()=>bad(Error('startup timeout')),10000);child.stdout.on('data',x=>{const m=String(x).match(/listening on port (\d+)/);if(m){clearTimeout(timer);ok(m[1]);}});child.once('exit',n=>{clearTimeout(timer);bad(Error('exit '+n));});});
 const client=()=>{let cookie='';return async(path,data,csrf)=>{const r=await fetch('http://127.0.0.1:'+port+path,{method:data?'POST':'GET',headers:{Cookie:cookie,...(data?{'Content-Type':'application/json'}:{})},body:data?JSON.stringify({...data,csrf}):undefined,redirect:'manual'});if(r.headers.has('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];const png=r.headers.get('content-type')==='image/png';const bytes=png?Buffer.from(await r.arrayBuffer()):null;const text=png?'':await r.text();return {status:r.status,text,bytes,csrf:text.match(/data-csrf="([a-f0-9]{64})"/)?.[1],json:()=>JSON.parse(text)};};};
 const a=client(),b=client(),other=client();
 assert.equal((await a('/admin/login',{login:'owner@example.com',password})).status,303);
 const ac=(await a('/admin/payment-settings')).csrf;assert.ok(ac);
 assert.equal((await b('/register',{name:'Buyer',email:'buyer@example.com',mobile:'9123456789',password:'BuyerPassword123!'})).status,303);
 const cc=(await b('/cart')).csrf;assert.ok(cc);
 assert.doesNotMatch((await b('/cart')).text,/value="UPI_PARTIAL"/);
 assert.equal((await a('/admin/payment-settings',{vpa:'shop@bank',payee:'Test Shop',enabled:'1',current:'wrong'},ac)).status,403);
 const settings={vpa:'shop@bank',payee:'Test Shop',enabled:'1',current:password};
 assert.equal((await a('/admin/payment-settings',settings,ac)).status,303);
 assert.match((await b('/cart')).text,/value="UPI_PARTIAL"/);
 assert.equal((await a('/admin/products/new',{name:'Rice',category:'Grocery',unit:'kg',price:'100.00',stock:'20',active:'1'},ac)).status,303);
 const req={mode:'UPI_PARTIAL',items:[{id:1,qty:5}],address:'Patna',contact:'9123456789',deposit:'200.50'};
 assert.equal((await b('/api/orders',{...req,deposit:'500'},cc)).status,400);
 assert.equal((await b('/api/orders',{...req,deposit:'0'},cc)).status,400);
 const placed=await b('/api/orders',req,cc);assert.equal(placed.status,201,placed.text);const id=placed.json().id;
 const path='/orders/'+id,admin='/admin/orders/'+id;
 let detail=await b(path);assert.match(detail.text,/am=200\.50/);assert.match(detail.text,/pa=shop%40bank/);assert.match(detail.text,/299\.50/);
 const qr=await b(path+'/upi-qr');assert.equal(qr.status,200);assert.equal(qr.bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 assert.equal((await a('/admin/payment-settings',{...settings,vpa:'newshop@bank'},ac)).status,303);
 assert.match((await b(path)).text,/pa=shop%40bank/);
 assert.equal((await other('/register',{name:'Other',email:'other@example.com',password:'OtherPassword123!'})).status,303);
 const oc=(await other('/cart')).csrf;assert.equal((await other(path+'/upi-qr')).status,404);assert.equal((await other(path+'/upi-claim',{utr:'123456789012'},oc)).status,404);
 assert.equal((await a(admin+'/status',{status:'Processing'},ac)).status,400);
 assert.equal((await b(path+'/upi-claim',{utr:'123456789012'},cc)).status,303);
 assert.equal((await b(path+'/upi-claim',{utr:'123456789012'},cc)).status,400);
 assert.equal((await b(path+'/upi-qr')).status,404);
 const db=new DatabaseSync(dbpath);try{
 const claim=db.prepare('SELECT id FROM upi_claims WHERE order_id=?').get(id).id;
 const paid=()=>db.prepare('SELECT COALESCE(SUM(amount),0) paid FROM payments WHERE order_id=?').get(id).paid;
 assert.equal(paid(),0);
 assert.equal((await a(admin+'/upi-review',{claim,decision:'approve',note:'Test bank receipt matched'},ac)).status,303);
 assert.equal(paid(),20050);
 assert.equal((await a(admin+'/upi-review',{claim,decision:'approve',note:'Duplicate'},ac)).status,400);
 assert.match((await b(path)).text,/Part paid/);
 assert.equal((await a(admin+'/status',{status:'Processing'},ac)).status,303);
 assert.equal((await a(admin+'/payment',{kind:'receipt',method:'Cash',amount:'299.50',note:'Test balance'},ac)).status,303);
 assert.equal(paid(),50000);
 const full=await b('/api/orders',{...req,mode:'UPI',items:[{id:1,qty:1}]},cc);assert.equal(full.status,201);const fp='/orders/'+full.json().id;
 assert.match((await b(fp)).text,/am=100\.00/);assert.match((await b(fp)).text,/pa=newshop%40bank/);
 assert.equal((await b(fp+'/upi-claim',{utr:'123456789012'},cc)).status,400);
 }finally{db.close();}
 }finally{if(child.exitCode===null){child.kill();await once(child,'exit');}rmSync(dir,{recursive:true,force:true});}
});
