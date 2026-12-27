import {randomInt,randomBytes,createHmac,timingSafeEqual} from 'node:crypto';

// Only the authentication template goes to Meta. No third-party gateway.
export function metaSender(env,request=fetch){
  const {WA_GRAPH_VERSION:version,WA_PHONE_NUMBER_ID:id,WA_TOKEN:token,
    WA_TEMPLATE:name,WA_LANGUAGE:code='en_US'}=env;
  if(!/^v\d+\.\d+$/.test(version||'')||!/^\d+$/.test(id||'')||!token||
    !/^[a-z0-9_]+$/.test(name||'')||!/^[a-z]{2,3}(_[A-Z]{2})?$/.test(code))return null;
  return async (mobile,otp)=>{
    const parameters=[{type:'text',text:otp}];
    const response=await request('https://graph.facebook.com/'+version+'/'+id+'/messages',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify({messaging_product:'whatsapp',to:'91'+mobile,type:'template',
        template:{name,language:{code},components:[
          {type:'body',parameters},{type:'button',sub_type:'url',index:'0',parameters}
        ]}})
    });
    if(!response.ok||!(await response.json()).messages?.[0]?.id)throw Error('Send failed');
  };
}

export function challenges(now=Date.now){
  const key=randomBytes(32), pending=new Map(), cooldown=new Map();
  const digest=(scope,code)=>createHmac('sha256',key).update(scope+'|'+code).digest();
  return {
    async send(scope,recipient,deliver){
      const t=now();
      for(const [k,r] of pending)if(r.until<=t)pending.delete(k);
      for(const [k,end] of cooldown)if(end<=t)cooldown.delete(k);
      if(cooldown.has(recipient)||pending.size>=5000||cooldown.size>=5000)return false;
      cooldown.set(recipient,t+60000);
      pending.delete(scope);
      const otp=String(randomInt(100000,1000000));
      await deliver(recipient,otp);
      pending.set(scope,{hash:digest(scope,otp),until:now()+300000,tries:5});
      return true;
    },
    verify(scope,code){
      const r=pending.get(scope);
      if(!r||r.until<=now()){pending.delete(scope);return false;}
      const ok=typeof code==='string'&&/^\d{6}$/.test(code)&&timingSafeEqual(digest(scope,code),r.hash);
      if(ok||--r.tries===0)pending.delete(scope);
      return ok;
    }
  };
}
