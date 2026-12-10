/**
 * 狀態的讀寫與異動通知。
 *
 * 全部狀態存在 storage 的單一鍵 `courseaffairs:<namespace>`（JSON）。
 * 每次操作都重新由 storage 讀取，所以同一個 storage 上即使建立多個服務實例也不會互相覆蓋；
 * 訂閱者依（storage, 鍵）共用，任一實例異動後所有訂閱者都會被通知。
 */
import { createInitialState, SEED_VERSION } from '../data/seed.js';

/** storage → Map<鍵, Set<listener>> */
const hubs = new WeakMap();

function listenersOf(storage, key) {
    let byKey = hubs.get(storage);
    if (!byKey) {
        byKey = new Map();
        hubs.set(storage, byKey);
    }
    let listeners = byKey.get(key);
    if (!listeners) {
        listeners = new Set();
        byKey.set(key, listeners);
    }
    return listeners;
}

export function openStore({ storage, namespace }) {
    const key = `courseaffairs:${namespace}`;
    const listeners = listenersOf(storage, key);

    function write(state) {
        storage.setItem(key, JSON.stringify(state));
    }

    /** 讀取狀態；沒有資料、資料毀損或版本不符時由 seed 初始化並寫回。 */
    function load() {
        const raw = storage.getItem(key);
        if (raw) {
            try {
                const parsed = JSON.parse(raw);
                if (parsed && typeof parsed === 'object' && parsed.version === SEED_VERSION) return parsed;
            } catch {
                // 資料毀損：重新初始化
            }
        }
        const fresh = createInitialState();
        write(fresh);
        return fresh;
    }

    /** 清掉狀態並由 seed 重新初始化；session 由呼叫端決定是否保留。 */
    function reset(session) {
        storage.removeItem(key);
        const fresh = createInitialState();
        if (session) fresh.session = { ...session };
        write(fresh);
        return fresh;
    }

    function subscribe(listener) {
        if (typeof listener !== 'function') throw new TypeError('subscribe 需要傳入函式');
        listeners.add(listener);
        return () => {
            listeners.delete(listener);
        };
    }

    function emit() {
        for (const listener of [...listeners]) {
            try {
                listener();
            } catch (error) {
                // 單一訂閱者失敗不影響其他訂閱者與已完成的異動
                console.error('[courseaffairs] 訂閱者執行失敗', error);
            }
        }
    }

    return { key, load, save: write, reset, subscribe, emit };
}
