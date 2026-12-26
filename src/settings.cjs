"use strict";
const { summarize } = require("./core.cjs");
const {makeInvite,makeDatabaseInvite,parseImport}=require("./transfer.cjs");

const CSS = `
.rf-settings{font-family:var(--font-primary,gg sans,sans-serif);color:var(--text-normal);line-height:1.45;padding:8px;min-width:0;width:min(760px,82vw);max-width:100%}
.rf-settings *{box-sizing:border-box}.rf-settings h2{font-size:20px;color:var(--header-primary);margin:0 0 4px}.rf-settings h3{font-size:16px;margin:0 0 8px;color:var(--header-primary)}
.rf-settings hr{border:0;border-top:1px solid var(--background-modifier-accent,#3f4147);margin:20px 0}.rf-settings p{margin:6px 0 16px;color:var(--text-muted)}.rf-settings nav{display:flex;gap:4px;border-bottom:1px solid var(--background-modifier-accent,rgba(128,128,128,.25));margin:20px 0;padding-bottom:8px;flex-wrap:wrap}
.rf-settings button:not(.bd-button){font:inherit;cursor:pointer;border:0;border-radius:4px;padding:9px 14px;background:var(--button-secondary-background,#4e5058);color:var(--button-secondary-text,#fff)}
.rf-settings button:not(.bd-button):hover{background:var(--button-secondary-background-hover,#6d6f78)}.rf-settings button:disabled{opacity:.5;cursor:default}
[role="dialog"]:has(.rf-settings){width:min(860px,94vw)!important;max-width:94vw!important}.rf-settings .steps{display:flex;gap:8px;margin:16px 0;list-style:none;padding:0}.rf-settings .steps li{flex:1;padding:10px;border-radius:8px;background:var(--background-secondary);color:var(--text-muted)}.rf-settings .steps li[aria-current="step"]{background:var(--brand-500,#5865f2);color:white}
.rf-settings details{margin:12px 0}.rf-settings summary{cursor:pointer;color:var(--header-primary);padding:8px 0;font-weight:600}
.rf-settings button.primary:not(.bd-button){background:var(--brand-500,#5865f2);color:white}.rf-settings .danger{color:var(--text-danger,#ed4245)}
.rf-settings nav button:not(.bd-button){background:transparent;color:var(--interactive-normal)}.rf-settings nav button:not(.bd-button)[aria-selected=true]{background:var(--background-modifier-selected,rgba(255,255,255,.12));color:var(--interactive-active,#fff)}
.rf-settings .row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.rf-settings .spread{justify-content:space-between}.rf-settings .stack{display:grid;gap:12px}
.rf-settings .card{background:var(--background-secondary);border:1px solid var(--background-modifier-accent,rgba(128,128,128,.25));border-radius:8px;padding:16px;margin-bottom:12px}
.rf-settings label.field{display:grid;gap:6px;font-size:12px;font-weight:600;color:var(--header-secondary);margin:14px 0}
.rf-settings input:not([type=checkbox]),.rf-settings textarea{font:inherit;font-size:14px;color:var(--text-normal);background:var(--input-background,var(--background-tertiary));border:1px solid transparent;border-radius:4px;padding:10px;width:100%}
.rf-settings input:focus,.rf-settings textarea:focus{outline:2px solid var(--text-link,#00a8fc)}.rf-settings textarea{resize:vertical;min-height:80px}
.rf-settings .switch{display:flex;justify-content:space-between;gap:20px;border-bottom:1px solid var(--background-modifier-accent,rgba(128,128,128,.25));padding:16px 0;align-items:center}
.rf-settings .switch small{display:block;color:var(--text-muted);margin-top:4px}.rf-settings .rf-fallback-switch{appearance:none;flex-shrink:0;width:40px;height:24px;border-radius:14px;background:var(--interactive-muted,#80848e);position:relative;cursor:pointer;margin:0}
.rf-settings .rf-fallback-switch:checked{background:var(--status-positive,#23a55a)}.rf-settings .rf-fallback-switch:after{content:'';position:absolute;background:white;width:18px;height:18px;border-radius:50%;top:3px;left:3px}.rf-settings .rf-fallback-switch:checked:after{left:19px}
.rf-settings small,.rf-settings .muted{color:var(--text-muted)}.rf-settings code{font-size:12px;overflow-wrap:anywhere}.rf-settings .notice{padding:12px;border-left:3px solid var(--brand-500,#5865f2);background:var(--background-secondary);margin:12px 0}.rf-settings .error{border-color:var(--text-danger,#ed4245);color:var(--text-danger)}
`;

function settingsPanel(plugin, parseInvite) {
    const R = BdApi.React, h = R.createElement;
    function Settings() {
        const [tab, setTab] = R.useState(plugin.account?.session ? "groups" : "connect");
        const [selected, select] = R.useState(null);
        const [flow, setFlow] = R.useState(null);
        const [accountMode,setAccountMode]=R.useState(plugin.client && !plugin.pendingInvite ? "login" : "register");
        const [form, setForm] = R.useState({});
        const [busy, setBusy] = R.useState(false);
        const [transfer,setTransfer]=R.useState(null);
        const [exportOptions,setExportOptions]=R.useState({includeZeroVolume:false,includeBlocked:false});
        const [message, setMessage] = R.useState(null);
        const [, render] = R.useReducer(n=>n+1,0);
        const live = R.useRef(true);
        R.useEffect(()=>{live.current=true;const timer=setInterval(()=>render(),3000);return()=>{live.current=false;clearInterval(timer);};},[]);
        const account = plugin.account;
        if (!account) return h("p",null,"Включите плагин и войдите в Discord.");
        const epoch = plugin.epoch;
        const run = async fn => {
            if(busy || epoch!==plugin.epoch) return;
            setBusy(true);setMessage(null);
            try {await fn();} catch(e) {plugin.diagnostics?.record("settings-action",e);if(live.current)setMessage(e.message || String(e));}
            finally {if(live.current){setBusy(false);render();}}
        };
        const btn=(label,fn,kind="")=>h(BdApi.Components?.Button || "button",{type:"button",className:BdApi.Components?.Button ? "" : kind,color:kind==="primary"?"bd-button-color-brand":kind==="danger"?"bd-button-color-red":"bd-button-color-primary",size:"bd-button-small",disabled:busy,onClick:()=>run(fn)},label);
        const text=s=>h("p",null,s);
        const card=(...children)=>h("section",{className:"card"},...children);
        const row=(...children)=>h("div",{className:"row"},...children);
        const field=(key,label,type="text",hint="")=>h("label",{className:"field"},label,h("input",{type,disabled:busy,value:form[key]||"",autoComplete:type==="password"?"new-password":"off",onChange:e=>setForm({...form,[key]:e.target.value}),onKeyDown:e=>e.stopPropagation(),placeholder:hint}));
        const toggle=(label,description,value,change)=>h("label",{className:"switch"},h("span",null,label,h("small",null,description)),BdApi.Components?.SwitchInput ? h(BdApi.Components.SwitchInput,{value:!!value,disabled:busy,onChange:v=>{change(v);render();}}) : h("input",{className:"rf-fallback-switch",type:"checkbox",role:"switch",disabled:busy,checked:!!value,onChange:e=>{change(e.target.checked);render();}}));
        const go=(next)=>{setFlow(next);setForm({});setTransfer(null);setMessage(null);};
        const saveExport=async(data,name)=>{ if(!globalThis.DiscordNative?.fileManager?.saveWithDialog)throw Error("Диалог сохранения недоступен. Скопируйте JSON из поля ниже."); await DiscordNative.fileManager.saveWithDialog(new TextEncoder().encode(data),name); };
        const join=async data=>{
            if(!data.code)throw Error("Это приглашение к базе. Для вступления в группу попросите отдельное приглашение группы.");
            if(data.databaseURL!==plugin.client.config.databaseURL || data.apiKey!==plugin.client.config.apiKey) throw Error("Это приглашение из другой базы. Сначала выйдите из аккаунта в разделе «Подключение».");
            const id=await plugin.client.joinGroup(data.code);
            if(epoch!==plugin.epoch)return;
            if(!account.groups.some(g=>g.id===id))account.groups.push({id,name:id.slice(0,8),enabled:true});
            plugin.pendingInvite=null;account.pendingInvite=null;plugin.groupsRevision=(plugin.groupsRevision||0)+1;plugin.save();await plugin.sync();setTab("groups");setFlow(null);select(id);
        };
        let body;
        if(tab==="groups") {
            const group=account.groups.find(g=>g.id===selected);
            if(!account.session) body=card(h("h3",null,"Войдите, чтобы управлять группами"),text("Группы доступны участникам по приглашению."),btn("Перейти к подключению",()=>setTab("connect"),"primary"));
            else if(group) {
                const snapshot=account.cache[group.id], owner=snapshot?.owner===account.session.uid;
                body=h("div",null,btn("← Все мои группы",()=>{select(null);go(null);}),h("h2",{style:{marginTop:16}},group.name),
                    toggle("Применять эту группу","Отключение снимает её ограничения только у вас. Членство сохраняется.",group.enabled,v=>{group.enabled=v;plugin.save();plugin.apply();plugin.nextSync=0;}),
                    text(owner?"Вы — владелец группы.":"Вы — участник группы."),
                    !snapshot?text("Данные пока не загружены. Обновите список или проверьте подключение."):h("div",null,
                        row(btn("Пригласить друга",()=>go(flow==="share"?null:"share")),btn("Участники",()=>go(flow==="members"?null:"members")),btn("Импорт / экспорт",()=>go(flow==="transfer"?null:"transfer"))),
                        flow==="share"?card(h("h3",null,"Приглашение в группу"),text("Передайте этот код другу. Он откроет «Подключение → Приглашение». Код даёт доступ к группе — не публикуйте его."),h("textarea",{readOnly:true,"aria-label":"Код приглашения",value:makeInvite(plugin.client.config,group.id,snapshot.inviteSecret),onFocus:e=>e.target.select()}),owner?btn("Заменить код приглашения",async()=>{await plugin.client.rotateInvite(group.id);await plugin.sync();}):null):null,
                        flow==="transfer"?card(
                            h("h3",null,"Мои мьюты → в эту группу"),
                            text(`Перенесите сохранённые мьюты Discord в «${group.name}». Они станут вашими красными флажками для всей группы. Повторы объединятся автоматически.`),
                            h("details",null,h("summary",null,"Что включить в список"),
                                text("Обычные мьюты включены всегда."),
                                toggle("Громкость 0%","Также добавить тех, кому вы убрали звук ползунком.",exportOptions.includeZeroVolume,v=>{setExportOptions({...exportOptions,includeZeroVolume:v});setTransfer(null);}),
                                toggle("Заблокированные аккаунты","Также добавить пользователей из вашего списка блокировок.",exportOptions.includeBlocked,v=>{setExportOptions({...exportOptions,includeBlocked:v});setTransfer(null);})),
                            btn("Добавить мои мьюты в группу",async()=>{
                                setTransfer(null);
                                const result=plugin.exportMutes(undefined,exportOptions);
                                const count=await plugin.importMutes(group.id,result.ids);
                                if(epoch!==plugin.epoch || !live.current || count===undefined)return;
                                setTransfer({mode:"done",count});
                            },"primary"),
                            transfer?.mode==="done"?h("div",{className:"notice",role:"status"},`Готово! Обработано пользователей: ${transfer.count}. Список группы обновлён, повторы объединены.`):null,
                            h("hr",null),
                            h("details",null,h("summary",null,"Загрузить список из файла"),
                                text("Выберите JSON / TXT или вставьте список Discord ID. Перед добавлением покажем количество пользователей."),
                                h("label",{className:"field"},"Файл со списком (до 2 МБ)",h("input",{type:"file",accept:".json,.txt",disabled:busy,onChange:e=>{
                                    const file=e.target.files?.[0];
                                    if(file)void run(async()=>{
                                        if(file.size>2*1024*1024)throw Error("Файл больше 2 МБ");
                                        const value=await file.text();
                                        if(epoch!==plugin.epoch || !live.current)return;
                                        setForm({...form,importText:value});setTransfer(null);
                                    });
                                }})),
                                h("textarea",{value:form.importText||"",disabled:busy,"aria-label":"Список для импорта",placeholder:"Или вставьте JSON / Discord ID сюда",onChange:e=>{setForm({...form,importText:e.target.value});setTransfer(null);},onKeyDown:e=>e.stopPropagation()}),
                                btn("Проверить список",()=>{
                                    const ids=parseImport(form.importText||"").filter(id=>id!==plugin.accountId);
                                    if(!ids.length)throw Error("Нет пользователей для импорта");
                                    const added=ids.filter(id=>!snapshot.cards?.[id]).length;
                                    if(Object.keys(snapshot.cards||{}).length+added>5000)throw Error("После импорта будет больше 5000 записей в группе.");
                                    setTransfer({mode:"import",ids,added});
                                }),
                                transfer?.mode==="import"?h("div",null,
                                    text(`Пользователей: ${transfer.ids.length}. Новых в группе: ${transfer.added}. Будут добавлены ваши красные флажки для всей группы.`),
                                    btn("Добавить в группу",async()=>{
                                        const count=await plugin.importMutes(group.id,transfer.ids);
                                        if(epoch!==plugin.epoch || !live.current || count===undefined)return;
                                        setTransfer({mode:"done",count});setForm({});
                                    },"primary")):null),
                            h("details",null,h("summary",null,"Сохранить список в файл"),
                                text("Для друга или резервной копии. Файл содержит только Discord ID."),
                                row(btn("Мои мьюты Discord",async()=>{
                                    const result=plugin.exportMutes(undefined,exportOptions);
                                    setTransfer({...result,mode:"export"});
                                    await saveExport(result.text,"RedflagAutoMute-mutes.json");
                                }),btn("Мьюты этой группы",async()=>{
                                    const result=plugin.exportMutes(group.id);
                                    setTransfer({...result,mode:"export"});
                                    await saveExport(result.text,"RedflagAutoMute-group.json");
                                })),
                                transfer?.mode==="export"?h("details",null,h("summary",null,`Скопировать список · ${transfer.ids.length}`),h("textarea",{readOnly:true,value:transfer.text,"aria-label":"Экспортированный список",onFocus:e=>e.target.select()})):null)
                        ):null,
                        flow==="members"?card(h("h3",null,`Участники · ${Object.keys(snapshot.members||{}).length}`),text("Это ID аккаунтов плагина, не Discord ID."),...Object.keys(snapshot.members||{}).map(uid=>h("div",{className:"row spread",key:uid},h("code",null,uid===account.session.uid?`${uid} · вы`:uid),owner&&uid!==snapshot.owner?btn("Исключить",async()=>{await plugin.client.removeMember(group.id,uid,true);await plugin.sync();},"danger"):h("small",null,uid===snapshot.owner?"Владелец":"Участник")))):null,
                        h("h3",{style:{marginTop:24}},`Пользователи в базе · ${Object.keys(snapshot.cards||{}).length} / 5000`),text("Чтобы добавить человека: ПКМ по нему в Discord → Redflag → название группы → флажок."),
                        field("search","Найти пользователя по Discord ID","text","Необязательно"),
                        text("Показаны первые 100 совпадений. Для большого списка используйте поиск по ID."),
                        ...Object.entries(summarize(snapshot)).filter(([id])=>id.includes(form.search||"")).slice(0,100).map(([id,status])=>card(h("div",{className:"row spread"},plugin.flagLabel(BdApi.Webpack.getStore("UserStore")?.getUser(id)?.username||id,status.type==="red"?"#ed4245":"#fee75c"),h("small",null,`Красных: ${status.red} · жёлтых: ${status.yellow}`)),h("code",null,`ID: ${id}`),snapshot.cards[id]?.[account.session.uid]?btn("Отозвать мой флажок",()=>plugin.setCard(group.id,id,null)):null)),
                        Object.keys(summarize(snapshot)).length?null:card(text("Здесь пока никого нет. Новые флажки появятся автоматически.")),
                        btn("Добавить по Discord ID",()=>go(flow==="target"?null:"target")),flow==="target"?card(field("target","Discord ID · обязательно","text","17–20 цифр"),row(btn(plugin.flagLabel("Красный флажок","#ed4245"),()=>plugin.setCard(group.id,(form.target||"").trim(),"red")),btn(plugin.flagLabel("Жёлтый флажок","#fee75c"),()=>plugin.setCard(group.id,(form.target||"").trim(),"yellow")))):null),
                    h("hr",null),owner?btn("Удалить группу",()=>BdApi.UI.showConfirmationModal("Удалить группу «" + group.name + "»?", "Группа, все карточки и приглашение будут удалены из базы для всех участников. Отменить удаление нельзя. Если хотите только перестать применять её у себя, отключите переключатель группы.", {danger:true,confirmText:"Удалить навсегда",cancelText:"Отмена",onConfirm:()=>run(async()=>{await plugin.deleteGroup(group.id);select(null);go(null);})}),"danger"):btn("Выйти из группы",()=>go("leave"),"danger"),
                    flow==="leave"?card(text("Группа исчезнет из вашего списка, её ограничения перестанут действовать. Ваши голоса больше не будут учитываться. Чтобы вернуться, понадобится приглашение."),row(btn("Остаться",()=>go(null)),btn("Выйти из этой группы",async()=>{await plugin.client.removeMember(group.id,account.session.uid);if(epoch!==plugin.epoch)return;plugin.groupsRevision=(plugin.groupsRevision||0)+1;account.groups=account.groups.filter(g=>g.id!==group.id);delete account.cache[group.id];plugin.save();plugin.apply();select(null);go(null);},"danger"))):null);
            } else body=h("div",null,h("h2",null,"Мои группы"),text("Здесь все группы вашего аккаунта в подключённой базе. Список автоматически загружается после входа, в том числе на другом устройстве. Закрытые группы других людей не отображаются — присоединиться можно по приглашению."),row(btn("Создать группу",()=>go("create"),"primary"),btn("По приглашению",()=>go("join")),btn("Обновить список",()=>plugin.sync())),
                flow==="create"?card(h("h3",null,"Новая группа"),text("Отдельный список для вашей компании. Можно владеть максимум 5 группами; после удаления место освобождается."),field("name","Название · обязательно","text","Например, друзья из голосового"),row(btn("Создать",async()=>{const name=(form.name||"").trim();const id=await plugin.client.createGroup(name);if(epoch!==plugin.epoch)return;account.groups.push({id,name,enabled:true});plugin.groupsRevision=(plugin.groupsRevision||0)+1;plugin.save();await plugin.sync();go(null);select(id);},"primary"),btn("Отмена",()=>go(null)))):null,
                flow==="join"?card(field("invite","Код приглашения · обязательно","text","rfdb1.… или rfam1.…"),row(btn("Присоединиться",()=>join(parseInvite((form.invite||"").trim())),"primary"),btn("Отмена",()=>go(null)))):null,
                h("div",{style:{marginTop:16}},...account.groups.map(g=>card(h("div",{className:"row spread"},h("div",null,h("h3",null,g.name),h("small",null,g.enabled?"Применяется":"Отключена")),btn("Открыть",()=>{select(g.id);go(null);}))))),account.groups.length?null:card(h("h3",null,"Пока нет групп"),text("Создайте группу для друзей или вставьте полученное от них приглашение.")));
        } else if(tab==="connect") {
            body=h("div",null,h("h2",null,"Подключение"),text("Одна база — несколько независимых групп. Аккаунт плагина создаётся в уже настроенном Firebase-проекте. Регистрация не создаёт базу и не меняет ваш Google-аккаунт."),
                account.session?card(h("h3",null,"Вы подключены"),text("Шаг 3 — аккаунт подключён. Ваши группы доступны в разделе «Мои группы»."),plugin.pendingInvite?btn("Завершить вступление в группу",()=>join({...plugin.client.config,code:plugin.pendingInvite}),"primary"):btn("Открыть мои группы",()=>{setTab("groups");go(null);},"primary"),h("code",null,plugin.config.databaseURL),btn("Поделиться подключением",()=>go(flow==="database-share"?null:"database-share")),flow==="database-share"?card(h("h3",null,"Приглашение к базе"),text("Друг вставляет код в «Подключение → Приглашение» и создаёт свой аккаунт. Код содержит адрес базы и публичный ключ проекта, без пароля, токенов и доступа к вашим группам. Для вступления в группу передайте приглашение группы — оно тоже настроит базу."),h("textarea",{readOnly:true,"aria-label":"Приглашение к базе",value:makeDatabaseInvite(plugin.client.config),onFocus:e=>e.target.select()})):null,text("Для подключения к другой базе сначала выйдите. При смене базы отобразятся группы другого проекта. При возвращении и входе ваш список загрузится из базы."),btn("Выйти из аккаунта плагина",()=>{plugin.controller?.reconcile(new Set());plugin.video?.reconcile(new Set());plugin.epoch++;account.session=null;account.cache={};plugin.save();plugin.makeClient();plugin.apply();go(null);},"danger")):
                h("div",null,
                    h("ol",{className:"steps","aria-label":"Шаги подключения"},...["1. Приглашение","2. Аккаунт","3. Готово"].map((label,i)=>h("li",{key:label,"aria-current":i===((plugin.client&&flow!=="invite")?1:0)?"step":undefined},label))),
                    (!plugin.client||flow==="invite")?card(h("h3",null,"Шаг 1 — вставьте приглашение друга"),text("Попросите друга открыть свою группу и нажать «Пригласить друга». Один код подключит и базу, и группу."),
                        field("invite","Приглашение","text","rfam1.… или rfdb1.…"),
                        btn("Проверить приглашение и продолжить",()=>{const data=parseInvite((form.invite||"").trim());plugin.configure(data);plugin.pendingInvite=data.code||null;account.pendingInvite=plugin.pendingInvite;plugin.save();setAccountMode("register");go(null);},"primary"),
                        h("details",null,h("summary",null,"Я первый в компании — настроить свою базу"),text("Только для владельца Firebase-проекта. Друзьям эти поля не нужны."),field("database","Адрес Realtime Database","url","https://…firebasedatabase.app"),field("key","Web API key"),btn("Подключить свою базу",()=>{plugin.configure({databaseURL:(form.database||"").trim(),apiKey:(form.key||"").trim()});setAccountMode("register");go(null);}))):
                    card(h("h3",null,"Шаг 2 — ваш аккаунт плагина"),
                        text(plugin.pendingInvite?"Приглашение проверено. После входа вы автоматически вступите в группу.":"База подключена. Чтобы вступить в чужую группу, понадобится её приглашение."),
                        row(btn("Я здесь впервые",()=>{setAccountMode("register");setMessage(null);},accountMode==="register"?"primary":""),btn("У меня уже есть аккаунт",()=>{setAccountMode("login");setMessage(null);},accountMode==="login"?"primary":"")),
                        text(accountMode==="register"?"Укажите email и придумайте отдельный пароль. Пароль Discord или Google не нужен.":"Введите email и пароль вашего аккаунта в этой базе."),
                        field("email","Email","email","name@example.com"),field("password",accountMode==="register"?"Новый пароль — минимум 6 символов":"Пароль","password"),
                        accountMode==="register"?field("passwordConfirm","Повторите пароль","password"):null,
                        btn(accountMode==="register"?"Создать аккаунт и продолжить":"Войти и продолжить",async()=>{
                            if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email?.trim()||""))throw Error("Проверьте email: например, name@example.com.");
                            if(!form.password||form.password.length<6)throw Error("Пароль должен содержать минимум 6 символов.");
                            if(accountMode==="register"&&form.password!==form.passwordConfirm)throw Error("Пароли не совпадают.");
                            try{await plugin.client.signIn(form.email.trim(),form.password,accountMode==="register");}
                            catch(e){if(String(e.message).includes("EMAIL_EXISTS"))throw Error("Этот email уже зарегистрирован. Выберите «У меня уже есть аккаунт».");if(/INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND/.test(String(e.message)))throw Error("Проверьте email и пароль для этой базы.");throw e;}
                            if(epoch!==plugin.epoch)return;
                            setForm({});
                            if(plugin.pendingInvite)await join({...plugin.client.config,code:plugin.pendingInvite});
                            else{await plugin.sync();setTab("groups");go(null);}
                        },"primary"),
                        btn("← Другое приглашение",()=>{plugin.pendingInvite=null;account.pendingInvite=null;plugin.save();go("invite");}))));

        } else if(tab==="preferences") body=h("div",null,h("h2",null,"Мои настройки"),text("Эти настройки действуют только у вас."),
            ...[["includeYellow","Мутить за один жёлтый флажок","По умолчанию нужны два жёлтых от разных участников одной группы.",false],["disableVideo","Отключать видео","Вместе с голосом скрывать вебкамеру только у вас.",true],["markNotes","Добавлять информацию в заметки","ID записи и время блокировки. Ваш текст сохраняется. При выключенном плагине остаётся последний известный статус.",true]].map(([key,label,desc,fallback])=>toggle(label,desc,account[key]??fallback,v=>{account[key]=v;plugin.save();plugin.apply();})),
            toggle("Отправлять технические ошибки","Владельцу подключённой Firebase: версии, этап сбоя и номера строк. Без переписки, паролей и содержимого групп. До входа отчёты остаются на компьютере.",plugin.diagnostics?.enabled,v=>plugin.diagnostics?.consent(v)),
            text(plugin.diagnostics?.status || "Отправка выключена"),
            h("h3",{style:{marginTop:20}},"Личные исключения"),text("ПКМ по человеку → Redflag → всегда разрешать / всегда мутить. Разрешение отменяет звук и видео-мут, но отметка базы остаётся."),...Object.entries(account.overrides).map(([id,value])=>card(h("code",null,id),text(value==="allow"?"Всегда разрешён":"Всегда замьючен"),btn("Следовать правилам групп",()=>plugin.override(id,null)))),Object.keys(account.overrides).length?null:text("Исключений нет."));
        else body=h("div",null,h("h2",null,"Как это работает"),card(h("h3",null,"Флажки и мут"),text("Один красный или два жёлтых от разных участников одной включённой группы отключают звук и видео. Жёлтые из разных групп не складываются. При отзыве флажков ограничения снимаются.")),card(h("h3",null,"Группы"),text("Группа — отдельный список внутри подключённой базы. Учитываются все ваши включённые группы. Выключение группы действует только у вас; выход прекращает членство. Каталога чужих групп нет. После входа на другом устройстве список групп загружается автоматически. Владелец может удалить группу для всех участников с подтверждением.")),card(h("h3",null,"Заметки"),text("ID записи — ID группы / Discord ID пользователя. Время берётся из сохранённых флажков, вызвавших блокировку, в UTC. Это время по текущим голосам: после отзыва или замены карточек оно может измениться; отдельной истории банов пока нет. Если пользователь отмечен в нескольких группах, показана самая ранняя действующая блокировка.")),h("details",null,h("summary",null,"Диагностика"),text(plugin.status),text(plugin.notes?.status||"Заметки: ожидание"),plugin.notes?text(`Заметок в очереди: ${plugin.notes.pendingCount}`):null,text(plugin.video?"Видео подключено":"Видео недоступно")));
        return h("div",{className:"rf-settings"},h("style",null,CSS),h("h2",null,"RedflagAutoMute"),text("Муть токсичных людей вместе с друзьями."),h("nav",{"aria-label":"Разделы настроек",role:"tablist"},...[ ["groups","Мои группы"],["connect","Подключение"],["preferences","Мои настройки"],["help","Как это работает"] ].map(([key,label])=>h("button",{key,disabled:busy,role:"tab","aria-selected":tab===key,onClick:()=>{setTab(key);go(null);select(null);}},label))),message?h("div",{className:"notice error",role:"alert"},message):null,busy?h("div",{role:"status",className:"notice"},"Подождите…"):null,body);
    }
    return h(Settings);
}
module.exports={settingsPanel};
