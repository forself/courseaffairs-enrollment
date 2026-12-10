/**
 * 我的選課：個人選課清單（E-ENR-17）、退選（E-ENR-07）、取消候補（E-ENR-09）、
 * 確認選課清單（E-ENR-14）、申請停修（E-ENR-15）。
 *
 * 定義：page-header、student-enrollments-summary、student-enrollments.list、student-waitlist.list、
 *       student-withdrawal-request.form、offering.detail
 *
 * 能否退選、停修等規則都在領域服務；本頁只依服務回傳的 hideXxx 旗標顯示列動作，並呈現服務的訊息。
 */
import { PageBase, openDefinitionModal, confirmAction, notifyError, Notification } from '../core/kit.js';

export default class StudentEnrollmentsPage extends PageBase {
    async render() {
        await this.renderDefinition(this.section(), 'page-header', {
            state: {
                title: '我的選課',
                description: '檢視本學期已選課程與候補中的課程，可退選、取消候補、申請停修，並確認選課清單。',
            },
        });

        this.summary = await this.renderDefinition(this.section('page-section--card'), 'student-enrollments-summary', {
            state: this.summaryState(),
            commandRegistry: {
                'enrollments.confirm': () => this.run(() => this.confirmList()),
            },
        });
        if (!this.summary) return;

        this.enrolledList = await this.renderDefinition(this.section(), 'student-enrollments.list', {
            mode: 'list',
            pageSize: 20,
            onAction: (action, row) => this.run(() => this.handleEnrollmentAction(action, row)),
        });
        if (!this.enrolledList) return;

        this.waitlist = await this.renderDefinition(this.section(), 'student-waitlist.list', {
            mode: 'list',
            pageSize: 10,
            onAction: (action, row) => this.run(() => this.handleWaitlistAction(action, row)),
        });
        if (!this.waitlist) return;

        this.load();
        this.watch(() => this.reload());
    }

    /** 由領域服務的回傳值組出摘要區的 state；未傳入資料時給空白初值（綁定路徑必須先存在）。 */
    summaryState(mine = null, waitlist = [], phase = null) {
        if (!mine) {
            return { stats: [], confirmVariant: 'info', confirmMessage: '', phaseText: '' };
        }
        // 三種確認狀態用不同的 variant：尚未確認（info）、已確認（success）、確認後又有異動（warning）。
        let confirmVariant = 'info';
        let confirmMessage = '尚未確認選課清單。請核對下方的已選課程後，按「確認選課清單」。';
        if (mine.confirmed && mine.needsReconfirm) {
            confirmVariant = 'warning';
            confirmMessage = `選課清單在 ${mine.confirmedAtText} 確認後又有異動，請重新確認選課清單。`;
        } else if (mine.confirmed) {
            confirmVariant = 'success';
            confirmMessage = `已於 ${mine.confirmedAtText} 確認選課清單（確認時共 ${mine.confirmedCreditTotal} 學分）。`;
        }
        return {
            stats: [
                { label: '已選學分', value: String(mine.creditTotal), icon: 'bar-chart', color: 'primary' },
                { label: '已選課程數', value: String(mine.courseCount), icon: 'notes', color: 'success' },
                { label: '學分下限／上限', value: `${mine.creditMin}／${mine.creditMax}`, icon: 'straighten', color: 'info' },
                { label: '候補中', value: String(waitlist.length), icon: 'queue', color: 'warning' },
            ],
            confirmVariant,
            confirmMessage,
            // 階段說明由領域服務提供，頁面不自行解讀各階段可做的事。
            phaseText: `目前選課階段：${phase.label}。${phase.description || ''}`,
        };
    }

    /** 重新向領域服務取資料，同時更新摘要與兩個列表。 */
    load() {
        const mine = this.service.getMyEnrollments();
        const waitlist = this.service.getMyWaitlist();
        const phase = this.service.getPhase();
        this.creditTotal = mine.creditTotal;

        const renderer = this.summary.getRenderer();
        for (const [path, value] of Object.entries(this.summaryState(mine, waitlist, phase))) {
            renderer.setState(path, value);
        }
        this.enrolledList.getRenderer().setData(mine.rows, mine.rows.length);
        this.waitlist.getRenderer().setData(waitlist, waitlist.length);
    }

    /** 領域狀態異動時呼叫。切換成其他角色或登出的瞬間本頁即將被換掉，這兩種錯誤不必顯示。 */
    reload() {
        try {
            this.load();
        } catch (error) {
            if (error?.code === 'FORBIDDEN' || error?.code === 'NOT_LOGGED_IN') return;
            notifyError(error);
        }
    }

    async confirmList() {
        const mine = this.service.getMyEnrollments();
        const confirmed = await confirmAction({
            title: '確認選課清單',
            message: `目前已選 ${mine.courseCount} 門課程、共 ${mine.creditTotal} 學分。確認後若再有加退選異動，必須重新確認。確定要確認選課清單嗎？`,
            confirmText: '確認清單',
        });
        if (!confirmed || this.dead) return;
        const result = this.service.confirmEnrollment();
        Notification.success(result?.message || `已確認選課清單，共 ${result.creditTotal} 學分。`);
    }

    async handleEnrollmentAction(action, row) {
        if (!row) return;
        if (action === 'syllabus') {
            const { syllabus, ...offering } = this.service.getOffering(row.offeringId);
            await openDefinitionModal({
                title: `${offering.courseName}｜開課資料與課程大綱`,
                definition: 'offering.detail',
                mode: 'detail',
                data: { ...offering, ...syllabus },
            });
        } else if (action === 'drop') {
            const confirmed = await confirmAction({
                title: '退選',
                message: `確定要退選〈${row.courseName}〉（選課代碼 ${row.code}，${row.credits} 學分）嗎？`,
                confirmText: '退選',
            });
            if (!confirmed || this.dead) return;
            const result = this.service.drop(row.id);
            Notification.success(result?.message || `已退選〈${row.courseName}〉。`);
        } else if (action === 'withdraw') {
            const credits = Number(row.credits) || 0;
            const creditTotal = Number(this.creditTotal) || 0;
            await openDefinitionModal({
                title: '申請停修',
                definition: 'student-withdrawal-request.form',
                data: {
                    courseName: row.courseName,
                    code: row.code,
                    instructorName: row.instructorName,
                    credits: String(credits),
                    creditTotal: String(creditTotal),
                    creditAfter: String(creditTotal - credits),
                    reason: '',
                },
                onSave: (values) => {
                    const request = this.service.requestWithdrawal(row.id, values.reason);
                    Notification.success(
                        `停修申請已送出（申請編號 ${request.id}）。審核關卡：導師→授課教師→系所主管，進度可在「加簽與停修申請」查看。`,
                        { duration: 6000 },
                    );
                },
            });
        }
    }

    async handleWaitlistAction(action, row) {
        if (!row || action !== 'cancelWaitlist') return;
        const confirmed = await confirmAction({
            title: '取消候補',
            message: `確定要取消〈${row.courseName}〉（選課代碼 ${row.code}）的候補嗎？取消後候補序將不保留。`,
            confirmText: '取消候補',
            cancelText: '保留候補',
        });
        if (!confirmed || this.dead) return;
        const result = this.service.cancelWaitlist(row.id);
        Notification.success(result?.message || `已取消〈${row.courseName}〉的候補。`);
    }
}
