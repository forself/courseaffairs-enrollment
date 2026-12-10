/**
 * 成績單報表。
 * 學生（/student/transcript）看自己的歷年成績；教務處（/registrar/transcript）先選學生再查。兩者共用，以 this.meta.role 區分。
 *
 * 定義：page-header、report-toolbar-print（學生）或 report-toolbar-select（教務處）、report-notice、
 *       report-head、report-transcript（外框：學年期插槽＋總計）、report-transcript-term（單一學年期，依學年期數量重複渲染）
 * 列印：操作列的「列印」呼叫 window.print()，版面由 styles/reports.css 的 @media print 處理（直向 A4，只留報表紙面）。
 */
import { PageBase } from '../core/kit.js';

const text = (value) => (value === null || value === undefined ? '' : String(value));

function setStates(part, values) {
    const renderer = part.getRenderer();
    for (const [path, value] of Object.entries(values)) renderer.setState(path, value);
}

export default class TranscriptPage extends PageBase {
    async render() {
        this.isRegistrar = this.meta.role === 'registrar';
        this.studentId = null;
        this.loadSeq = 0;
        /** 各學年期區段的 renderer（與畫面順序一致）；重載時就地更新、多的銷毀、少的補上。 */
        this.termParts = [];

        await this.renderDefinition(this.section('no-print'), 'page-header', {
            state: this.isRegistrar
                ? { title: '學生成績單', description: '選擇學生後顯示該生各學年期的成績、學期小計與總計，可列印。' }
                : { title: '我的成績單', description: '各學年期的修課成績、學期小計與總計，可列印。' },
        });

        const commandRegistry = {
            'report.print': () => window.print(),
            'report.target-change': (_ctx, value) => {
                if (value === null || value === undefined || value === this.studentId) return;
                this.studentId = value;
                this.reload();
            },
        };
        this.toolbar = this.isRegistrar
            ? await this.renderDefinition(this.section('page-section--card no-print'), 'report-toolbar-select', {
                commandRegistry,
                state: { targetLabel: '學生（可輸入學號、姓名或班級搜尋）', targetItems: [], targetId: null, printDisabled: true },
            })
            : await this.renderDefinition(this.section('page-section--card no-print'), 'report-toolbar-print', {
                commandRegistry,
                state: { hint: '列印時只會印出下方的成績單（直向 A4）。', printDisabled: true },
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
        this.body = await this.renderDefinition(this.sheetSection, 'report-transcript', {
            state: { totals: [] },
        });
        if (!this.body) return;

        this.reload();
        this.watch(() => this.reload());
    }

    reload() {
        const seq = ++this.loadSeq;
        let transcript;
        try {
            if (this.isRegistrar) {
                const students = this.service.listStudents();
                if (!students.some((student) => student.id === this.studentId)) {
                    this.studentId = students[0]?.id ?? null;
                }
                setStates(this.toolbar, {
                    targetItems: students.map((student) => ({
                        value: student.id,
                        label: [student.id, student.name, student.classText].map(text).filter(Boolean).join('　'),
                    })),
                    targetId: this.studentId,
                });
                if (this.studentId === null) {
                    this.showNotice({ title: '沒有學生資料', description: '目前沒有可查詢成績的學生。' });
                    return;
                }
                transcript = this.service.getTranscript(this.studentId);
            } else {
                transcript = this.service.getMyTranscript();
            }
        } catch (error) {
            this.showNotice(error);
            return;
        }

        const student = transcript.student || {};
        const terms = transcript.terms || [];
        if (terms.length === 0) {
            this.showNotice({
                title: '尚無成績紀錄',
                description: `${[student.id, student.name].map(text).filter(Boolean).join(' ')} 目前沒有任何學年期的成績。`.trim(),
            });
            return;
        }

        setStates(this.head, {
            title: '學生成績單',
            subtitle: `歷年成績（共 ${terms.length} 個學年期）`,
            meta: [
                { label: '學號', value: text(student.id) },
                { label: '姓名', value: text(student.name) },
                { label: '系所', value: text(student.deptName) },
                { label: '班級', value: text(student.classText) },
                { label: '入學年度', value: text(student.entryYear) },
            ],
            generatedText: `製表時間：${text(transcript.generatedAtText)}`,
        });
        setStates(this.body, {
            totals: [
                { label: '累計實得學分', value: text(transcript.totalCreditsEarned) },
                { label: '總平均', value: text(transcript.overallAverageText) },
            ],
        });
        this.showSheet();
        this.renderTerms(terms, seq).catch((error) => {
            if (this.dead || seq !== this.loadSeq) return;
            this.showNotice(error);
        });
    }

    /**
     * 學年期數量是動態的：同一份 report-transcript-term 定義，每個學年期各渲染一份到外框的插槽。
     * 已存在的區段就地更新資料；多出來的銷毀；不足的依序補上。期間若又觸發新的重載（seq 變了）就停手。
     */
    async renderTerms(terms, seq) {
        const host = this.body.getRenderer().getHost('transcript-terms');
        while (this.termParts.length > terms.length) this.dropPart(this.termParts.pop());

        for (const [index, term] of terms.entries()) {
            const state = {
                termLabel: text(term.termLabel),
                rows: (term.rows || []).map((row) => ({
                    courseCode: text(row.courseCode),
                    courseName: text(row.courseName),
                    courseType: text(row.courseType),
                    credits: text(row.credits),
                    scoreText: text(row.scoreText),
                    gradeText: text(row.gradeText),
                    resultText: text(row.resultText),
                })),
                subtotal: [
                    { label: '修習學分', value: text(term.creditsAttempted) },
                    { label: '實得學分', value: text(term.creditsEarned) },
                    { label: '學期平均', value: text(term.averageText) },
                ],
            };
            if (index < this.termParts.length) {
                setStates(this.termParts[index], state);
                continue;
            }
            const part = await this.renderDefinition(host, 'report-transcript-term', { state });
            if (!part) return;
            if (seq !== this.loadSeq) {
                // 等待期間已有較新的重載接手，這一份不再需要。
                this.dropPart(part);
                return;
            }
            this.termParts.push(part);
        }
    }

    /** 銷毀一份學年期區段，並從頁面的銷毀登記表移除（否則反覆重載會一直累積已銷毀的 renderer）。 */
    dropPart(part) {
        this.release(part);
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
            title: isError ? '無法顯示成績單' : reason.title,
            description: isError ? (reason.message || '操作失敗，請稍後再試。') : reason.description,
        });
        this.sheetSection.hidden = true;
        this.noticeSection.hidden = false;
        this.toolbar.getRenderer().setState('printDisabled', true);
    }
}
