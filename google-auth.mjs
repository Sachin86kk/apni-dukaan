import {createPublicKey,verify as verifySignature} from 'node:crypto';

// Fixed Google endpoints, no caller-supplied key URLs. Never persist access or ID tokens.
export function validateGoogleIdToken(jwt,jwks,clientId,nonce,now=Math.floor(Date.now()/1000)){
 if(typeof jwt!=='string'||jwt.length>16384)throw Error('Invalid identity token');
 const parts=jwt.split('.');if(parts.length!==3||parts.some(p=>!/^[A-Za-z0-9_-]+$/.test(p)))throw Error('Invalid identity token');
 const header=JSON.parse(Buffer.from(parts[0],'base64url').toString('utf8'));
 if(header.alg!=='RS256'||typeof header.kid!=='string'||header.crit!==undefined)throw Error('Invalid signature algorithm');
 const jwk=jwks.keys?.find(k=>k.kid===header.kid&&k.kty==='RSA'&&(!k.alg||k.alg==='RS256')&&(!k.use||k.use==='sig'));
 if(!jwk||!verifySignature('RSA-SHA256',Buffer.from(parts[0]+'.'+parts[1]),createPublicKey({key:jwk,format:'jwk'}),Buffer.from(parts[2],'base64url')))throw Error('Invalid token signature');
 const p=JSON.parse(Buffer.from(parts[1],'base64url').toString('utf8'));
 if(!['https://accounts.google.com','accounts.google.com'].includes(p.iss)||p.aud!==clientId||(p.azp!==undefined&&p.azp!==clientId)||p.nonce!==nonce||!Number.isSafeInteger(p.exp)||!Number.isSafeInteger(p.iat)||p.exp<=now||p.iat>now+60||p.iat<now-600||p.exp<=p.iat||typeof p.sub!=='string'||!p.sub||p.sub.length>255||p.email_verified!==true||typeof p.email!=='string')throw Error('Invalid identity claims');
 return {sub:p.sub,email:p.email,name:typeof p.name==='string'?p.name:''};
}
let cachedKeys=null,keysExpire=0;
async function keys(refresh=false){if(!refresh&&cachedKeys&&Date.now()<keysExpire)return cachedKeys;const r=await fetch('https://www.googleapis.com/oauth2/v3/certs',{signal:AbortSignal.timeout(10000),redirect:'error'});if(!r.ok)throw Error('Google signing keys unavailable');const j=await r.json();if(!Array.isArray(j.keys)||!j.keys.length)throw Error('Invalid signing keys');cachedKeys=j;const age=Number(r.headers.get('cache-control')?.match(/max-age=(\d+)/)?.[1]||300);keysExpire=Date.now()+Math.min(3600,age)*1000;return j;}
export async function googleIdentity({code,clientId,clientSecret,redirectUri,verifier,nonce}){
 const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({code,client_id:clientId,client_secret:clientSecret,redirect_uri:redirectUri,grant_type:'authorization_code',code_verifier:verifier}),signal:AbortSignal.timeout(15000),redirect:'error'});if(!r.ok)throw Error('Google token exchange failed');const j=await r.json();const jwks=await keys();try{return validateGoogleIdToken(j.id_token,jwks,clientId,nonce);}catch{if(typeof j.id_token!=='string')throw Error('Missing identity token');return validateGoogleIdToken(j.id_token,await keys(true),clientId,nonce);}
}
