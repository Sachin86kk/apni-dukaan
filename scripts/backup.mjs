import {DatabaseSync,backup} from 'node:sqlite';
import {resolve} from 'node:path';
import {mkdirSync,existsSync} from 'node:fs';
const source=process.env.DB_PATH;if(!source||source===':memory:'||!existsSync(source))throw Error('Set DB_PATH to an existing persistent database');
const dest=resolve(process.argv[2]||'backups');mkdirSync(dest,{recursive:true,mode:0o700});
const file=resolve(dest,'dukaan-'+new Date().toISOString().replace(/[:.]/g,'-')+'.sqlite');
const db=new DatabaseSync(source,{readOnly:true});try{await backup(db,file);}finally{db.close();}
const check=new DatabaseSync(file,{readOnly:true});try{if(check.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('Backup integrity check failed');}finally{check.close();}console.log('Verified SQLite snapshot:',file);
