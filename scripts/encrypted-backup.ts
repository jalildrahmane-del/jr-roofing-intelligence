import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {closeSync,existsSync,fstatSync,fsyncSync,mkdtempSync,openSync,readSync,rmSync,writeSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {backupDatabase} from './backup.ts';
import {restoreDatabase} from './restore.ts';
import {publishSnapshot} from './snapshot-destination.ts';

// Format v1: authenticated header (magic + 96-bit nonce), ciphertext, 128-bit tag.
// Every archive gets a freshly generated nonce; the caller provides a 256-bit key.
const MAGIC=Buffer.from('JRBACK1\0','ascii');
const NONCE_BYTES=12;
const HEADER_BYTES=MAGIC.length+NONCE_BYTES;
const TAG_BYTES=16;
const CHUNK_BYTES=64*1024;
const MAX_PLAINTEXT_BYTES=2**36-32; // AES-GCM per-nonce message limit.
type Key=Uint8Array;

function validateKey(key:Key) {
 if(!(key instanceof Uint8Array)||key.byteLength!==32)throw Error('Encrypted backup requires an externally managed 32-byte key');
}

export function readBackupKey(path:string) {
 const fd=openSync(path,'r');
 try {
  const info=fstatSync(fd);
  if(!info.isFile()||info.size!==32)throw Error('Backup key file must contain exactly 32 raw bytes');
  if(process.platform!=='win32'&&(info.mode&0o077)!==0)throw Error('Backup key file permissions must restrict access to its owner');
  return readExact(fd,32,0);
 } finally {closeSync(fd);}
}

function writeAll(fd:number,data:Uint8Array) {
 let offset=0;
 while(offset<data.byteLength) {
  const written=writeSync(fd,data,offset,data.byteLength-offset,null);
  if(written<=0)throw Error('Encrypted backup write did not complete');
  offset+=written;
 }
}

function readExact(fd:number,size:number,position:number) {
 const buf=Buffer.alloc(size);
 let offset=0;
 while(offset<size) {
  const n=readSync(fd,buf,offset,size-offset,position+offset);
  if(n<=0)throw Error('Encrypted backup file is truncated');
  offset+=n;
 }
 return buf;
}

function transformBytes(fd:number,start:number,length:number,consume:(chunk:Buffer)=>void) {
 let position=start,remaining=length;
 while(remaining>0) {
  const amount=Math.min(CHUNK_BYTES,remaining);
  consume(readExact(fd,amount,position));
  position+=amount;
  remaining-=amount;
 }
}

function encryptFile(source:string,destination:string,key:Key) {
 const input=openSync(source,'r');
 try {
  const info=fstatSync(input);
  if(!info.isFile()||info.size>MAX_PLAINTEXT_BYTES)throw Error('Backup file exceeds encrypted archive size limit');
  const nonce=randomBytes(NONCE_BYTES);
  const header=Buffer.concat([MAGIC,nonce]);
  const cipher=createCipheriv('aes-256-gcm',key,nonce,{authTagLength:TAG_BYTES});
  cipher.setAAD(header);
  const output=openSync(destination,'wx',0o600);
  try {
   writeAll(output,header);
   transformBytes(input,0,info.size,chunk=>writeAll(output,cipher.update(chunk)));
   writeAll(output,cipher.final());
   writeAll(output,cipher.getAuthTag());
   fsyncSync(output);
  } finally {closeSync(output);}
 } finally {closeSync(input);}
}

function decryptFile(source:string,destination:string|null,key:Key) {
 const input=openSync(source,'r');
 try {
  const info=fstatSync(input);
  const length=info.size-HEADER_BYTES-TAG_BYTES;
  if(!info.isFile()||length<=0||length>MAX_PLAINTEXT_BYTES)throw Error('Invalid encrypted backup size');
  const header=readExact(input,HEADER_BYTES,0);
  if(!header.subarray(0,MAGIC.length).equals(MAGIC))throw Error('Unsupported encrypted backup format');
  const tag=readExact(input,TAG_BYTES,HEADER_BYTES+length);
  const decipher=createDecipheriv('aes-256-gcm',key,header.subarray(MAGIC.length),{authTagLength:TAG_BYTES});
  decipher.setAAD(header);
  decipher.setAuthTag(tag);
  // During restore, only private staging receives unauthenticated bytes. During
  // backup read-back validation there is no output file. Never open as SQLite
  // or publish until final() verifies the authentication tag.
  const output=destination===null?null:openSync(destination,'wx',0o600);
  try {
   transformBytes(input,HEADER_BYTES,length,chunk=>{
    const decoded=decipher.update(chunk);
    if(output!==null)writeAll(output,decoded);
   });
   let final:Buffer;
   try {final=decipher.final();}
   catch {throw Error('Encrypted backup authentication failed (wrong key or altered archive)');}
   if(output!==null){writeAll(output,final);fsyncSync(output);}
  } finally {if(output!==null)closeSync(output);}
 } finally {closeSync(input);}
}

function requireNewDestination(source:string,destination:string) {
 if(resolve(source)===resolve(destination)||existsSync(destination))throw Error('Encrypted backup destination must be a new file');
 if(!existsSync(source))throw Error('Source file does not exist');
}

/** Create a verified SQLite snapshot in private staging, encrypt, then publish only the encrypted archive. */
export function encryptedBackupDatabase(source:string,destination:string,key:Key) {
 validateKey(key);
 requireNewDestination(source,destination);
 publishSnapshot(destination,candidate=>{
  const snapshot=join(dirname(candidate),'plaintext.sqlite');
  backupDatabase(source,snapshot);
  encryptFile(snapshot,candidate,key);
  // Authenticate the entire archive from disk before its name is published.
  decryptFile(candidate,null,key);
 });
}

/** Authenticate an entire encrypted archive without creating a plaintext file.
 * This does not verify SQLite contents, operational key custody, or a restore drill. */
export function verifyEncryptedBackupArchive(source:string,key:Key) {
 validateKey(key);
 decryptFile(source,null,key);
}

/** Authenticate a complete archive before validating/restoring SQLite to an entirely new live database. */
export function restoreEncryptedDatabase(source:string,destination:string,key:Key) {
 validateKey(key);
 requireNewDestination(source,destination);
 const staging=mkdtempSync(join(dirname(resolve(destination)),'.jr-encrypted-restore-'));
 try {
  const snapshot=join(staging,'plaintext.sqlite');
  decryptFile(source,snapshot,key);
  restoreDatabase(snapshot,destination);
 } finally {rmSync(staging,{recursive:true,force:true,maxRetries:3});}
}

if(process.argv[1]&&resolve(process.argv[1])===import.meta.filename) {
 const [mode,source,destination]=process.argv.slice(2);
 if((mode!=='backup'&&mode!=='restore')||!source||!destination||process.argv.length!==5)
  throw Error('Usage: JR_BACKUP_KEY_FILE=/private/key node scripts/encrypted-backup.ts backup|restore SOURCE NEW_DESTINATION');
 const keyPath=process.env.JR_BACKUP_KEY_FILE;
 if(!keyPath)throw Error('JR_BACKUP_KEY_FILE is required; the secret itself must never be passed in arguments');
 const key=readBackupKey(keyPath);
 try {
  if(mode==='backup')encryptedBackupDatabase(source,destination,key);
  else restoreEncryptedDatabase(source,destination,key);
  console.log(mode==='backup'?'Encrypted backup created and integrity checked':'Restored to a NEW file. Existing sessions revoked. Stop the app and explicitly select the restored JR_DB after verification.');
 } finally {key.fill(0);}
}
