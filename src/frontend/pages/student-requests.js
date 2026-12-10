/**
 * 加簽與停修申請：申請紀錄（E-ENR-17）、檢視審核歷程、撤回申請（E-SYS-09）。
 * 審核關卡：加簽一關（授課教師）；停修三關（導師→授課教師→系所主管）。
 *
 * 定義：page-header、student-requests-empty、student-requests.list、student-request-detail
 *
 * 能否撤回由領域服務回傳的 hideWithdrawRequest 旗標決定；本頁只做類別與狀態的顯示篩選。
 */
import { PageBase, openDefinitionModal, confirmAction, notifyError, Notification } from '../core/kit.js';

/** 工具頁的 state 只接受 JSON 相容的值：把可能缺漏的欄位轉成字串。 */
const text = (value) => (value === null || value === undefined ? '' : String(value));

export default class StudentRequestsPage extends PageBase {
    async render() {
        await this.renderDefinition(this.section(), 'page-header', {
            state: {
                title: '加簽與停修申請',
                description: '查看加簽與停修申請的審核進度與歷程；尚在審核中的申請可以撤回。',
            },
        });

        // 空狀態與列表各佔一個版面區塊，依「是否有任何申請」擇一顯示。
        this.emptySection = this.section('page-section--card');
        this.emptySection.hidden = true;
        const empty = await this.renderDefinition(this.emptySection, 'student-requests-empty', {
            commandRegistry: {
                'requests.go-offerings': () => this.router.navigate('/student/offerings'),
                'requests.go-enrollments': () => this.router.navigate('/student/enrollments'),
            },
        });
        if (!empty) return;

        this.filters = {};
        this.listSection = this.section();
        this.list = await this.renderDefinition(this.listSection, 'student-requests.list', {
            mode: 'list',
            pageSize: 20,
            onSearch: (filters) => {
                this.filters = filters || {};
                this.reload();
            },
            onAction: (action, row) => this.run(() => this.handleAction(action, row)),
        });
        if (!this.list) return;

        this.load();
        this.watch(() => this.reload());
    }

    load() {
        const all = this.service.getMyRequests();
        const { type, status } = this.filters;
        const rows = all.filter((row) => (!type || row.type === type) && (!status || row.status === status));
        this.emptySection.hidden = all.length > 0;
        this.listSection.hidden = all.length === 0;
        this.list.getRenderer().setData(rows, rows.length);
    }

    /** 領域狀態異動或變更篩選條件時呼叫。切換成其他角色或登出的瞬間本頁即將被換掉，這兩種錯誤不必顯示。 */
    reload() {
        try {
            this.load();
        } catch (error) {
            if (error?.code === 'FORBIDDEN' || error?.code === 'NOT_LOGGED_IN') return;
            notifyError(error);
        }
    }

    async handleAction(action, row) {
        if (!row) return;
        if (action === 'view') {
            const request = this.service.getRequest(row.id);
            const steps = request.steps || [];
            await openDefinitionModal({
                title: `${request.typeText}申請 ${request.id}`,
                definition: 'student-request-detail',
                mode: 'tool',
                rendererOptions: {
                    state: {
                        items: [
                            { label: '申請編號', value: text(request.id) },
                            { label: '類別', value: text(request.typeText) },
                            { label: '課程', value: `${text(request.courseName)}（選課代碼 ${text(request.code)}）` },
                            { label: '授課教師', value: text(request.instructorName) },
                            { label: '事由', value: text(request.reason) },
                            { label: '申請時間', value: text(request.createdAtText) },
                            { label: '狀態', value: text(request.status) },
                        ],
                        flowText: `審核關卡：${steps.map((step) => text(step.role)).join('→')}`,
                        // 領域服務的 state（pending／current／approved／returned／cancelled）與 ApprovalTimeline 的 status 同名，直接帶入。
                        steps: steps.map((step) => ({
                            id: text(step.seq),
                            title: text(step.role),
                            actor: text(step.assigneeName),
                            time: text(step.atText),
                            status: text(step.state),
                            comment: text(step.comment),
                        })),
                    },
                },
            });
        } else if (action === 'withdrawRequest') {
            const confirmed = await confirmAction({
                title: '撤回申請',
                message: `確定要撤回〈${row.courseName}〉的${row.typeText}申請（申請編號 ${row.id}）嗎？撤回後如仍有需要，須重新提出申請。`,
                confirmText: '撤回',
            });
            if (!confirmed || this.dead) return;
            const result = this.service.withdrawRequest(row.id);
            Notification.success(result?.message || `已撤回申請 ${row.id}。`);
        }
    }
}
