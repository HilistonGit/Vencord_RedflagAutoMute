const {test}=require("node:test"),assert=require("node:assert/strict");
const fs=require("fs"),path=require("path"),os=require("os");
require("fake-indexeddb/auto");
const {Storage}=require("../src/storage.cjs");
test("recover corrupt config, rotate three copies, preserve logout",async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"rfam-test-"));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const name=crypto.randomUUID(), open=()=>new Storage(dir,name);
 const db=open(), config={databaseURL:"https://demo.firebaseio.com",apiKey:"example-project-key-12345"};
 const a={groups:[{id:"g",enabled:true}],project:config.databaseURL,cache:{},overrides:{person:"allow"},firebaseUid:"u",session:{uid:"u",refreshToken:"fake-refresh",idToken:"fake-id"}};
 const accounts={self:a};
 fs.writeFileSync(db.file,JSON.stringify({config,accounts}));
 assert.deepEqual(await db.load(),{config,accounts});
 for(let i=1;i<=4;i++){a.setting=i;await db.save(config,accounts);}
 const state=await db.transaction();
 assert.equal(state.key.extractable,false);
 assert.doesNotMatch(JSON.stringify(state)+fs.readFileSync(db.file,"utf8"),/fake-refresh|fake-id/);
 assert.deepEqual([0,1,2].map(i=>JSON.parse(state["copy"+i].text).accounts.self.setting).sort(),[2,3,4]);
 for(const bad of [Buffer.alloc(823529),"{","{}",null]){
   if(bad===null)fs.unlinkSync(db.file);else fs.writeFileSync(db.file,bad);
   assert.deepEqual(await open().load(),{config,accounts});
   assert.equal(JSON.parse(fs.readFileSync(db.file)).accounts.self.setting,4);
 }
 await db.transaction({["copy"+state.head]:{text:"{}",hash:"bad"}});
 const next=open(), recovered=await next.load();
 assert.equal(recovered.accounts.self.setting,3);
 assert.deepEqual(recovered.accounts.self.session,a.session);
 recovered.accounts.self.session=null;
 await next.save(config,recovered.accounts);
 fs.writeFileSync(db.file,"broken");
 assert.ok(!(await open().load()).accounts.self.session);
});
