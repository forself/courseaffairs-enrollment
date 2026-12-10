/**
 * kit.js — 頁面共用工具：載入 JSON 頁面定義、交給 Bricks4Agent 生成器渲染、管理生命週期。
 *
 * 分工固定為「路由 → 頁面定義（definitions/*.json）→ 生成器 → 元件」。
 * 頁面程式只負責：載入定義、呼叫領域服務、把資料推給生成器、處理可信事件。
 * 不在這裡或頁面程式裡手刻表單、列表、按鈕等控制項。
 */
import { DynamicPageRenderer } from '../../../lib/page-generator/index.js';
import { ModalPanel, Notification } from '../../../lib/ui_components/index.js';

/** 應用層共用狀態：app.js 啟動時填入。頁面一律從這裡取領域服務。 */
export const context = {
    /** @type {ReturnType<import('../domain/service.js').createService>} */
    service: null,
    /** 重新整理外殼（身分、階段、通知數、導覽）。 */
    refreshShell: () => {},
};

const definitionCache = new Map();
/** 目前開著的定義對話框；換頁（頁面銷毀）時一併關閉，避免以新身分送出舊頁面的表單。 */
const openModalClosers = new Set();

/** 關閉所有由 openDefinitionModal 開啟的對話框。 */
export function closeAllDefinitionModals() {
    for (const close of [...openModalClosers]) close();
}

/**
 * 載入 definitions/<name>.json；每次回傳獨立複本，頁面可就地補上執行期選項（例如下拉選項）。
 * @param {string} name 例如 'offerings.list'
 */
export async function loadDefinition(name) {
    if (!/^[a-z][a-z0-9.-]*$/.test(name)) throw new Error('頁面定義名稱不合法：' + name);
    if (!definitionCache.has(name)) {
        const url = new URL(`../definitions/${name}.json`, import.meta.url);
        definitionCache.set(name, fetch(url).then((response) => {
            if (!response.ok) throw new Error('頁面定義載入失敗：' + name);
            return response.json();
        }).catch((error) => {
            definitionCache.delete(name);
            throw error;
        }));
    }
    return structuredClone(await definitionCache.get(name));
}

/** 把領域錯誤或其他例外轉成畫面通知。 */
export function notifyError(error) {
    const message = error?.message || '操作失敗，請稍後再試。';
    if (!error?.code) console.error(error);
    Notification.error(message, { duration: 6000 });
}

/**
 * 路由頁面基底。子類別實作 async render()。
 * Router 契約：new Page({ router, params, query, meta }) → await mount(host) → destroy()。
 */
export class PageBase {
    constructor({ router, params, query, meta }) {
        this.router = router;
        this.params = params || {};
        this.query = query || {};
        this.meta = meta || {};
        this.service = context.service;
        this.dead = false;
        this._parts = [];
        this._unsubscribe = null;
    }

    async mount(host) {
        this.host = host;
        try {
            await this.render();
        } catch (error) {
            if (!this.dead) notifyError(error);
        }
    }

    /** 子類別覆寫。 */
    async render() {}

    /** 在頁面內建立一個區塊容器（僅版面用途）。 */
    section(className = '') {
        const element = document.createElement('div');
        element.className = ('page-section ' + className).trim();
        this.host.appendChild(element);
        return element;
    }

    /** 登記需要隨頁面銷毀的物件（須有 destroy()）。 */
    keep(part) {
        this._parts.push(part);
        return part;
    }

    /** 提前銷毀一個已登記的物件（頁面存活期間要重畫某一段時使用）。 */
    release(part) {
        const index = this._parts.indexOf(part);
        if (index >= 0) this._parts.splice(index, 1);
        try { part?.destroy?.(); } catch (error) { console.error(error); }
    }

    /**
     * 載入 JSON 定義並交給生成器渲染到 host。
     * @param {Element} host
     * @param {string|object} definition 定義名稱或已載入的定義物件
     * @param {object} options DynamicPageRenderer 選項（mode、data、onSave、onSearch、onAction、commandRegistry、state…）
     * @returns {Promise<DynamicPageRenderer|null>} 頁面已銷毀時回傳 null
     */
    async renderDefinition(host, definition, options = {}) {
        const resolved = typeof definition === 'string' ? await loadDefinition(definition) : definition;
        if (this.dead) return null;
        const renderer = new DynamicPageRenderer({ definition: resolved, ...options });
        await renderer.init();
        if (this.dead) {
            renderer.destroy();
            return null;
        }
        renderer.mount(host);
        return this.keep(renderer);
    }

    /** 包住事件處理：領域錯誤顯示為通知；頁面已銷毀或上一個動作未完成時不執行。 */
    async run(action) {
        if (this.dead || this._busy) return undefined;
        this._busy = true;
        try {
            return await action();
        } catch (error) {
            if (!this.dead) notifyError(error);
            return undefined;
        } finally {
            this._busy = false;
        }
    }

    /** 領域狀態異動時重新載入本頁資料。 */
    watch(listener) {
        this._unsubscribe?.();
        this._unsubscribe = this.service.subscribe(() => {
            if (this.dead) return;
            // 登出或切換成另一種角色時，訂閱會比路由換頁先觸發；此時不重新載入，交給路由帶走。
            if (!this.service.isLoggedIn()) return;
            if (this.meta.role && this.service.getIdentity().role !== this.meta.role) return;
            listener();
        });
    }

    destroy() {
        this.dead = true;
        this._unsubscribe?.();
        this._unsubscribe = null;
        closeAllDefinitionModals();
        for (const part of this._parts.splice(0).reverse()) {
            try { part.destroy?.(); } catch (error) { console.error(error); }
        }
    }
}

/**
 * 以對話框顯示一份 JSON 定義（表單、明細或工具頁）。內容一律由生成器產生。
 * @param {object} config
 * @param {string} config.title 對話框標題
 * @param {string|object} config.definition 定義名稱或物件
 * @param {'form'|'detail'|'tool'} [config.mode]
 * @param {object} [config.data] 表單初值或明細資料
 * @param {(values: object) => any} [config.onSave] 表單送出；回傳 false 或丟出例外時不關閉
 * @param {object} [config.rendererOptions] 其他 DynamicPageRenderer 選項（commandRegistry、state…）
 * @param {Array<{definition: string|object, mode?: string, data?: object, onSave?: Function, rendererOptions?: object}>} [config.sections]
 *        多段內容：給了就忽略上面的 definition／mode／data／onSave／rendererOptions；未指定 mode 時工具頁定義為 'tool'、其餘為 'form'。
 * @returns {Promise<{ close: () => void, renderer: DynamicPageRenderer, renderers: DynamicPageRenderer[] }>}
 */
export async function openDefinitionModal({ title, definition, mode = 'form', data = null, onSave = null, rendererOptions = {}, sections = null }) {
    // 單一定義是 sections 只有一段的簡寫；多段時依序由上而下排列（例如：申請內容的工具頁＋審核表單）。
    const parts = sections || [{ definition, mode, data, onSave, rendererOptions }];
    const resolved = await Promise.all(parts.map((part) => (
        typeof part.definition === 'string' ? loadDefinition(part.definition) : part.definition
    )));
    let closed = false;
    const renderers = [];
    const modal = new ModalPanel({
        title,
        closable: true,
        autoClose: false,
        destroyOnClose: true,
        onClose: () => {
            if (closed) return;
            closed = true;
            openModalClosers.delete(close);
            renderers.splice(0).reverse().forEach((item) => item.destroy());
        },
    });
    const close = () => {
        openModalClosers.delete(close);
        if (!closed) modal.close();
    };
    openModalClosers.add(close);
    const body = document.createElement('div');
    body.className = 'modal-definition';
    let saving = false;
    for (const [index, part] of parts.entries()) {
        const partMode = part.mode || (resolved[index]?.type === 'tool' ? 'tool' : 'form');
        const renderer = new DynamicPageRenderer({
            definition: resolved[index],
            mode: partMode,
            data: part.data ?? null,
            onCancel: close,
            onBack: close,
            onSave: async (values) => {
                if (saving) return;
                saving = true;
                try {
                    const result = await part.onSave?.(values);
                    if (result !== false) close();
                } catch (error) {
                    notifyError(error);
                } finally {
                    saving = false;
                }
            },
            ...(part.rendererOptions || {}),
        });
        await renderer.init();
        const host = document.createElement('div');
        host.className = 'modal-definition__section';
        body.appendChild(host);
        renderer.mount(host);
        if (partMode === 'form' && part.data) renderer.getRenderer()?.setValues?.(part.data);
        renderers.push(renderer);
    }
    modal.setContent(body).mount();
    modal.open();
    return { close, renderer: renderers[0], renderers };
}

/** 確認對話框（B4A ModalPanel.confirm 的 Promise 包裝）。 */
export function confirmAction({ title, message, confirmText = '確定', cancelText = '取消' }) {
    return new Promise((resolve) => {
        let settled = false;
        const settle = (value) => {
            if (settled) return;
            settled = true;
            resolve(value);
        };
        ModalPanel.confirm({
            title,
            message,
            confirmText,
            cancelText,
            onConfirm: () => settle(true),
            onCancel: () => settle(false),
            onClose: () => settle(false),
        });
    });
}

export { Notification };
