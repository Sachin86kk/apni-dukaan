import makeSocket,{Browsers,useSqliteAuthState} from '@whiskeysockets/baileys';
import pino from 'pino';
import {chmodSync,existsSync,mkdirSync,rmSync} from 'node:fs';
import {dirname,resolve} from 'node:path';

const silent=pino({level:'silent'});
function timed(promise,ms){
 let timer;
 return Promise.race([promise,new Promise((_,reject)=>{
   timer=setTimeout(()=>reject(Error('WhatsApp timeout')),ms);
 })]).finally(()=>clearTimeout(timer));
}

// A single owner-managed device. Never register chat handlers or export session data.
export async function linkedDevice(shopPath,create=makeSocket){
 const dir=resolve(dirname(shopPath),'.wa-device');
 const file=shopPath===':memory:'?':memory:':resolve(dir,'device.sqlite');
 let socket,auth,retry,expiry,attempt=0,busy=false,status='Not paired';
 const ready=()=>status==='Connected'&&!!socket;
 async function load(){
   if(file!==':memory:'){
     mkdirSync(dir,{recursive:true,mode:0o700});
     chmodSync(dir,0o700);
   }
   auth=await useSqliteAuthState({dbPath:file,driver:'node:sqlite'});
 }
 function stop(){
   clearTimeout(retry);clearTimeout(expiry);
   const old=socket;socket=null;
   try{Promise.resolve(old?.end(undefined)).catch(()=>{});}catch{}
 }
 function clear(){
   stop();
   auth?.close();auth=null;
   if(file!==':memory:')for(const suffix of ['','-wal','-shm','-journal'])rmSync(file+suffix,{force:true});
   status='Not paired';attempt=0;
 }
 function connect(phone){
   status=phone?'Pairing':'Connecting';
   const s=create({auth:auth.state,logger:silent,browser:Browsers.ubuntu('Chrome'),
     syncFullHistory:false,shouldSyncHistoryMessage:()=>false,markOnlineOnConnect:false,
     emitOwnEvents:false,enableRecentMessageCache:false,connectTimeoutMs:15000,
     defaultQueryTimeoutMs:15000});
   socket=s;
   let resolveCode,rejectCode,requested=false;
   const code=phone?new Promise((resolve,reject)=>{resolveCode=resolve;rejectCode=reject;}):null;
   s.ev.on('creds.update',()=>{
     if(socket===s)auth.saveCreds().catch(()=>{
       if(socket===s){stop();status='Storage error';rejectCode?.(Error('Storage error'));}
     });
   });
   s.ev.on('connection.update',update=>{
     if(socket!==s)return;
     if(phone&&update.qr&&!requested){
       requested=true;
       s.requestPairingCode(phone).then(resolveCode,rejectCode);
     }
     if(update.isNewLogin)clearTimeout(expiry);
     if(update.connection==='open'){
       clearTimeout(expiry);status='Connected';attempt=0;
     }
     if(update.connection!=='close')return;
     socket=null;
     rejectCode?.(Error('Connection closed'));
     const reason=update.lastDisconnect?.error?.output?.statusCode;
     if(reason===401||(!auth.state.creds.account&&reason!==515)){
       clearTimeout(expiry);status='Pairing ended';return;
     }
     clearTimeout(expiry);
     if([403,411,440,500].includes(reason)||attempt>=6){status='Disconnected';return;}
     status='Reconnecting';
     retry=setTimeout(()=>{
       try{connect();}catch{status='Disconnected';}
     },Math.min(30000,1000*2**attempt++));
     retry.unref();
   });
   return code;
 }
 if(file!==':memory:'&&existsSync(file)){
   try{
     await load();
     if(auth.state.creds.account)connect();
     else clear();
   }catch{status='Storage or connection error';}
 }
 return {
   ready,status:()=>status,
   async pair(phone){
     if(busy||!['Not paired','Pairing ended'].includes(status)||!/^91[6-9]\d{9}$/.test(phone))throw Error('Unavailable');
     busy=true;
     try{
       clear();await load();
       const code=await timed(connect(phone),20000);
       if(!socket||!code)throw Error('Pairing ended');
       if(!ready()&&!auth.state.creds.account){
         status='Waiting for phone';
         expiry=setTimeout(()=>{if(!ready()&&!auth.state.creds.account)clear();},120000);
         expiry.unref();
       }
       return code;
     }catch{clear();throw Error('Pairing failed');}
     finally{busy=false;}
   },
   async disconnect(){
     if(busy)throw Error('Busy');
     busy=true;
     try{
       if(ready())await timed(socket.logout(),8000).catch(()=>{});
       clear();
     }finally{busy=false;}
   },
   async send(mobile,otp){
     if(!ready()||!/^\d{10}$/.test(mobile)||!/^\d{6}$/.test(otp))throw Error('Unavailable');
     const result=await timed(socket.sendMessage('91'+mobile+'@s.whatsapp.net',{
       text:'Apni Dukaan verification code: '+otp+'. Valid for 5 minutes. Do not share it with anyone.'
     }),15000);
     if(!result?.key?.id)throw Error('Send failed');
   }
 };
}
