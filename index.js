const { Plugin, getFrontend, openMobileFileById, Menu, fetchSyncPost, getActiveEditor, openTab, showMessage } = require("siyuan");

const attr = "data-inline-memo-content";
const selector = '[data-type~="inline-memo"][' + attr + ']';
const active = () => getActiveEditor(false)?.protyle;
const root = () => active()?.block?.rootID;
// Use the host dictionary for standard actions, including community translations.
const defaults = {
    memo:"Memo", searchPlaceholder:"Search…", refresh:"Refresh", edit:"Edit", delete:"Delete",
    cancel:"Cancel", save:"Save", openDocument:"Open document", loading:"Loading…",
    emptyContent:"No matching memos", editReadonly:"Read-only mode", confirmActionFailed:"Operation failed",
    click:"Click", doubleClick:"Double-click", jumpTo:"Go to text", empty:"Empty"
};
function labels() {
    const app = window.siyuan;
    const lang = (app?.config?.appearance?.lang || app?.config?.lang || "en").replace("_","-").toLowerCase();
    const l = {...defaults};
    for (const key of Object.keys(l)) l[key] = app?.languages?.[key] || l[key];
    const custom = {
        "zh-cn": ["搜索原文或备注", "单击定位 · 双击编辑 · 右键删除", "当前文档没有行内备注",
            "只删除备注，保留原文？", "原文或备注已变化，请取消编辑并刷新后重试。", "备注不能为空", "请回到原文档后再操作。", "未找到原文，请展开折叠内容或刷新。"],
        "zh-tw": ["搜尋原文或備註", "按一下定位 · 按兩下編輯 · 右鍵刪除", "目前文件沒有行內備註",
            "只刪除備註，保留原文？", "原文或備註已變更，請取消編輯並重新整理。", "備註不可為空", "請先回到原文件。", "找不到原文，請展開摺疊內容或重新整理。"],
        en: ["Search text or memos", "Click to locate · Double-click to edit · Right-click to delete",
            "No inline memos in this document", "Delete the memo and keep the original text?",
            "The text or memo changed. Cancel and refresh before retrying.", "Memo cannot be empty",
            "Return to the original document first.", "Text not found. Expand folded content or refresh."]
    };
    const [searchText,hint,noMemos,question,conflict,blank,back,missing] =
        custom[lang] || custom[lang.split("-")[0]] || (!app?.languages ? custom.en : [
            l.searchPlaceholder, l.click+" → "+l.jumpTo+" · "+l.doubleClick+" → "+l.edit+" · Del → "+l.delete,
            l.emptyContent, app.languages.confirmDeleteTip?.replace("${x}", l.memo).replace(/<[^>]*>/g,"") || l.delete+" · "+l.memo+"?",
            l.confirmActionFailed+" · "+l.refresh, l.memo+" · "+l.empty, l.openDocument, l.emptyContent+" · "+l.refresh
        ]);
    return { ...l, searchText,hint,noMemos,question,conflict,blank,back,missing,lang };
}

async function request(path, id) {
    const result = await fetchSyncPost("/api/" + path, id);
    if (result?.code !== 0) throw Error(result?.msg || labels().confirmActionFailed);
    return result.data;
}

function parse(html) {
    if (typeof html !== "string") throw Error(labels().confirmActionFailed);
    const template = document.createElement("template");
    template.innerHTML = html;
    return template.content;
}

function decode(raw) {
    const text = document.createElement("textarea");
    text.innerHTML = raw.replaceAll("<", "&lt;");
    return text.value;
}

function encode(value) {
    const text = document.createElement("div");
    text.textContent = value;
    return text.innerHTML;
}

// Adjacent spans can represent one selection split by bold, links, etc.
function collect(container) {
    const items = [];
    const counts = new Map();
    for (const span of container.querySelectorAll(selector)) {
        if (span.closest('[data-type="NodeBlockQueryEmbed"],.protyle-attr')) continue;
        const block = span.closest("[data-node-id]");
        const id = block?.dataset.nodeId;
        if (!id) continue;
        const raw = span.getAttribute(attr);
        let item = items.at(-1);
        if (!item || item.id !== id || item.raw !== raw ||
            item.spans.at(-1).nextSibling !== span) {
            const index = counts.get(id) || 0;
            counts.set(id, index + 1);
            item = { id, index, raw, quote: "", spans: [], block };
            items.push(item);
        }
        item.spans.push(span);
        item.quote += span.textContent.replaceAll("\u200b", "");
    }
    return items;
}

function find(container, entry) {
    return collect(container).find(it => it.id === entry.id && it.index === entry.index &&
        it.quote === entry.quote && it.raw === entry.raw);
}

function change(html, entry, value) {
    const item = find(parse(html), entry);
    if (!item) throw Error(labels().conflict);
    for (const span of item.spans) {
        if (value !== null) {
            span.setAttribute(attr, encode(value));
            continue;
        }
        span.removeAttribute(attr);
        const types = span.dataset.type.split(/\s+/).filter(t => t && t !== "inline-memo");
        if (types.length) span.dataset.type = types.join(" ");
        else if (span.hasAttribute("style")) span.dataset.type = "text";
        else span.replaceWith(...span.childNodes);
    }
    return item.block.outerHTML;
}

function button(label, action) {
    const el = document.createElement("button");
    el.type = "button";
    el.textContent = label;
    el.onclick = action;
    return el;
}

module.exports = class MemoSidebar extends Plugin {
    onload() {
        const plugin = this;
        this.mobile = ["mobile", "browser-mobile"].includes(getFrontend());
        this.dockType = "inlineMemoSidebar";
        this.onOutside = event => {
            if (event.type === "click" && event.detail > 0 && window.PointerEvent) return;
            if (this.editing && !this.editCard.contains(event.target)) this.commitOutside();
        };
        this.onMemo = event => {
            if (!(event.metaKey || event.ctrlKey) || event.button !== 0) return;
            const span = event.target.closest?.(selector);
            const block = span?.closest("[data-node-id]");
            if (!block) return;
            const item = collect(block).find(it => it.spans.includes(span));
            if (!item) return;
            event.preventDefault();
            event.stopImmediatePropagation();
            this.reveal(item).catch(err => showMessage(err.message, 4000, "error"));
        };
        document.addEventListener("pointerdown", this.onOutside, true);
        document.addEventListener("click", this.onOutside, true);
        if (!this.mobile) {
            document.addEventListener("click", this.onMemo, true);
            const cursor = event => {
                if (event?.type === "blur" && event.target !== window) return;
                const pressed = !!(event?.ctrlKey || event?.metaKey);
                document.documentElement.classList.toggle("memo-sidebar-modifier", pressed);
            };
            const events = ["keydown", "keyup", "pointerover", "blur"];
            for (const name of events) window.addEventListener(name, cursor, true);
            this.resetCursor = () => {
                for (const name of events) window.removeEventListener(name, cursor, true);
                cursor();
            };
        }
        this.entries = [];
        this.generation = 0;
        this.addIcons('<symbol id="iconInlineMemoDock" viewBox="0 0 32 32"><path fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" d="M5 4h22v19H15l-7 6v-6H5zM11 11h10M11 16h6"/></symbol>');
        this.addDock({
            type: this.dockType,
            config: { position: "RightTop", size: {width: 320, height: 0},
                icon: "iconInlineMemoDock", title: labels().memo },
            init() { plugin.mount(this.element); },
            update() {
                // The mobile panel may have been hidden while the editor scrolled.
                if (plugin.mobile) plugin.queueFollow?.();
                plugin.refresh();
            },
            destroy() { if (plugin.host === this.element) plugin.detach(); }
        });
        this.schedule = event => {
            if (event?.type === "ws-main" && !["transactions", "reload", "syncFinish", "settingChanged", "refreshAppearance", "setAppearance"].includes(event.detail?.cmd)) return;
            clearTimeout(this.timer);
            this.timer = setTimeout(() => this.refresh(), 500);
        };
        this.events = ["switch-protyle", "loaded-protyle-static", "destroy-protyle", "ws-main"];
        for (const name of this.events) this.eventBus.on(name, this.schedule);
    }

    async reveal(item) {
        const ticket = this.revealTicket = Symbol();
        const saved = this.commitOutside?.();
        if (saved && !await saved) return;
        const type = this.name + this.dockType;
        const icon = document.querySelector('.dock__item[data-type="' + CSS.escape(type) + '"]');
        if (icon && (!icon.classList.contains("dock__item--active") ||
            !this.host?.getClientRects().length)) {
            const layout = window.siyuan?.layout;
            const dock = [layout?.rightDock, layout?.leftDock, layout?.bottomDock]
                .find(d => d?.elements && Array.from(d.elements).some(el => el?.contains(icon)));
            if (dock?.toggleModel) dock.toggleModel(type, true);
            else icon.click();
        }
        for (let i = 0; i < 30 && !this.host; i++) {
            if (ticket !== this.revealTicket) return;
            await new Promise(resolve => setTimeout(resolve, 50));
        }
        if (!this.host || ticket !== this.revealTicket || this.editing) return;
        this.search.value = "";
        await this.refresh(true);
        if (ticket !== this.revealTicket || this.editing || !this.host) return;
        const card = [...this.list.children].find(el => el.dataset.block === item.id &&
            el.dataset.index === String(item.index) && el.entry.quote === item.quote);
        if (!card) throw Error(this.l.missing);
        this.selectCard(card);
        card.scrollIntoView({block:"center", behavior:"smooth"});
        card.animate?.([{backgroundColor:"#ffbd3677"}, {backgroundColor:"#ffbd3677"},
            {backgroundColor:"transparent"}], {duration:1600});
    }

    onLayoutReady() { this.refresh(); }

    detach() {
        ++this.generation;
        clearTimeout(this.jumpTimer);
        this.languageObserver?.disconnect();
        this.observer?.disconnect();
        this.stopFollowing();
        this.observed = null;
        this.revealTicket = this.commitOutside = this.editCard = null;
        this.host = this.editing = null;
    }

    onunload() {
        document.removeEventListener("pointerdown", this.onOutside, true);
        document.removeEventListener("click", this.onOutside, true);
        document.removeEventListener("click", this.onMemo, true);
        this.resetCursor?.();
        this.detach();
        clearTimeout(this.timer);
        for (const name of this.events) this.eventBus.off(name, this.schedule);
    }

    mount(host) {
        this.host = host;
        host.innerHTML = `<div class="memo-side">
          <header><strong></strong><span></span></header>
          <input class="b3-text-field" type="search">
          <section></section></div>`;
        host.firstElementChild.classList.toggle("memo-mobile", this.mobile);
        this.count = host.querySelector("header span");
        this.search = host.querySelector("input");
        this.list = host.querySelector("section");
        this.reload = button("", () => this.refresh(true));
        this.reload.innerHTML = '<svg width="15" height="15" aria-hidden="true"><use href="#iconRefresh"></use></svg>';
        this.languageObserver = new MutationObserver(() => this.refresh(true));
        this.languageObserver.observe(document.documentElement, {attributes:true, attributeFilter:["lang"]});
        this.count.after(this.reload);
        this.search.oninput = () => this.render();
        this.refresh(true);
    }

    stopFollowing() {
        this.viewport?.removeEventListener("scroll", this.queueFollow);
        this.resizeObserver?.disconnect();
        clearTimeout(this.followTimer);
        this.queueFollow = null;
        this.viewport = this.pageItems = this.preferred = null;
    }

    followEditor(editor, area) {
        this.stopFollowing();
        const viewport = editor?.contentElement || area?.closest(".protyle-content");
        if (!viewport || !area) return;
        this.viewport = viewport;
        this.queueFollow = () => {
            if (this.followTimer || this.editing) return;
            this.followTimer = setTimeout(() => {
                this.followTimer = null;
                this.syncPage();
            }, 60);
        };
        this.followTimer = null;
        viewport.addEventListener("scroll", this.queueFollow, {passive:true});
        if (window.ResizeObserver) {
            this.resizeObserver = new window.ResizeObserver(this.queueFollow);
            this.resizeObserver.observe(viewport);
            this.resizeObserver.observe(this.list);
        }
    }

    syncPage() {
        if (!this.viewport || this.editing || this.search.value.trim() ||
            !this.list.clientHeight || this.doc !== root() || !this.cards?.size) return;
        const bounds = this.viewport.getBoundingClientRect();
        if (bounds.bottom <= bounds.top) return;
        // Only inspect rendered text. Scrolling never requests the full document.
        this.pageItems ??= collect(this.observed);
        const visible = new Set();
        let first, firstTop = Infinity;
        for (const item of this.pageItems) {
            const card = this.cards.get(item.id + "/" + item.index);
            if (!card || card.entry.quote !== item.quote) continue;
            for (const span of item.spans) {
                const rect = span.getBoundingClientRect();
                if (!rect.height || rect.bottom <= bounds.top || rect.top >= bounds.bottom) continue;
                visible.add(card);
                if (rect.top < firstTop) {
                    firstTop = rect.top;
                    first = card;
                }
            }
        }
        for (const card of this.list.querySelectorAll(".is-visible")) {
            if (!visible.has(card)) card.classList.remove("is-visible");
        }
        for (const card of visible) card.classList.add("is-visible");
        // Keep an explicit click selected through the smooth scroll it initiated.
        if (this.preferred && (Date.now() < this.holdUntil || visible.has(this.preferred))) return;
        this.preferred = null;
        const current = this.list.querySelector(".is-current");
        if (current !== first) {
            current?.classList.remove("is-current");
            first?.classList.add("is-current");
        }
        if (!first) return;
        const panel = this.list.getBoundingClientRect();
        const top = first.getBoundingClientRect().top;
        const last = [...visible].at(-1).getBoundingClientRect().bottom;
        if (top < panel.top || last > panel.bottom) {
            this.list.scrollTop += top - panel.top - 6;
        }
    }

    selectCard(card) {
        // Mobile navigation closes the panel. Reopening must follow the viewport.
        this.preferred = this.mobile ? null : card;
        this.holdUntil = Date.now() + 650;
        this.list.querySelector(".is-current")?.classList.remove("is-current");
        card.classList.add("is-current");
    }

    async refresh(force = false) {
        if (!this.host || this.editing) return;
        const lang = window.siyuan?.config?.appearance?.lang || window.siyuan?.config?.lang;
        if (force || !this.l || this.lang !== lang || this.dictionary !== window.siyuan?.languages) {
            this.lang = lang;
            this.dictionary = window.siyuan?.languages;
            this.l = labels();
            this.host.querySelector("header strong").textContent = this.l.memo;
            this.search.placeholder = this.l.searchText;
            this.search.setAttribute("aria-label", this.l.searchText);
            this.reload.title = this.l.refresh;
            this.reload.setAttribute("aria-label", this.l.refresh);
            this.host.firstElementChild.dir = /^(ar|he)/.test(this.l.lang) ? "rtl" : "ltr";
            force = true;
        }
        const token = ++this.generation;
        const editor = active();
        const id = editor?.block?.rootID;
        const area = editor?.wysiwyg?.element;
        if (area !== this.observed) {
            this.observer?.disconnect();
            this.observed = area;
            this.followEditor(editor, area);
            this.observer = new MutationObserver(records => {
                this.pageItems = null;
                this.queueFollow?.();
                if (records.some(r => r.type === "attributes" ||
                    [...r.addedNodes, ...r.removedNodes].some(n =>
                        n.matches?.(selector) || n.querySelector?.(selector)))) this.schedule();
            });
            if (area) this.observer.observe(area, {subtree:true, childList:true, attributeFilter:[attr]});
        }
        if (!id) {
            this.signature = null;
            this.doc = null;
            this.cards = this.pageItems = null;
            this.entries = [];
            this.count.textContent = "";
            this.list.textContent = this.l.openDocument;
            return;
        }
        if (this.doc !== id) {
            this.signature = null;
            this.doc = id;
            this.cards = this.pageItems = null;
            this.search.value = "";
            this.entries = [];
            this.count.textContent = "";
            this.list.textContent = this.l.loading;
            force = true;
        }
        try {
            const data = await request("filetree/getDoc", {id, mode: 0, size: 102400});
            if (token !== this.generation || root() !== id) return;
            const entries = collect(parse(data.content)).map(({id,index,quote,raw}) => ({id,index,quote,raw}));
            if (!force && this.signature === JSON.stringify(entries)) return;
            this.signature = JSON.stringify(entries);
            this.entries = entries;
            this.render();
        } catch (err) {
            if (token !== this.generation) return;
            this.signature = null;
            this.entries = [];
            this.count.textContent = "";
            this.list.textContent = this.l.confirmActionFailed + " " + err.message;
        }
    }

    render() {
        const scroll = this.list.scrollTop;
        this.list.replaceChildren();
        this.cards = new Map();
        this.preferred = this.pageItems = null;
        const query = this.search.value.trim().toLowerCase();
        for (const entry of this.entries) {
            const memo = decode(entry.raw);
            if (!(entry.quote + "\n" + memo).toLowerCase().includes(query)) continue;
            const card = document.createElement("article");
            card.dataset.block = entry.id;
            card.dataset.index = entry.index;
            card.entry = entry;
            this.cards.set(entry.id + "/" + entry.index, card);
            const jump = button("", event => {
                clearTimeout(this.jumpTimer);
                const go = () => {
                    if (!card.isConnected || this.editing || root() !== this.doc) return;
                    this.selectCard(card);
                    this.locate(entry).catch(e => showMessage(e.message));
                };
                if (!event.detail && !this.mobile) go();
                else if (event.detail <= 1) this.jumpTimer = setTimeout(go, 300);
            });
            const edit = () => this.edit(entry, card, false);
            const remove = () => this.edit(entry, card, true);
            jump.ondblclick = edit;
            if (this.mobile) {
                let previousTap = 0;
                jump.addEventListener("click", e => {
                    const now = Date.now();
                    if (now - previousTap < 300) {
                        e.stopImmediatePropagation();
                        edit();
                    }
                    previousTap = now;
                }, true);
            }
            jump.onkeydown = e => {
                if (e.key !== "F2" && e.key !== "Delete") return;
                e.preventDefault();
                e.stopPropagation();
                if (!e.repeat) e.key === "F2" ? edit() : remove();
            };
            jump.oncontextmenu = e => {
                e.preventDefault();
                e.stopPropagation();
                clearTimeout(this.jumpTimer);
                const menu = new Menu("inline-memo-actions");
                menu.addItem({label:this.l.edit, icon:"iconEdit", click:edit});
                menu.addItem({label:this.l.delete, icon:"iconTrashcan", click:remove});
                menu.open({x:e.clientX, y:e.clientY});
            };
            jump.title = this.l.hint;
            const quote = document.createElement("strong");
            quote.textContent = entry.quote || this.l.memo;
            const body = document.createElement("span");
            body.dir = quote.dir = "auto";
            body.textContent = memo;
            jump.append(quote, body);
            card.append(jump);
            this.list.append(card);
        }
        const n = this.list.childElementCount;
        this.count.textContent = query ? n + " / " + this.entries.length : String(n);
        if (!n) this.list.textContent = query ? this.l.emptyContent : this.l.noMemos;
        this.list.scrollTop = scroll;
        this.queueFollow?.();
    }

    async locate(entry) {
        const doc = this.doc;
        const target = () => {
            const editor = active();
            if (editor?.block.rootID !== doc) return;
            const block = editor.wysiwyg.element.querySelector('[data-node-id="' + CSS.escape(entry.id) + '"]');
            if (block?.getClientRects().length) return find(block, entry);
        };
        if (this.mobile) {
            // Use the toolbar back arrow so SiYuan also clears its sidebar overlay.
            const back = document.querySelector("#sidebarRight > .toolbar > svg.toolbar__icon:not([data-type])");
            back?.dispatchEvent(new window.MouseEvent("click", {bubbles:true}));
        }
        let item = target();
        if (!item) {
            const action = ["cb-get-hl","cb-get-focus"];
            if (this.mobile) await openMobileFileById(this.app, entry.id, action);
            else await openTab({app: this.app, doc: {id: entry.id, action}});
            for (let i = 0; i < 25 && this.host && !item; ++i) {
                await new Promise(resolve => setTimeout(resolve, 80));
                item = target();
            }
        }
        if (this.editing || !this.host) return;
        if (!item) throw Error(this.l.missing);
        item.spans[0].scrollIntoView({block:"center", behavior:"smooth"});
        for (const span of item.spans) span.animate(
            [{backgroundColor:"#ffbd3688"}, {backgroundColor:"#ffbd3688"}, {backgroundColor:"transparent"}],
            {duration: 2000});
    }

    edit(entry, card, removing) {
        if (this.editing || !card.isConnected || !this.host?.contains(card)) return;
        ++this.generation;
        clearTimeout(this.jumpTimer);
        this.editing = entry;
        this.editCard = card;
        card.classList.add("is-editing");
        this.search.disabled = this.reload.disabled = true;
        for (const el of this.list.querySelectorAll("button")) el.disabled = true;
        const field = document.createElement("textarea");
        field.className = "b3-text-field";
        field.rows = 5;
        field.setAttribute("aria-label", this.l.memo);
        field.value = decode(entry.raw);
        const original = field.value;
        const editor = active();
        const finish = () => {
            if (this.editing !== entry) return;
            this.editing = this.editCard = this.commitOutside = null;
            this.search.disabled = this.reload.disabled = false;
            this.render();
            return this.refresh(true);
        };
        const cancel = button(this.l.cancel, finish);
        let pending;
        const commit = async () => {
            if (!removing && field.value === original) {
                await finish();
                return true;
            }
            if (!removing && !field.value.trim()) {
                showMessage(this.l.blank);
                return false;
            }
            remove.disabled = save.disabled = cancel.disabled = field.disabled = true;
            try {
                if (!editor || editor.block.rootID !== this.doc) throw Error(this.l.back);
                const data = await request("block/getBlockDOM", {id: entry.id});
                const html = change(data.dom ?? data, entry, removing ? null : field.value);
                if (this.editing !== entry || editor.block.rootID !== this.doc) throw Error(this.l.back);
                if (editor.disabled || window.siyuan?.config?.readonly) throw Error(this.l.editReadonly);
                await request("block/updateBlock", {id: entry.id, dataType: "dom", data: html});
                await finish();
                return true;
            } catch (err) {
                showMessage(err.message, 5000, "error");
                remove.disabled = save.disabled = cancel.disabled = field.disabled = false;
                return false;
            }
        };
        const submit = () => pending ??= commit().finally(() => { pending = null; });
        const save = button(removing ? this.l.delete : this.l.save, submit);
        // Never confirm deletion by clicking outside a confirmation.
        this.commitOutside = () => pending || (removing ? Promise.resolve(false) : submit());
        field.onkeydown = e => {
            if (e.isComposing) return;
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); e.stopPropagation(); save.click(); }
        };
        const actions = document.createElement("footer");
        const prompt = document.createElement("div");
        prompt.textContent = this.l.question;
        const remove = button(this.l.delete, () => {
            removing = true;
            field.hidden = true;
            actions.before(prompt);
            save.textContent = this.l.delete;
            save.className = "danger";
            actions.replaceChildren(cancel, save);
            cancel.onclick = () => {
                removing = false;
                prompt.remove();
                field.hidden = false;
                save.className = "primary";
                save.textContent = this.l.save;
                actions.replaceChildren(remove, cancel, save);
                cancel.onclick = finish;
                field.focus();
            };
            cancel.focus();
        });
        remove.className = "danger";
        card.append(actions);
        card.onkeydown = e => {
            if (e.key === "Escape" && !e.isComposing) {
                e.stopPropagation();
                cancel.click();
            }
        };
        if (removing) {
            actions.before(prompt);
            save.className = "danger";
            actions.append(cancel, save);
            cancel.focus();
        } else {
            card.querySelector("button").replaceWith(card.querySelector("strong"), field);
            save.className = "primary";
            actions.append(remove, cancel, save);
            field.focus();
        }
    }
};
