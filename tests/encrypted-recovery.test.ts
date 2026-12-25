import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import fs,{chmodSync,existsSync,mkdtempSync,readFileSync,readdirSync,rmSync,statSync,writeFileSync} from 'node:fs';
import {syncBuiltinESMExports} from 'node:module';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Store} from '../server/store.ts';
import {encryptedBackupDatabase,readBackupKey,restoreEncryptedDatabase} from '../scripts/encrypted-backup.ts';

const noStaging=(dir:string)=>assert.equal(readdirSync(dir).some(name=>name.startsWith('.jr-snapshot-')||name.startsWith('.jr-encrypted-restore-')),false);

test('encrypted WAL snapshot preserves evidence and data on restore and revokes sessions',()=>{
 const dir=mkdtempSync(join(tmpdir(),'jr-encrypted-roundtrip-'));
 const live=join(dir,'live.sqlite'),archive=join(dir,'backup.jrenc'),second=join(dir,'second.jrenc'),restored=join(dir,'restored.sqlite');
 const key=randomBytes(32),store=new Store(live);
 try {
  store.addUser('owner','encrypted-test-password','manager');
  const token=store.login('owner','encrypted-test-password')!;
  const user=store.user(token)!;
  const project=store.project(user,{name:'Synthetic roof for encrypted recovery',area:42});
  // Larger than a chunk to exercise the streaming implementation.
  const evidence=randomBytes(140000);
  store.db.prepare('INSERT INTO evidence(id,pid,mime,bytes,sha256) VALUES(?,?,?,?,?)').run('synthetic-photo',project.id,'image/jpeg',evidence,createHash('sha256').update(evidence).digest('hex'));
  encryptedBackupDatabase(live,archive,key);
  encryptedBackupDatabase(live,second,key);
  const ciphertext=readFileSync(archive);
  assert.equal(ciphertext.subarray(0,8).toString('ascii'),'JRBACK1\0');
  assert.notDeepEqual(ciphertext.subarray(8,20),readFileSync(second).subarray(8,20),'archive nonce must be fresh');
  assert.equal(ciphertext.includes(Buffer.from('SQLite format 3')),false);
  assert.equal(ciphertext.includes(Buffer.from('Synthetic roof for encrypted recovery')),false);
  if(process.platform!=='win32')assert.equal(statSync(archive).mode&0o777,0o600);
  restoreEncryptedDatabase(archive,restored,key);
  const recovered=new Store(restored);
  try {
   assert.equal(recovered.user(token),null);
   const newToken=recovered.login('owner','encrypted-test-password')!;
   assert.ok(newToken);
   assert.equal(recovered.snapshot(recovered.user(newToken)!).projects[0].name,'Synthetic roof for encrypted recovery');
   const row=recovered.db.prepare('SELECT bytes FROM evidence WHERE id=?').get('synthetic-photo') as {bytes:Uint8Array};
   assert.deepEqual(Buffer.from(row.bytes),evidence);
  } finally {recovered.close();}
  assert.throws(()=>encryptedBackupDatabase(live,archive,key),/new file/);
  assert.throws(()=>restoreEncryptedDatabase(archive,restored,key),/new file/);
  noStaging(dir);
 } finally {store.close();key.fill(0);rmSync(dir,{recursive:true,force:true});}
});

test('wrong key, ciphertext/header/tag changes and truncation never publish a recovery database',()=>{
 const dir=mkdtempSync(join(tmpdir(),'jr-encrypted-tamper-'));
 const source=join(dir,'source.sqlite'),archive=join(dir,'backup.jrenc'),destination=join(dir,'restored.sqlite');
 const key=randomBytes(32);new Store(source).close();
 try {
  encryptedBackupDatabase(source,archive,key);
  const original=readFileSync(archive);
  assert.throws(()=>restoreEncryptedDatabase(archive,destination,randomBytes(32)),/authentication failed/);
  assert.equal(existsSync(destination),false);
  noStaging(dir);
  for(const offset of [0,8,20,original.length-1]) {
   const altered=Buffer.from(original);altered[offset]^=1;
   const bad=join(dir,'altered-'+offset+'.jrenc');writeFileSync(bad,altered);
   assert.throws(()=>restoreEncryptedDatabase(bad,destination,key),/authentication failed|Unsupported encrypted backup format/);
   assert.equal(existsSync(destination),false);
   noStaging(dir);
  }
  const truncated=join(dir,'truncated.jrenc');writeFileSync(truncated,original.subarray(0,-6));
  assert.throws(()=>restoreEncryptedDatabase(truncated,destination,key),/authentication failed|truncated|Invalid encrypted backup size/);
  assert.equal(existsSync(destination),false);
  const appended=join(dir,'appended.jrenc');writeFileSync(appended,Buffer.concat([original,Buffer.of(0)]));
  assert.throws(()=>restoreEncryptedDatabase(appended,destination,key),/authentication failed/);
  assert.equal(existsSync(destination),false);
  noStaging(dir);
 } finally {key.fill(0);rmSync(dir,{recursive:true,force:true});}
});

test('alteration during encrypted archive staging is detected before publication',t=>{
 const dir=mkdtempSync(join(tmpdir(),'jr-encrypted-readback-'));
 const source=join(dir,'source.sqlite'),destination=join(dir,'backup.jrenc');
 const key=randomBytes(32);
 new Store(source).close();
 const sync=fs.fsyncSync;
 let altered=false;
 const mocked=t.mock.method(fs,'fsyncSync',(fd:number)=>{
  sync(fd);
  const staging=readdirSync(dir).find(name=>name.startsWith('.jr-snapshot-'));
  if(!staging||altered)return;
  const candidate=join(dir,staging,'snapshot.sqlite');
  if(!existsSync(candidate))return;
  const data=readFileSync(candidate);
  if(data.subarray(0,8).toString('ascii')!=='JRBACK1\0')return;
  data[20]^=1;writeFileSync(candidate,data);
  altered=true;
 });
 syncBuiltinESMExports();
 try {
  assert.throws(()=>encryptedBackupDatabase(source,destination,key),/authentication failed/);
  assert.ok(altered);
  assert.equal(existsSync(destination),false);
  noStaging(dir);
 } finally {
  mocked.mock.restore();syncBuiltinESMExports();key.fill(0);rmSync(dir,{recursive:true,force:true});
 }
});

test('invalid keys and corrupt source fail closed before creating an archive',()=>{
 const dir=mkdtempSync(join(tmpdir(),'jr-encrypted-invalid-'));
 const source=join(dir,'bad.sqlite'),dest=join(dir,'backup.jrenc');
 try {
  writeFileSync(source,'not a SQLite database');
  assert.throws(()=>encryptedBackupDatabase(source,dest,Buffer.alloc(31)),/32-byte key/);
  assert.throws(()=>encryptedBackupDatabase(source,dest,randomBytes(32)));
  assert.equal(existsSync(dest),false);noStaging(dir);
 } finally {rmSync(dir,{recursive:true,force:true});}
});

test('encrypted backup refuses tampered evidence before publishing an archive',()=>{
 const dir=mkdtempSync(join(tmpdir(),'jr-encrypted-evidence-'));
 const source=join(dir,'source.sqlite'),dest=join(dir,'backup.jrenc'),store=new Store(source);
 try {
  store.addUser('owner','evidence-test-password','manager');
  const user=store.user(store.login('owner','evidence-test-password')!)!;
  const project=store.project(user,{name:'Evidence verification',area:42});
  store.db.prepare('INSERT INTO evidence(id,pid,mime,bytes,sha256) VALUES(?,?,?,?,?)').run('photo',project.id,'image/jpeg',Buffer.from('changed'),createHash('sha256').update('original').digest('hex'));
  assert.throws(()=>encryptedBackupDatabase(source,dest,randomBytes(32)),/evidence integrity/);
  assert.equal(existsSync(dest),false);noStaging(dir);
 } finally {store.close();rmSync(dir,{recursive:true,force:true});}
});

test('externally managed key file rejects missing, unexpected size and insecure POSIX permissions',()=>{
 const dir=mkdtempSync(join(tmpdir(),'jr-encrypted-key-'));
 const path=join(dir,'key');
 try {
  assert.throws(()=>readBackupKey(path));
  writeFileSync(path,Buffer.alloc(31),{mode:0o600});
  assert.throws(()=>readBackupKey(path),/exactly 32 raw bytes/);
  const key=randomBytes(32);writeFileSync(path,key);
  if(process.platform!=='win32'){
   chmodSync(path,0o644);
   assert.throws(()=>readBackupKey(path),/restrict access/);
   chmodSync(path,0o600);
  }
  assert.deepEqual(readBackupKey(path),key);
  key.fill(0);
 } finally {rmSync(dir,{recursive:true,force:true});}
});

for(const method of ['backup','restore'] as const){
 test('encrypted '+method+' preserves a competing destination without overwriting it',t=>{
  const dir=mkdtempSync(join(tmpdir(),'jr-encrypted-race-'));
  const source=join(dir,'source.sqlite'),archive=join(dir,'archive.jrenc'),destination=join(dir,'destination');
  const key=randomBytes(32),competing=Buffer.from('competing data');
  new Store(source).close();
  if(method==='restore')encryptedBackupDatabase(source,archive,key);
  const check=fs.existsSync;
  let competed=false;
  const mocked=t.mock.method(fs,'existsSync',(path:Parameters<typeof fs.existsSync>[0])=>{
   const found=check(path);
   if(path===destination&&!found&&!competed){
    writeFileSync(destination,competing,{flag:'wx'});competed=true;
   }
   return found;
  });
  syncBuiltinESMExports();
  try {
   assert.throws(()=>method==='backup'?encryptedBackupDatabase(source,destination,key):restoreEncryptedDatabase(archive,destination,key),/new file/);
   assert.ok(competed);
   assert.deepEqual(readFileSync(destination),competing);
   noStaging(dir);
  }finally{
   mocked.mock.restore();syncBuiltinESMExports();key.fill(0);rmSync(dir,{recursive:true,force:true});
  }
 });
}
