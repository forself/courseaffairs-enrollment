/**
 * 課表報表（E-SCH-12 課表查詢、E-ENR-17 個人課表）。
 * 學生（/student/timetable）＝已選課程的週課表；教師（/instructor/timetable）＝授課時段。兩者共用，以 this.meta.role 區分。
 *
 * 定義：page-header、report-toolbar-print、report-notice、report-head、report-timetable、offering.detail
 * 列印：操作列的「列印」呼叫 window.print()，版面由 styles/reports.css 的 @media print 處理（直向 A4，只留報表紙面）。
 */
import { PageBase, openDefinitionModal } from '../core/kit.js';

const DAY_LABELS = { 1: '星期一', 2: '星期二', 3: '星期三', 4: '星期四', 5: '星期五', 6: '星期六', 7: '星期日' };
const WEEKDAYS = [1, 2, 3, 4, 5];
const WEEKEND = [6, 7];
/** 同一門課的各時段用同一個顏色，不同課程輪流使用。 */
const ITEM_VARIANTS = ['primary', 'success', 'warning', 'neutral', 'danger'];

const text = (value) => (value === null || value === undefined ? '' : String(value));

function setStates(part, values) {
    const renderer = part.getRenderer();
    for (const [path, value] of Object.entries(values)) renderer.setState(path, value);
}

export default class TimetablePage extends PageBase {
    async render() {
        this.isInstructor = this.meta.role === 'instructor';
        await this.renderDefinition(this.section('no-print'), 'page-header', {
            state: this.isInstructor
                ? { title: '授課課表', description: '本學期授課時段的週課表與授課課程清單，可列印。' }
                : { title: '我的課表', description: '依目前已選課程產生的週課表與課程清單，可列印；加退選後會即時更新。' },
        });

        this.toolbar = await this.renderDefinition(this.section('page-section--card no-print'), 'report-toolbar-print', {
            commandRegistry: { 'report.print': () => window.print() },
            state: { hint: '列印時只會印出下方的報表（直向 A4）。', printDisabled: true },
        });

        this.noticeSection = this.section('page-section--card report-notice-section');
        this.noticeSection.hidden = true;
        this.notice = await this.renderDefinition(this.noticeSection, 'report-notice', {
            state: { icon: 'info', title: '', description: '' },
        });

        this.sheetSection = this.section('report-sheet');
        this.sheetSection.hidden = true;
        this.head = await this.renderDefinition(this.sheetSection, 'report-head', {
            state: { title: '', subtitle: '', meta: [], generatedText: '' },
        });
        this.gridKey = '';
        this.body = await this.renderDefinition(this.sheetSection, 'report-timetable', {
            commandRegistry: {
                'timetable.open-offering': (_ctx, item) => this.run(() => this.openOffering(item?.data?.offeringId)),
            },
            state: { grid: { columns: [], slots: [], items: [] }, rows: [], summary: [] },
        });
        if (!this.body) return;

        this.reload();
        this.watch(() => this.reload());
    }

    reload() {
        let report;
        let periods;
        try {
            report = this.service.getTimetableReport();
            periods = this.service.listPeriods();
        } catch (error) {
            this.showNotice(error);
            return;
        }
        const items = report.items || [];
        const rows = report.rows || [];
        if (items.length === 0 && rows.length === 0) {
            this.showNotice(this.isInstructor
                ? { title: '本學期沒有授課時段', description: '目前的教師身分在本學期沒有授課的開課。' }
                : { title: '目前沒有已選課程', description: '加選課程後，這裡會顯示週課表與課程清單。' });
            return;
        }

        setStates(this.head, {
            title: text(report.title) || (this.isInstructor ? '教師授課課表' : '學生課表'),
            subtitle: text(report.termLabel),
            meta: [{ label: this.isInstructor ? '教師' : '學生', value: text(report.ownerText) }],
            generatedText: `製表時間：${text(report.generatedAtText)}`,
        });

        const grid = this.buildGrid(items, periods || []);
        // 欄或節次有變時先清空項目，避免 TimeGrid 在更換欄／時段的過程中對不上舊項目而發出警告。
        const gridKey = JSON.stringify([grid.columns, grid.slots]);
        if (gridKey !== this.gridKey) {
            this.body.getRenderer().setState('grid.items', []);
            this.gridKey = gridKey;
        }
        setStates(this.body, {
            grid,
            rows: rows.map((row) => ({
                code: text(row.code),
                courseName: text(row.courseName),
                courseType: text(row.courseType),
                credits: text(row.credits),
                instructorName: text(row.instructorName),
                timeText: text(row.timeText),
                roomName: text(row.roomName),
            })),
            summary: [
                { label: '課程數', value: `${rows.length} 門` },
                { label: text(report.totalLabel) || (this.isInstructor ? '授課時數' : '學分小計'), value: text(report.creditTotal) },
            ],
        });
        this.showSheet();
    }

    /** 把服務的時段資料轉成 TimeGrid 的欄（星期）、列（節次）與項目。 */
    buildGrid(items, periods) {
        const days = [...WEEKDAYS, ...WEEKEND.filter((day) => items.some((item) => item.day === day))];
        const columns = days.map((day) => ({ key: `d${day}`, label: DAY_LABELS[day] }));

        const ordered = [...periods].sort((a, b) => a.no - b.no);
        const slots = ordered.map((period) => ({
            key: `p${period.no}`,
            label: `第${period.no}節 ${period.start}–${period.end}`,
            start: period.start,
            end: period.end,
        }));
        const indexOfNo = new Map(ordered.map((period, index) => [period.no, index]));

        const variantOf = new Map();
        const gridItems = items.map((item) => {
            if (!variantOf.has(item.offeringId)) {
                variantOf.set(item.offeringId, ITEM_VARIANTS[variantOf.size % ITEM_VARIANTS.length]);
            }
            // TimeGrid 的 end 是「不含」的邊界：佔第 3–4 節要給第 5 節的 key；
            // 已經是最後一節時沒有下一個 key，依元件說明改給最後一節的結束時間（HH:mm）。
            const endIndex = indexOfNo.get(item.periodEnd);
            const next = endIndex === undefined ? null : ordered[endIndex + 1];
            const end = next ? `p${next.no}` : (endIndex === undefined ? null : ordered[endIndex].end);
            const place = [text(item.roomName), this.isInstructor ? '' : text(item.instructorName)].filter(Boolean).join('｜');
            return {
                id: `${item.offeringId}-${item.day}-${item.periodStart}`,
                column: `d${item.day}`,
                start: `p${item.periodStart}`,
                end,
                title: text(item.courseName),
                subtitle: place,
                variant: variantOf.get(item.offeringId),
                data: { offeringId: item.offeringId },
            };
        });
        return { columns, slots, items: gridItems };
    }

    async openOffering(offeringId) {
        if (offeringId === null || offeringId === undefined) return;
        const { syllabus, ...offering } = this.service.getOffering(offeringId);
        await openDefinitionModal({
            title: `${offering.courseName}｜開課資料與課程大綱`,
            definition: 'offering.detail',
            mode: 'detail',
            data: { ...offering, ...syllabus },
        });
    }

    showSheet() {
        this.noticeSection.hidden = true;
        this.sheetSection.hidden = false;
        this.toolbar.getRenderer().setState('printDisabled', false);
    }

    /** 沒有報表可顯示：傳入 DomainError（顯示服務的訊息）或 { title, description }。 */
    showNotice(reason) {
        const isError = reason instanceof Error;
        if (isError && !reason.code) console.error(reason);
        setStates(this.notice, {
            icon: isError ? 'warning' : 'info',
            title: isError ? '無法顯示課表' : reason.title,
            description: isError ? (reason.message || '操作失敗，請稍後再試。') : reason.description,
        });
        this.sheetSection.hidden = true;
        this.noticeSection.hidden = false;
        this.toolbar.getRenderer().setState('printDisabled', true);
    }
}
