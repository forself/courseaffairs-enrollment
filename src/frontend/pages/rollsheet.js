/**
 * 點名單報表（E-ATT-01 系統產生上課場次、點名單）。
 * 教師（/instructor/rollsheet）選自己授課的開課；教務處（/registrar/rollsheet）可選全部開課。兩者共用，以 this.meta.role 區分。
 * 整學期的場次很多，以「場次範圍」分段顯示（每段最多 RANGE_MAX 個場次），列印時印目前選的那一段。
 *
 * 定義：page-header、report-toolbar-rollsheet、report-notice、report-head、report-rollsheet
 * 列印：操作列的「列印」呼叫 window.print()，版面由 styles/reports.css 的 @media print 處理（橫向 A4，只留報表紙面）。
 */
import { PageBase } from '../core/kit.js';

/** 每段最多顯示的場次數：橫向 A4 扣掉固定欄後，場次欄仍有足夠寬度簽到或劃記。 */
const RANGE_MAX = 9;

const text = (value) => (value === null || value === undefined ? '' : String(value));

function setStates(part, values) {
    const renderer = part.getRenderer();
    for (const [path, value] of Object.entries(values)) renderer.setState(path, value);
}

export default class RollsheetPage extends PageBase {
    async render() {
        this.isRegistrar = this.meta.role === 'registrar';
        this.offeringId = null;
        this.rangeId = null;

        await this.renderDefinition(this.section('no-print'), 'page-header', {
            state: {
                title: '點名單',
                description: this.isRegistrar
                    ? '選擇開課與場次範圍，產生該開課的點名單（系統依上課時間產生整學期的上課場次），可列印。'
                    : '選擇自己授課的開課與場次範圍，產生點名單（系統依上課時間產生整學期的上課場次），可列印。',
            },
        });

        this.toolbar = await this.renderDefinition(this.section('page-section--card no-print'), 'report-toolbar-rollsheet', {
            commandRegistry: {
                'report.print': () => window.print(),
                'report.target-change': (_ctx, value) => {
                    if (value === null || value === undefined || value === this.offeringId) return;
                    this.offeringId = value;
                    this.rangeId = null; // 換開課後回到第一段場次
                    this.reload();
                },
                'report.range-change': (_ctx, value) => {
                    if (value === null || value === undefined || value === this.rangeId) return;
                    this.rangeId = value;
                    this.reload();
                },
            },
            state: { targetItems: [], targetId: null, rangeItems: [], rangeId: null, printDisabled: true },
        });

        this.noticeSection = this.section('page-section--card report-notice-section');
        this.noticeSection.hidden = true;
        this.notice = await this.renderDefinition(this.noticeSection, 'report-notice', {
            state: { icon: 'info', title: '', description: '' },
        });

        this.sheetSection = this.section('report-sheet report-sheet--landscape');
        this.sheetSection.hidden = true;
        this.head = await this.renderDefinition(this.sheetSection, 'report-head', {
            state: { title: '', subtitle: '', meta: [], generatedText: '' },
        });
        this.body = await this.renderDefinition(this.sheetSection, 'report-rollsheet', {
            state: { sheet: { columns: [], data: [] }, footnote: '' },
        });
        if (!this.body) return;

        this.reload();
        this.watch(() => this.reload());
    }

    reload() {
        let sheet;
        try {
            const offerings = this.isRegistrar ? this.service.searchOfferings() : this.service.listMyOfferings();
            if (!offerings.some((offering) => offering.id === this.offeringId)) {
                this.offeringId = offerings[0]?.id ?? null;
                this.rangeId = null;
            }
            setStates(this.toolbar, {
                targetItems: offerings.map((offering) => ({
                    value: offering.id,
                    label: `${text(offering.code)}　${text(offering.courseName)}（${text(offering.instructorName)}）`,
                })),
                targetId: this.offeringId,
            });
            if (this.offeringId === null) {
                setStates(this.toolbar, { rangeItems: [], rangeId: null });
                this.showNotice(this.isRegistrar
                    ? { title: '沒有開課資料', description: '本學期目前沒有任何開課。' }
                    : { title: '本學期沒有授課的開課', description: '目前的教師身分在本學期沒有授課的開課，無法產生點名單。' });
                return;
            }
            sheet = this.service.getRollSheet(this.offeringId);
        } catch (error) {
            setStates(this.toolbar, { rangeItems: [], rangeId: null });
            this.showNotice(error);
            return;
        }

        // 場次範圍：每段最多 RANGE_MAX 個場次，各段盡量平均（18 個場次分成 9＋9，而不是 8＋8＋2）
        const sessions = sheet.sessions || [];
        const rangeSize = Math.ceil(sessions.length / Math.max(1, Math.ceil(sessions.length / RANGE_MAX))) || RANGE_MAX;
        const ranges = [];
        for (let start = 0; start < sessions.length; start += rangeSize) {
            const list = sessions.slice(start, start + rangeSize);
            const first = list[0];
            const last = list[list.length - 1];
            ranges.push({
                id: `r${ranges.length + 1}`,
                sessions: list,
                noText: first.no === last.no ? `第 ${first.no} 次` : `第 ${first.no}–${last.no} 次`,
                dateText: first.dateText === last.dateText ? text(first.dateText) : `${text(first.dateText)}–${text(last.dateText)}`,
            });
        }
        const range = ranges.find((item) => item.id === this.rangeId) || ranges[0] || null;
        this.rangeId = range ? range.id : null;
        setStates(this.toolbar, {
            rangeItems: ranges.map((item) => ({ value: item.id, label: `${item.noText}（${item.dateText}）` })),
            rangeId: this.rangeId,
        });

        const offering = sheet.offering || {};
        setStates(this.head, {
            title: '點名單',
            subtitle: text(sheet.termLabel),
            meta: [
                { label: '課程', value: text(offering.courseName) },
                { label: '選課代碼', value: text(offering.code) },
                { label: '授課教師', value: text(offering.instructorName) },
                { label: '上課時間', value: text(offering.timeText) },
                { label: '教室', value: text(offering.roomName) },
                { label: '修課人數', value: `${text(sheet.studentCount)} 人` },
            ],
            generatedText: `製表時間：${text(sheet.generatedAtText)}`,
        });

        // 欄位隨場次範圍變動：固定欄＋每個場次一欄（格子留白供簽到或劃記）＋備註。
        // columns 沒有對應的 setter，生成器會以新的欄位重建這張表（預期行為）；columns 與 data 放在同一個 state 物件一次更新。
        const columns = [
            { key: 'seq', title: '序號', width: '44px', sortable: false },
            { key: 'studentId', title: '學號', width: '96px', sortable: false },
            { key: 'studentName', title: '姓名', width: '88px', sortable: false },
            { key: 'classText', title: '班級', width: '104px', sortable: false },
            ...(range ? range.sessions : []).map((session) => ({
                key: `s${session.no}`,
                title: `${text(session.dateText)}（${text(session.weekdayText)}）${text(session.periodText)}`,
                sortable: false,
            })),
            { key: 'note', title: '備註', width: '88px', sortable: false },
        ];
        const data = (sheet.rows || []).map((row) => ({
            seq: text(row.seq),
            studentId: text(row.studentId),
            studentName: text(row.studentName),
            classText: text(row.classText),
            note: '',
        }));
        setStates(this.body, {
            sheet: { columns, data },
            footnote: range
                ? `本頁場次：${range.noText}（${range.dateText}），整學期共 ${sessions.length} 次；場次欄標題為「日期（星期）節次」。`
                : '這門開課沒有上課場次（未排定上課時間）。',
        });
        this.showSheet();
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
            title: isError ? '無法顯示點名單' : reason.title,
            description: isError ? (reason.message || '操作失敗，請稍後再試。') : reason.description,
        });
        this.sheetSection.hidden = true;
        this.noticeSection.hidden = false;
        this.toolbar.getRenderer().setState('printDisabled', true);
    }
}
