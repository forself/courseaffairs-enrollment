/**
 * 記憶體版的 storage（介面同 localStorage 的 getItem/setItem/removeItem）。
 * 供測試使用；瀏覽器無法使用 localStorage 時也可作為後備。
 */
export function createMemoryStorage(initial = {}) {
    const map = new Map(Object.entries(initial).map(([key, value]) => [key, String(value)]));
    return {
        getItem: (key) => (map.has(key) ? map.get(key) : null),
        setItem: (key, value) => {
            map.set(key, String(value));
        },
        removeItem: (key) => {
            map.delete(key);
        },
        clear: () => map.clear(),
        get length() {
            return map.size;
        },
        key: (index) => [...map.keys()][index] ?? null,
    };
}
