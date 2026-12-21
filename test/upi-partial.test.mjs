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
 const client=()=>{let cookie='';return async(path,data,csrf)=>{const r=await fetch('http://127.0.0.1:'+port+path,{method:data?'POST':'GET',headers:{Cookie:cookie,...(data&&!(data instanceof FormData)?{'Content-Type':'application/json'}:{})},body:data instanceof FormData?data:data?JSON.stringify({...data,csrf}):undefined,redirect:'manual'});if(r.headers.has('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];const png=['image/png','application/vnd.sqlite3'].includes(r.headers.get('content-type'));const bytes=png?Buffer.from(await r.arrayBuffer()):null;const text=png?'':await r.text();return {status:r.status,text,bytes,csrf:text.match(/data-csrf="([a-f0-9]{64})"/)?.[1],json:()=>JSON.parse(text)};};};
 const a=client(),b=client(),other=client();
 for(const route of ['/login','/register','/admin/login']){const guestPage=await client()(route);assert.equal(guestPage.status,200);assert.match(guestPage.text,/type="password" value=""/);assert.match(guestPage.text,/data-password-toggle aria-controls="password-field-\d+" aria-label="Show password" aria-pressed="false"/);}

 assert.equal((await a('/admin/login',{login:'owner@example.com',password})).status,303);
 const ac=(await a('/admin/payment-settings')).csrf;assert.ok(ac);
 assert.equal((await b('/register',{name:'Buyer',email:'buyer@example.com',mobile:'9123456789',password:'BuyerPassword123!'})).status,303);
 const cc=(await b('/cart')).csrf;assert.ok(cc);
 for(const [cl,route] of [[a,'/admin/security'],[b,'/account']]){const p=await cl(route);const controls=[...p.text.matchAll(/data-password-toggle aria-controls="(password-field-\d+)"/g)].map(m=>m[1]);assert.equal(controls.length,2);assert.equal(new Set(controls).size,2);for(const id of controls)assert.ok(p.text.includes('id="'+id+'"')); }

 // Owner-only, fixed projections, search, CSV and clean SQLite snapshot.
 const dbPage=await a('/admin/database?table=users&q=Buyer');assert.equal(dbPage.status,200);assert.match(dbPage.text,/Buyer/);assert.match(dbPage.text,/matching records/);assert.doesNotMatch(dbPage.text,/<th>password<\/th>|<th>token<\/th>/);
 assert.equal((await a('/admin/database?table=sessions')).status,404);
 assert.equal((await a('/admin/database?table=users%3BDROP%20TABLE%20users')).status,404);
 assert.equal((await a('/admin/database/export',{table:'users',current:'wrong'},ac)).status,403);
 const csv=await a('/admin/database/export',{table:'users',q:'Buyer',current:password},ac);assert.equal(csv.status,200);assert.match(csv.text,/buyer@example.com/);assert.doesNotMatch(csv.text,/owner@example.com|"password"|"token"/);
 const staff=client();assert.equal((await a('/api/admin/admins',{name:'Staff',email:'staff@example.com',password:'StaffPassword123456!',current:password},ac)).status,201);
 assert.equal((await staff('/admin/login',{login:'staff@example.com',password:'StaffPassword123456!'})).status,303);
 const sc=(await staff('/admin')).csrf;
 assert.equal((await staff('/admin/database')).status,403);
 assert.equal((await staff('/admin/database/export',{table:'users',current:'StaffPassword123456!'},sc)).status,403);
 assert.equal((await staff('/admin/database/backup',{current:'StaffPassword123456!',confirmBackup:'1'},sc)).status,403);
 assert.equal((await a('/admin/database/backup',{current:password,confirmBackup:'0'},ac)).status,400);
 const backup=await a('/admin/database/backup',{current:password,confirmBackup:'1'},ac);assert.equal(backup.status,200,backup.text);assert.equal(backup.bytes.subarray(0,15).toString(),'SQLite format 3');
 const backupPath=join(dir,'downloaded.sqlite');(await import('node:fs')).writeFileSync(backupPath,backup.bytes);const copy=new DatabaseSync(backupPath);try{assert.equal(copy.prepare('SELECT COUNT(*) n FROM sessions').get().n,0);assert.equal(copy.prepare("SELECT COUNT(*) n FROM users WHERE email='buyer@example.com'").get().n,1);assert.equal(copy.prepare('PRAGMA quick_check').get().quick_check,'ok');}finally{copy.close();}
 assert.equal((await b('/cart')).status,200);

 assert.doesNotMatch((await b('/cart')).text,/value="UPI_PARTIAL"/);
 assert.equal((await a('/admin/payment-settings',{vpa:'shop@bank',payee:'Test Shop',enabled:'1',current:'wrong'},ac)).status,403);
 const settings={label:'Primary UPI',vpa:'shop@bank',payee:'Test Shop',enabled:'1',current:password};
 assert.equal((await a('/admin/payment-settings',settings,ac)).status,303);
 assert.match((await b('/cart')).text,/value="UPI_PARTIAL"/);
 const savedPage=await a('/admin/payment-settings');assert.match(savedPage.text,/Primary UPI/);assert.match(savedPage.text,/Payment account saved successfully/);assert.doesNotMatch((await a('/admin/payment-settings')).text,/Payment account saved successfully/);
 assert.match((await a('/admin/payment-settings?edit=1')).text,/Update payment account/);
 assert.equal((await a('/admin/payment-settings',{...settings,account_id:'1',label:'Updated UPI'},ac)).status,303);
 assert.match((await a('/admin/payment-settings')).text,/Updated UPI/);
 assert.equal((await a('/admin/products/new',{name:'Rice',category:'Grocery',unit:'kg',price:'100.00',stock:'20',active:'1'},ac)).status,303);
 assert.match((await b('/')).text,/Available: 20 kg/);
 assert.match((await b('/')).text,/product-pack-size">1 kg/);
 assert.match((await b('/')).text,/data-cart-control/);
 assert.equal((await a('/admin/products/new',{name:'Invalid Unit',category:'Grocery',unit:'10',price:'10',stock:'9',active:'1'},ac)).status,400);

 assert.equal((await a('/admin/products/new',{name:'Oil',category:'Grocery',unit:'500 ml',price:'50',stock:'4',active:'1'},ac)).status,303);
 assert.equal((await a('/admin/products/new',{name:'Soap',category:'Grocery',unit:'piece',price:'20',stock:'0',active:'1'},ac)).status,303);
 assert.match((await b('/')).text,/Available: 2 litre/);
 assert.match((await b('/')).text,/product-pack-size">500 ml/);

 assert.match((await b('/')).text,/Out of stock/);
 const stockQuote=(await b('/api/cart',{items:[{id:2,qty:5},{id:3,qty:1}]})).json().items;
 const cartAssets=(await b('/assets/app.js')).text;assert.match(cartAssets,/cart-quantity-stepper/);assert.match(cartAssets,/data-cart-adjust="-1"/);assert.match(cartAssets,/data-cart-adjust="1"/);assert.match(cartAssets,/cartMutating/);
 const cartQuote=(await b('/api/cart',{items:[{id:1,qty:2}]})).json().items[0];assert.equal(cartQuote.qty*cartQuote.price,20000);assert.equal(cartQuote.stock,20);
 assert.equal(cartQuote.pack,'1 kg');assert.equal(typeof cartQuote.image,'string');
 const redesignedCart=await b('/cart');assert.match(redesignedCart.text,/My cart/);assert.match(redesignedCart.text,/Bill details/);assert.match(redesignedCart.text,/Grand total/);assert.match(redesignedCart.text,/id="cart-subtotal"/);assert.match(redesignedCart.text,/id="basket-count"/);assert.match(redesignedCart.text,/id="checkout-form"/);assert.match(cartAssets,/cart-product-image/);assert.match(cartAssets,/cart-product-action/);


 assert.equal(stockQuote[0].stockLabel,'2 litre (4 selling units)');
 assert.equal(stockQuote[1].stock,0);
 assert.doesNotMatch((await a('/admin/products')).text,/Total available stock/);assert.match((await a('/admin/products')).text,/Available quantity/);
 assert.match((await a('/admin/products')).text,/20 kg/);assert.match((await a('/admin/products')).text,/2 litre/);
 const storefrontSearch=await b('/?q=Oil');assert.equal(storefrontSearch.status,200);assert.match(storefrontSearch.text,/data-live-product-search/);assert.match(storefrontSearch.text,/data-product-results/);assert.match(storefrontSearch.text,/<h3>Oil<\/h3>/);assert.doesNotMatch(storefrontSearch.text,/<h3>Rice<\/h3>/);assert.doesNotMatch(storefrontSearch.text,/data-stock-badge/);
 const inventorySearch=await a('/admin/products?q=Oil');assert.equal(inventorySearch.status,200);assert.match(inventorySearch.text,/data-product-results/);assert.match(inventorySearch.text,/<strong>Oil<\/strong>/);assert.doesNotMatch(inventorySearch.text,/<strong>Rice<\/strong>/);
 assert.match((await b('/?q=not-found-xyz')).text,/No products found/);
 assert.match((await b('/?q=Oil&category=Nonexistent')).text,/No products found/);


 assert.match((await a('/admin/products/1')).text,/enctype="multipart\/form-data"/);
 const pngBytes=await (await import('sharp')).default({create:{width:20,height:20,channels:3,background:'#227755'}}).png().toBuffer();
 const uploadForm=new FormData();for(const [k,v] of Object.entries({name:'Rice',category:'Grocery',unit:'kg',price:'100.00',stock:'20',active:'1',csrf:ac}))uploadForm.set(k,v);uploadForm.set('photo',new Blob([pngBytes],{type:'image/png'}),'rice.png');
 assert.equal((await a('/admin/products/1',uploadForm,ac)).status,303);
 const uploaded=(await b('/')).text.match(/\/product-images\/1\/[a-f0-9]{32}\.webp/);assert.ok(uploaded);
 const photoResponse=await fetch('http://127.0.0.1:'+port+uploaded[0]);assert.equal(photoResponse.status,200);assert.equal(photoResponse.headers.get('content-type'),'image/webp');assert.equal(Buffer.from(await photoResponse.arrayBuffer()).toString('ascii',8,12),'WEBP');
 uploadForm.set('photo',new Blob(['<svg onload="alert(1)"/>'],{type:'image/png'}),'fake.png');
 assert.equal((await a('/admin/products/1',uploadForm,ac)).status,400);
 assert.match((await b('/')).text,new RegExp(uploaded[0]));
 assert.equal((await a('/admin/products/1',{name:'Rice',category:'Grocery',unit:'kg',price:'100.00',stock:'20',active:'1',removePhoto:'1'},ac)).status,303);
 assert.equal((await fetch('http://127.0.0.1:'+port+uploaded[0])).status,404);

 const req={mode:'UPI_PARTIAL',items:[{id:1,qty:5}],address:'Patna',contact:'9123456789',deposit:'200.50'};
 assert.equal((await b('/api/orders',{...req,deposit:'500'},cc)).status,400);
 assert.equal((await b('/api/orders',{...req,deposit:'0'},cc)).status,400);
 const placed=await b('/api/orders',req,cc);assert.equal(placed.status,201,placed.text);const id=placed.json().id;
 const path='/orders/'+id,admin='/admin/orders/'+id;
 let detail=await b(path);assert.match(detail.text,/am=200\.50/);assert.match(detail.text,/pa=shop%40bank/);assert.match(detail.text,/299\.50/);
 const qr=await b(path+'/upi-qr');assert.equal(qr.status,200);assert.equal(qr.bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 assert.equal((await a('/admin/payment-settings',{...settings,label:'Secondary UPI',vpa:'newshop@bank'},ac)).status,303);
 const saved=(await a('/admin/payment-settings')).text;assert.match(saved,/Secondary UPI/);assert.match(saved,/shop@bank/);assert.match(saved,/Inactive/);
 assert.equal((await a('/admin/payment-settings',{...settings,vpa:'newshop@bank'},ac)).status,400);
 assert.match((await b(path)).text,/pa=shop%40bank/);
 assert.equal((await other('/register',{name:'Other',email:'other@example.com',password:'OtherPassword123!'})).status,303);
 const oc=(await other('/cart')).csrf;assert.equal((await other(path+'/upi-qr')).status,404);assert.equal((await other(path+'/upi-claim',{utr:'123456789012'},oc)).status,404);
 assert.equal((await a(admin+'/accept',{},ac)).status,303);
 assert.equal((await a(admin+'/status',{status:'Ready'},ac)).status,400);
 assert.match((await b('/notifications')).text,/Your order has been accepted/);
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
 assert.equal((await a(admin+'/message',{kind:'ready'},ac)).status,303);
 assert.equal((await a(admin+'/message',{kind:'delivery',minutes:'30'},ac)).status,303);
 assert.equal((await a(admin+'/message',{kind:'message',message:'Bring your receipt'},ac)).status,303);
 const inboxPage=await b('/notifications');assert.match(inboxPage.text,/Ready for pickup/);assert.match(inboxPage.text,/approximately 30 minute/);assert.match(inboxPage.text,/Bring your receipt/);
 assert.doesNotMatch((await other('/notifications')).text,/Bring your receipt/);
 assert.equal((await b('/notifications/read',{},cc)).status,303);
 assert.equal((await b('/api/notifications')).json().unread,0);
 assert.equal((await a(admin+'/payment',{kind:'receipt',method:'Cash',amount:'299.50',note:'Test balance'},ac)).status,303);
 assert.equal(paid(),50000);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM upi_accounts').get().n,2);
 assert.equal(db.prepare('SELECT vpa FROM upi_accounts WHERE enabled=1').get().vpa,'newshop@bank');
 assert.equal(db.prepare('SELECT COUNT(*) n FROM upi_account_audit').get().n,4);
 assert.match((await a('/admin/payment-settings')).text,/123456789012/);
 const full=await b('/api/orders',{...req,mode:'UPI',items:[{id:1,qty:1}]},cc);assert.equal(full.status,201);const fp='/orders/'+full.json().id;
 assert.match((await b(fp)).text,/am=100\.00/);assert.match((await b(fp)).text,/pa=newshop%40bank/);
 assert.equal((await b(fp+'/upi-claim',{utr:'123456789012'},cc)).status,400);
 // Cancellation: both roles, server deadline, one stock restoration, free refund accounting.
 assert.match((await b(fp)).text,/data-cancel-clock/);
 assert.equal((await other(fp+'/cancel',{confirmCancel:'1'},oc)).status,404);
 assert.equal((await b(fp+'/cancel',{confirmCancel:'1',reason:'Changed mind'},cc)).status,303);
 assert.equal(db.prepare('SELECT status FROM orders WHERE id=?').get(full.json().id).status,'Cancelled');
 assert.equal((await b(fp+'/cancel',{confirmCancel:'1'},cc)).status,409);
 assert.equal(db.prepare("SELECT COUNT(*) n FROM stock_log WHERE order_id=? AND reason='Order cancelled'").get(full.json().id).n,1);
 assert.equal((await b(fp+'/upi-qr')).status,404);
 assert.equal((await b(fp+'/upi-claim',{utr:'987654321012'},cc)).status,303);
 const lateClaim=db.prepare('SELECT id FROM upi_claims WHERE order_id=?').get(full.json().id).id;
 assert.equal((await a('/admin/orders/'+full.json().id+'/upi-review',{claim:lateClaim,decision:'approve',note:'Actual late receipt'},ac)).status,303);
 assert.match((await b(fp)).text,/Refund due/);
 assert.equal((await a('/admin/orders/'+full.json().id+'/payment',{kind:'reverse',method:'UPI (manual)',amount:'100',note:'Test refund actually paid'},ac)).status,303);
 assert.equal((await a('/admin/orders/'+full.json().id+'/payment',{kind:'reverse',method:'UPI (manual)',amount:'1',note:'Duplicate'},ac)).status,400);
 const newOrder=async()=>{const r=await b('/api/orders',{...req,mode:'COD',items:[{id:1,qty:1}]},cc);assert.equal(r.status,201,r.text);return r.json().id;};
 const delivery=await newOrder(),dp='/admin/orders/'+delivery,cp='/orders/'+delivery;
 assert.doesNotMatch((await a(dp)).text,/data-cancel-clock/);
 assert.match((await b(cp)).text,/data-cancel-clock/);
 assert.match((await b(cp)).text,/data-order-tracking data-stage="waiting"/);
 assert.equal((await a(dp+'/accept',{},ac)).status,303);
 assert.equal((await b('/api/orders/'+delivery+'/state')).json().stage,'accepted');
 assert.equal((await a(dp+'/dispatch',{},ac)).status,409);
 assert.equal((await a(dp+'/message',{kind:'ready'},ac)).status,303);
 assert.equal((await b('/api/orders/'+delivery+'/state')).json().stage,'ready');
 assert.equal((await a(dp+'/delivered',{confirmDelivered:'1'},ac)).status,400);
 assert.equal((await a(dp+'/dispatch',{},ac)).status,303);
 assert.equal((await a(dp+'/dispatch',{},ac)).status,409);
 assert.equal((await b('/api/orders/'+delivery+'/state')).json().stage,'way');
 assert.equal((await a(dp+'/payment',{kind:'receipt',method:'Cash',amount:'100',note:'Test delivery receipt'},ac)).status,303);
 assert.equal((await a(dp+'/delivered',{confirmDelivered:'1'},ac)).status,303);
 assert.equal((await b('/api/orders/'+delivery+'/state')).json().stage,'delivered');
 assert.equal((await a(dp+'/delivered',{confirmDelivered:'1'},ac)).status,409);
 assert.equal((await b('/api/orders/'+delivery+'/state')).json().fulfilment,'delivery');
 const pickup=await newOrder(),pp='/admin/orders/'+pickup;
 assert.equal((await a(pp+'/accept',{},ac)).status,303);
 assert.equal((await a(pp+'/message',{kind:'ready'},ac)).status,303);
 assert.equal((await a(pp+'/payment',{kind:'receipt',method:'Cash',amount:'100',note:'Test pickup'},ac)).status,303);
 assert.equal((await a(pp+'/delivered',{confirmDelivered:'1'},ac)).status,303);
 assert.equal((await b('/api/orders/'+pickup+'/state')).json().fulfilment,'pickup');
 assert.match((await b('/orders/'+pickup)).text,/Not needed for pickup/);
 const approved=await newOrder();
 assert.equal((await a('/admin/orders/'+approved+'/status',{status:'Processing'},ac)).status,303);
 assert.equal((await b('/orders/'+approved+'/cancel',{confirmCancel:'1'},cc)).status,303);
 const shop=await newOrder();assert.equal((await a('/admin/orders/'+shop+'/cancel',{confirmCancel:'1'},ac)).status,303);
 const exp=await newOrder();db.prepare('UPDATE order_acceptance SET deadline_ms=? WHERE order_id=?').run(Date.now()-1,exp);
 assert.doesNotMatch((await b('/orders/'+exp)).text,/data-cancel-form/);
 assert.equal((await b('/orders/'+exp+'/cancel',{confirmCancel:'1'},cc)).status,409);
 assert.equal((await a('/admin/orders/'+exp+'/cancel',{confirmCancel:'1'},ac)).status,409);
 assert.equal((await a('/admin/orders/'+exp+'/status',{status:'Cancelled'},ac)).status,400);
 assert.equal(db.prepare('SELECT status FROM orders WHERE id=?').get(exp).status,'Cancelled');
 assert.equal((await a('/admin/orders/'+exp+'/accept',{},ac)).status,409);
 assert.match((await b('/notifications')).text,/could not accept your order within 5 minutes/);
 assert.equal(db.prepare("SELECT COUNT(*) n FROM stock_log WHERE order_id=? AND reason='Order cancelled'").get(exp).n,1);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM order_notifications WHERE order_id=? AND kind=?').get(exp,'timeout').n,1);
 assert.equal((await a(admin+'/cancel',{confirmCancel:'1'},ac)).status,303);
 assert.equal(paid(),50000);assert.match((await b(path)).text,/Refund due/);
 assert.equal((await a(admin+'/payment',{kind:'reverse',method:'Cash',amount:'500',note:'Test actual refund'},ac)).status,303);
 assert.equal(paid(),0);
 // Archive only settled orders, preserve ledger and allow restore.
 const ar='/admin/orders/archive',cr='/admin/customers/archive',cmd={action:'archive',current:password,confirm:'1'};
 assert.equal((await a(ar,{...cmd,['selected_'+delivery]:'1',['selected_'+pickup]:'1'},ac)).status,303);
 assert.equal(db.prepare("SELECT COUNT(*) n FROM record_archives WHERE kind='order'").get().n,2);
 assert.equal(db.prepare('SELECT status FROM orders WHERE id=?').get(delivery).status,'Completed');
 assert.equal(db.prepare('SELECT SUM(amount) n FROM payments WHERE order_id=?').get(delivery).n,10000);
 assert.doesNotMatch((await a('/admin/orders')).text,new RegExp('href="/admin/orders/'+delivery+'"'));
 assert.match((await a('/admin/orders?archived=1')).text,new RegExp('href="/admin/orders/'+delivery+'"'));
 assert.equal((await b('/orders/'+delivery)).status,200);
 assert.equal((await a(ar,{...cmd,action:'restore',['selected_'+delivery]:'1'},ac)).status,303);
 const open=await newOrder();assert.equal((await a(ar,{...cmd,['selected_'+open]:'1'},ac)).status,409);
 const activeOrders=(await a('/admin/orders')).text,inactiveOrders=(await a('/admin/orders?view=inactive')).text;
 assert.match(activeOrders,new RegExp('href="/admin/orders/'+open+'"'));
 assert.doesNotMatch(activeOrders,new RegExp('href="/admin/orders/'+delivery+'"'));
 assert.match(inactiveOrders,new RegExp('href="/admin/orders/'+delivery+'"'));
 assert.doesNotMatch(inactiveOrders,new RegExp('href="/admin/orders/'+open+'"'));
 assert.doesNotMatch(inactiveOrders,new RegExp('href="/admin/orders/'+pickup+'"'));
 assert.match((await a('/admin/orders?view=inactive&status=Completed')).text,new RegExp('href="/admin/orders/'+delivery+'"'));

 const otherId=db.prepare("SELECT id FROM users WHERE email='other@example.com'").get().id;
 const buyerId=db.prepare("SELECT id FROM users WHERE email='buyer@example.com'").get().id;
 assert.equal((await a(cr,{...cmd,['selected_'+buyerId]:'1'},ac)).status,409);
 db.prepare('UPDATE users SET enabled=0 WHERE id=?').run(otherId);
 assert.doesNotMatch((await a('/admin/customers')).text,new RegExp('href="/admin/customers/'+otherId+'"'));
 assert.match((await a('/admin/customers?view=inactive')).text,new RegExp('href="/admin/customers/'+otherId+'"'));
 db.prepare('UPDATE users SET enabled=1 WHERE id=?').run(otherId);
 assert.equal((await a(cr,{...cmd,['selected_'+otherId]:'1'},ac)).status,303);
 assert.equal(db.prepare('SELECT enabled FROM users WHERE id=?').get(otherId).enabled,0);
 assert.equal((await other('/login',{login:'other@example.com',password:'OtherPassword123!'})).status,401);
 assert.match((await a('/admin/customers?archived=1')).text,/Other/);
 assert.equal((await a(cr,{...cmd,action:'restore',['selected_'+otherId]:'1'},ac)).status,303);
 assert.equal((await other('/login',{login:'other@example.com',password:'OtherPassword123!'})).status,303);
 assert.equal((await staff(ar,{...cmd,['selected_'+pickup]:'1'},sc)).status,403);
 assert.equal(db.prepare("SELECT COUNT(*) n FROM record_archive_audit").get().n,5);
 }finally{db.close();}
 }finally{if(child.exitCode===null){child.kill();await once(child,'exit');}rmSync(dir,{recursive:true,force:true});}
});
