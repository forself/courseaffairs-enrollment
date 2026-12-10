/** 顯示用的格式化工具（純函式）。 */

const DAY_CHARS = ['', '一', '二', '三', '四', '五', '六', '日'];
const GRADE_CHARS = ['', '一', '二', '三', '四', '五', '六', '七', '八'];

export const pad2 = (n) => String(n).padStart(2, '0');

function toDate(value) {
    if (value === null || value === undefined || value === '') return null;
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

/** `YYYY/MM/DD HH:mm`（執行環境的當地時間）；無值時回傳空字串。 */
export function formatDateTime(value) {
    const d = toDate(value);
    if (!d) return '';
    return `${d.getFullYear()}/${pad2(d.getMonth() + 1)}/${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** `YYYY/MM/DD` */
export function formatDate(value) {
    const d = toDate(value);
    if (!d) return '';
    return `${d.getFullYear()}/${pad2(d.getMonth() + 1)}/${pad2(d.getDate())}`;
}

/** 星期的單字：1 → 「一」… 7 → 「日」 */
export const dayChar = (day) => DAY_CHARS[day] ?? '';
/** 年級的單字：2 → 「二」 */
export const gradeChar = (grade) => GRADE_CHARS[grade] ?? String(grade);

/** 節次範圍：「3–4」或「3」（連接號為 en dash） */
export function periodRangeText(periodStart, periodEnd) {
    return periodStart === periodEnd ? String(periodStart) : `${periodStart}–${periodEnd}`;
}

/** 單一時段的完整說法：「星期二第3–4節」 */
export function slotLongText(slot) {
    return `星期${dayChar(slot.day)}第${periodRangeText(slot.periodStart, slot.periodEnd)}節`;
}

/** 上課時間：「二 3–4、四 3」 */
export function timeText(slots) {
    return [...slots]
        .sort((a, b) => a.day - b.day || a.periodStart - b.periodStart)
        .map((slot) => `${dayChar(slot.day)} ${periodRangeText(slot.periodStart, slot.periodEnd)}`)
        .join('、');
}

/** 兩個時段是否重疊 */
export function slotsOverlap(a, b) {
    return a.day === b.day && a.periodStart <= b.periodEnd && b.periodStart <= a.periodEnd;
}

/** 平均等數值：取到小數 2 位；沒有資料時為「—」 */
export function averageText(sum, weight) {
    return weight > 0 ? (sum / weight).toFixed(2) : '—';
}
