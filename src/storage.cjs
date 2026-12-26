"use strict";
const {validateConfig}=require("./firebase.cjs");
const utf=s=>new TextEncoder().encode(s);
const digest=async s=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",utf(s))),b=>b.toString(16).padStart(2,"0")).join("");
const object=x=>x && typeof x==="object" && !Array.isArray(x);
function validate(data){
    if(!object(data)||!object(data.accounts)||!object(data.config))throw Error("Повреждены настройки Redflag");
    if(Object.keys(data.config).length)validateConfig(data.config);
    for(const a of Object.values(data.accounts)){
        if(!object(a)||!Array.isArray(a.groups)||!object(a.cache)||!object(a.overrides)||
           a.groups.some(g=>!g||typeof g.id!=="string"||typeof g.enabled!=="boolean"))throw Error("Повреждены данные групп");
    }
}
function openDB(name){
    return new Promise((resolve,reject)=>{
        const req=indexedDB.open(name,1);
        req.onupgradeneeded=()=>req.result.createObjectStore("state");
        req.onsuccess=()=>resolve(req.result);
        req.onerror=()=>reject(req.error);
    });
}
class Storage {
    constructor(folder,name="RedflagAutoMute-v1"){
        this.fs=require("fs");
        this.file=require("path").join(folder,"RedflagAutoMute.config.json");
        this.name=name;
        this.queue=Promise.resolve();
    }
    transaction(write){
        return new Promise((resolve,reject)=>{
            const tx=this.db.transaction("state",write?"readwrite":"readonly");
            const store=tx.objectStore("state");
            const reads={};
            if(write)for(const [k,v] of Object.entries(write))store.put(v,k);
            else for(const k of ["key","vault","head","copy0","copy1","copy2"])reads[k]=store.get(k);
            tx.onabort=()=>reject(tx.error||Error("Ошибка хранилища Redflag"));
            tx.oncomplete=()=>resolve(Object.fromEntries(Object.entries(reads).map(([k,r])=>[k,r.result])));
        });
    }
    replace(text){
        const tmp=this.file+".new";
        this.fs.writeFileSync(tmp,text,"utf8");
        this.fs.renameSync(tmp,this.file);
    }
    async load(){
        this.db=await openDB(this.name);
        const state=await this.transaction();
        this.key=state.key||await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
        let raw=null;
        if(this.fs.existsSync(this.file))raw=this.fs.readFileSync(this.file,"utf8");
        if(state.head===undefined){
            const data=raw===null?{config:{},accounts:{}}:JSON.parse(raw.replace(/^\uFEFF/,""));
            if(!object(data))throw Error("Повреждён конфиг Redflag");
            data.config??={};data.accounts??={};
            validate(data);
            this.head=-1;
            await this.save(data.config,data.accounts);
            return data;
        }
        let data;
        for(let i=0;i<3;i++){
            const slot=(state.head+3-i)%3, copy=state["copy"+slot];
            if(!copy||await digest(copy.text)!==copy.hash)continue;
            try{const parsed=JSON.parse(copy.text);validate(parsed);data=parsed;this.head=slot;this.last=copy.text;break;}catch{}
        }
        if(!data)throw Error("Нет исправных резервных копий Redflag");
        const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:state.vault.iv},this.key,state.vault.bytes);
        const sessions=JSON.parse(new TextDecoder().decode(plain));
        for(const [id,a] of Object.entries(data.accounts)){
            const saved=sessions[id];
            if(saved && saved.project===data.config.databaseURL && saved.session.uid===a.firebaseUid)a.session=saved.session;
        }
        if(raw!==this.last){this.replace(this.last);this.restored=true;}
        return data;
    }
    save(config,accounts){
        validate({config,accounts});
        const clean={},sessions={};
        for(const [id,a] of Object.entries(accounts)){
            const {session,...rest}=a;
            clean[id]=rest;
            if(session && a.project===config.databaseURL && session.uid===a.firebaseUid)sessions[id]={project:a.project,session};
        }
        const text=JSON.stringify({config,accounts:clean}),secret=JSON.stringify(sessions);
        const commit=async()=>{
            const iv=crypto.getRandomValues(new Uint8Array(12));
            const bytes=await crypto.subtle.encrypt({name:"AES-GCM",iv},this.key,utf(secret));
            const changes={vault:{iv,bytes}};
            if(text!==this.last){
                changes.head=(this.head+1)%3;
                changes["copy"+changes.head]={text,hash:await digest(text)};
            }
            if(this.head===-1)changes.key=this.key;
            await this.transaction(changes);
            if(changes.head!==undefined){
                this.head=changes.head;this.last=text;this.replace(text);
            }
        };
        this.queue=this.queue.catch(()=>{}).then(commit);
        return this.queue;
    }
}
module.exports={Storage};
