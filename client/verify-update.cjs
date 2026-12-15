const fs=require("fs"),crypto=require("crypto"),assert=require("assert");
const cfg=require("./src-tauri/tauri.conf.json");
const path="./src-tauri/target/release/bundle/updates/"+cfg.version+"/";
const manifest=require(path+"latest.json");
assert.equal(manifest.version,cfg.version);
assert.equal(manifest.platforms["windows-x86_64"].url,
  "https://github.com/3ATOHIPOBAH/ECHO/releases/download/v"+cfg.version+"/ECHO-x64-setup.exe");
const decode=v=>Buffer.from(v,'base64');
const pub=decode(decode(cfg.plugins.updater.pubkey).toString().split('\n')[1]);
const [,signature,comment,globalSig]=decode(manifest.platforms['windows-x86_64'].signature).toString().split('\n');
const packet=decode(signature);
assert(packet.subarray(2,10).equals(pub.subarray(2,10)));
const key=crypto.createPublicKey({key:Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),pub.subarray(10)]),format:'der',type:'spki'});
const bytes=fs.readFileSync(path+'ECHO-x64-setup.exe');
const digest=crypto.createHash('blake2b512').update(bytes).digest();
assert(crypto.verify(null,digest,key,packet.subarray(10)));
digest[0] ^= 1;
assert(!crypto.verify(null,digest,key,packet.subarray(10)));
assert(crypto.verify(null,Buffer.concat([packet.subarray(10),Buffer.from(comment.slice(17))]),key,decode(globalSig)));
assert(comment.includes('version:'+cfg.version));
console.log('Verified installer signature + version',cfg.version)
