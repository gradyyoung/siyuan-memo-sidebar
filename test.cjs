const { JSDOM } = require("jsdom");
const assert = require("node:assert/strict");
const {window} = new JSDOM("<main></main><aside></aside>");
const {document, MutationObserver} = window;
const area = document.querySelector("main");
const attr = "data-inline-memo-content";
const mark = (word, type="") => '<span data-type="inline-memo'+type+'" '+attr+'="hello">'+word+'</span>';
let html = '<div data-node-id="b"><div contenteditable="true">'+mark("Hello")+mark(" World"," strong")+" and "+mark("Hello")+"</div></div>";
area.innerHTML = html;
let writes = 0, message, jumped;
const editor = {contentElement:area,block:{rootID:"doc"},wysiwyg:{element:area}};
window.siyuan={config:{appearance:{lang:"zh_CN"}},languages:{memo:"备注",save:"保存",cancel:"取消",delete:"删除",edit:"编辑"}};
let menu;
let frontend="desktop", opened;
const mock = {
    getFrontend:()=>frontend,
    openMobileFileById:async (_,id)=>{opened=id; area.innerHTML=html; area.firstChild.getClientRects=()=>[1]},
    Menu: class {
        constructor(){menu=[]}
        addItem(item){menu.push(item)}
        open(){}
    },
    Plugin: class {
        addIcons(){}
        addDock(d){this.dock=d}
        eventBus={on(){},off(){}}
    },
    getActiveEditor:()=>({protyle:editor}),
    showMessage:m=>message=m,
    fetchSyncPost:async (path,args)=>{
        if(path.endsWith("/getDoc")) return {code:0,data:{content:html}};
        if(path.endsWith("/getBlockDOM")) return {code:0,data:{dom:html}};
        assert.equal(path,"/api/block/updateBlock");
        assert.equal(args.id,"b");
        writes++;
        html=area.innerHTML=args.data;
        return {code:0};
    }
};
const mod = {};
new Function("module","require","window","document","MutationObserver","CSS",
    require("node:fs").readFileSync("index.js","utf8"))(mod,()=>mock,window,document,MutationObserver,{escape:s=>s});
const plugin = new mod.exports();
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const cards=()=>document.querySelectorAll("article");
const click=(index,label)=>[...cards()[index].querySelectorAll("button")].find(b=>b.textContent===label).click();
const fire=(index,type,detail=1)=>cards()[index].firstChild.dispatchEvent(new window.MouseEvent(type,{detail,bubbles:true,cancelable:true}));
(async()=>{
    plugin.onload();
    plugin.dock.init.call({element:document.querySelector("aside")});
    await tick();
    assert.equal(cards().length,2);
    let offset=0;
    const rect=(top,height)=>({top,bottom:top+height,height});
    area.getBoundingClientRect=()=>rect(0,300);
    area.querySelectorAll("span").forEach((span,i)=>{
        span.getBoundingClientRect=()=>rect((i===2 ? 250 : 20)-offset,18);
    });
    Object.defineProperty(plugin.list,"clientHeight",{value:150, configurable:true});
    plugin.list.getBoundingClientRect=()=>rect(0,150);
    cards().forEach((card,i)=>card.getBoundingClientRect=()=>rect(6+i*160-plugin.list.scrollTop,90));
    const scrollPage=async y=>{
        offset=y;
        area.dispatchEvent(new window.Event("scroll"));
        await new Promise(resolve=>setTimeout(resolve,90));
    };
    await scrollPage(0);
    assert.equal(document.querySelectorAll(".is-visible").length,2);
    assert.equal(document.querySelector(".is-current"),cards()[0]);
    await scrollPage(110);
    assert.equal(document.querySelector(".is-current"),cards()[1]);
    assert.equal(plugin.list.scrollTop,160);
    plugin.search.value="hello";
    await scrollPage(0);
    assert.equal(plugin.list.scrollTop,160);
    plugin.search.value="";
    await scrollPage(0);
    assert.equal(plugin.list.scrollTop,0);
    await scrollPage(500);
    assert.equal(document.querySelector(".is-current"),null);
    delete plugin.list.clientHeight;
    let scrolled;
    window.HTMLElement.prototype.scrollIntoView=function(){scrolled=this};
    window.HTMLElement.prototype.animate=()=>{};
    const icon=document.createElement("button");
    icon.className="dock__item";
    icon.dataset.type=plugin.name+plugin.dockType;
    document.body.append(icon);
    let activated=0;
    icon.onclick=()=>activated++;
    plugin.search.value="hidden";
    plugin.render();
    const reverse=async (i,key)=>{
        area.querySelectorAll("span")[i].dispatchEvent(new window.MouseEvent("click",{bubbles:true,[key]:true}));
        await tick();
    };
    const css = document.createElement("style");
    css.textContent = require("node:fs").readFileSync("index.css","utf8");
    document.head.append(css);
    const modifier = (type,flags) => window.dispatchEvent(new window.KeyboardEvent(type,flags));
    const cursor = el => window.getComputedStyle(el).cursor;
    for (const key of ["ctrlKey","metaKey"]) {
        modifier("keydown",{[key]:true});
        assert.equal(cursor(area.querySelector("span")),"pointer");
        assert.notEqual(cursor(area.firstChild),"pointer");
        modifier("keyup",{});
        assert.notEqual(cursor(area.querySelector("span")),"pointer");
    }
    modifier("keydown",{metaKey:true});
    window.dispatchEvent(new window.Event("blur"));
    assert.notEqual(cursor(area.querySelector("span")),"pointer");
    await reverse(2,"metaKey");
    assert.equal(activated,1);
    assert.equal(scrolled,cards()[1]);
    assert.ok(scrolled.classList.contains("is-current"));
    window.siyuan.layout={rightDock:{elements:[document.body],toggleModel(type,show){
        assert.equal(type,icon.dataset.type);
        assert.equal(show,true);
        activated++;
    }}};
    await reverse(1,"ctrlKey");
    assert.equal(activated,2);
    assert.equal(scrolled,cards()[0]);
    fire(0,"dblclick",2);
    area.click();
    await tick();
    assert.equal(writes,0);
    assert.equal(plugin.editing,null);
    const block=area.firstChild;
    block.getClientRects=()=>[1];
    const last=area.querySelectorAll("span")[2];
    last.scrollIntoView=()=>jumped=last;
    last.animate=()=>{};
    cards()[1].firstChild.click();
    assert.equal(jumped,last);
    assert.equal(document.querySelectorAll("article footer").length,0);
    jumped=null;
    fire(1,"click"); fire(1,"click",2); fire(1,"dblclick",2);
    await new Promise(r=>setTimeout(r,340));
    assert.equal(jumped,null);
    const value='新备注 <img> & "test"\n下一行';
    document.querySelector("textarea").value=value;
    click(1,"删除");
    click(1,"取消");
    assert.equal(document.activeElement.value,value);
    area.dispatchEvent(new window.Event("pointerdown",{bubbles:true}));
    area.click();
    await tick();
    assert.equal(writes,1);
    assert.ok(cards()[1].textContent.includes(value));
    assert.equal(document.querySelector("img"),null);
    fire(0,"contextmenu");
    menu.find(item=>item.label==="删除").click();
    area.click();
    await tick();
    assert.equal(writes,1);
    click(0,"删除");
    await tick();
    assert.equal(area.textContent,"Hello World and Hello");
    assert.equal(area.querySelector('[data-type="strong"]').textContent," World");
    assert.equal(cards().length,1);
    fire(0,"dblclick",2);
    document.querySelector("textarea").value="local draft";
    html=html.replace("新备注","外部更新");
    document.body.click();
    await tick();
    assert.match(message,/已变化/);
    assert.ok(document.querySelector("textarea"));
    assert.equal(writes,2);
    click(0,"取消");
    window.siyuan.config.appearance.lang="en";
    window.siyuan.languages={memo:"Memo"};
    await plugin.refresh();
    assert.equal(document.querySelector("header strong").textContent,"Memo");
    assert.match(plugin.search.placeholder,/Search/);
    fire(0,"dblclick",2);
    assert.ok(cards()[0].textContent.includes("Save"));
    click(0,"Cancel");
    modifier("keydown",{ctrlKey:true});
    plugin.onunload();
    assert.ok(!document.documentElement.classList.contains("memo-sidebar-modifier"));
    for(frontend of ["mobile","browser-mobile"]){
        html='<div data-node-id="b">'+mark("First")+" and "+mark("Second")+"</div>";
        area.innerHTML=html;
        const mobile=new mod.exports();
        mobile.onload();
        const side=document.createElement("div");
        side.id="sidebarRight";
        side.innerHTML='<div class="toolbar"><svg class="toolbar__icon"></svg></div><main></main>';
        document.body.append(side);
        let closed=false;
        side.querySelector("svg").addEventListener("click",()=>closed=true);
        document.querySelector("aside").replaceChildren();
        mobile.dock.init.call({element:side.querySelector("main")});
        await tick();
        assert.ok(side.querySelector(".memo-mobile"));
        let height=150;
        Object.defineProperty(mobile.list,"clientHeight",{get:()=>height});
        mobile.list.getBoundingClientRect=()=>rect(0,height);
        area.querySelectorAll("span").forEach((span,i)=>{
            span.getBoundingClientRect=()=>rect((i ? 250 : 20)-offset,18);
        });
        cards().forEach((card,i)=>card.getBoundingClientRect=()=>rect(6+i*160-mobile.list.scrollTop,90));
        await scrollPage(110);
        assert.equal(mobile.list.querySelector(".is-current"),cards()[1],frontend);
        assert.equal(mobile.list.scrollTop,160);
        mobile.selectCard(cards()[1]);
        height=0;
        await scrollPage(0);
        height=150;
        mobile.dock.update();
        await new Promise(resolve=>setTimeout(resolve,100));
        assert.equal(mobile.list.querySelectorAll(".is-visible").length,2);
        assert.equal(mobile.list.querySelector(".is-current"),cards()[0]);
        assert.equal(mobile.list.scrollTop,0);
        await scrollPage(500);
        assert.equal(mobile.list.querySelector(".is-current"),null);
        opened=null;
        area.firstChild.getClientRects=()=>[];
        cards()[0].firstChild.click();
        await new Promise(resolve=>setTimeout(resolve,330));
        assert.ok(closed);
        assert.equal(opened,"b");
        await new Promise(resolve=>setTimeout(resolve,120));
        assert.equal(scrolled,area.querySelector("span[data-inline-memo-content]"));
        const before=activated;
        await reverse(0,"ctrlKey");
        assert.equal(activated,before);
        fire(0,"click");fire(0,"click");
        document.querySelector("textarea").value=frontend;
        area.click();
        await tick();
        assert.ok(cards()[0].textContent.includes(frontend));
        mobile.onunload();
        side.remove();
    }
    console.log("Memo sidebar tests passed");
})().catch(e=>{console.error(e);process.exitCode=1});
