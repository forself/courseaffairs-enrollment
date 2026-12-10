/**
 * 課程成績單報表（/instructor/gradesheet）：教師選擇自己授課的開課，顯示修課學生的成績、等第、結果與統計。
 *
 * 定義：page-header、report-toolbar-select、report-notice、report-head、report-gradesheet
 * 列印：操作列的「列印」呼叫 window.print()，版面由 styles/reports.css 的 @media print 處理（直向 A4，只留報表紙面）。
 */
import { PageBase } from '../core/kit.js';

const text = (value) => (value === null || value === undefined ? '' : String(value));

function setStates(part, values) {
    const renderer = part.getRenderer();
    for (const [path, value] of Object.entries(values)) renderer.setState(path, value);
}

export default class GradesheetPage extends PageBase {
    async render() {
        this.offeringId = null;

        await this.renderDefinition(this.section('no-print'), 'page-header', {
            state: { title: '課程成績單', description: '選擇自己授課的開課，顯示修課學生的成績、等第與及格統計，可列印。' },
        });

        this.toolbar = await this.renderDefinition(this.section('page-section--card no-print'), 'report-toolbar-select', {
            commandRegistry: {
                'report.print': () => window.print(),
                'report.target-change': (_ctx, value) => {
                    if (value === null || value === undefined || value === this.offeringId) return;
                    this.offeringId = value;
                    this.reload();
                },
            },
            state: { targetLabel: '開課', targetItems: [], targetId: null, printDisabled: true },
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
        this.body = await this.renderDefinition(this.sheetSection, 'report-gradesheet', {
            state: { stats: [], rows: [] },
        });
        if (!this.body) return;

        this.reload();
        this.watch(() => this.reload());
    }

    reload() {
        let sheet;
        try {
            const offerings = this.service.listMyOfferings();
            if (!offerings.some((offering) => offering.id === this.offeringId)) {
                this.offeringId = offerings[0]?.id ?? null;
            }
            setStates(this.toolbar, {
                targetItems: offerings.map((offering) => ({
                    value: offering.id,
                    label: `${text(offering.code)}　${text(offering.courseName)}（${text(offering.instructorName)}）`,
                })),
                targetId: this.offeringId,
            });
            if (this.offeringId === null) {
                this.showNotice({ title: '本學期沒有授課的開課', description: '目前的教師身分在本學期沒有授課的開課，無法產生課程成績單。' });
                return;
            }
            sheet = this.service.getGradeSheet(this.offeringId);
        } catch (error) {
            this.showNotice(error);
            return;
        }

        const offering = sheet.offering || {};
        const rows = sheet.rows || [];
        // 停修的學生仍列在表上（結果欄為「停修」），但不算在修課人數與統計內。
        const withdrawnCount = Number(sheet.withdrawnCount) || 0;
        const studentCount = rows.length - withdrawnCount;
        setStates(this.head, {
            title: '課程成績單',
            subtitle: text(sheet.termLabel),
            meta: [
                { label: '課程', value: text(offering.courseName) },
                { label: '選課代碼', value: text(offering.code) },
                { label: '授課教師', value: text(offering.instructorName) },
                { label: '修課人數', value: withdrawnCount > 0 ? `${studentCount} 人（另有停修 ${withdrawnCount} 人）` : `${studentCount} 人` },
            ],
            generatedText: `製表時間：${text(sheet.generatedAtText)}`,
        });
        setStates(this.body, {
            stats: [
                { label: '平均', value: text(sheet.averageText) },
                { label: '及格人數', value: text(sheet.passCount) },
                { label: '不及格人數', value: text(sheet.failCount) },
                { label: '未送出人數', value: text(sheet.pendingCount) },
            ],
            rows: rows.map((row) => ({
                seq: text(row.seq),
                studentId: text(row.studentId),
                studentName: text(row.studentName),
                classText: text(row.classText),
                scoreText: text(row.scoreText),
                gradeText: text(row.gradeText),
                resultText: text(row.resultText),
            })),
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
            title: isError ? '無法顯示課程成績單' : reason.title,
            description: isError ? (reason.message || '操作失敗，請稍後再試。') : reason.description,
        });
        this.sheetSection.hidden = true;
        this.noticeSection.hidden = false;
        this.toolbar.getRenderer().setState('printDisabled', true);
    }
}
