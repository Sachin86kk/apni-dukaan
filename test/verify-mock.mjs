// Test-only mock, never loaded in the production server command.
const pending=new Set();
globalThis.fetch=async(url,opts)=>{
 const target=new URL(url);if(target.hostname!=='verify.twilio.com')throw Error('Unexpected test network');
 const n=opts.body.get('To');
 if(target.pathname.endsWith('/Verifications')){pending.add(n);return Response.json({status:'pending'});}
 if(target.pathname.endsWith('/VerificationCheck')){const ok=pending.has(n)&&opts.body.get('Code')==='123456';if(ok)pending.delete(n);return Response.json({status:ok?'approved':'pending'});}
 throw Error('Unexpected verification endpoint');
};
