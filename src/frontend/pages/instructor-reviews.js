/**
 * 待審核申請：加簽審核（E-ENR-11）、停修審核（E-ENR-16）。
 * 導師與系所主管是教師的職務；領域服務只回傳「輪到目前教師審」的申請，每筆帶 myStepRole。
 *
 * 定義：page-header、instructor-empty、instructor-reviews.list、instructor-review-detail、instructor-review.form
 */
import { PageBase, openDefinitionModal, notifyError, Notification } from '../core/kit.js';

/**
 * 審核歷程：領域的關卡資料 → ApprovalTimeline 的 steps。
 * 時間沿用領域服務的顯示格式（YYYY/MM/DD HH:mm）：ApprovalTimeline 對可解析的時間會改用語系的日期格式，
 * 而 JSON 定義無法傳入 formatTime，所以加上「審核」字尾，讓元件依其「無法解析就原樣顯示」的規則照原文字呈現。
 */
function toTimelineSteps(steps) {
    return (steps || []).map((step) => ({
        id: step.seq,
        title: step.role,
        actor: step.assigneeName,
        time: step.atText ? `${step.atText} 審核` : '',
        status: step.state,
        comment: step.comment || '',
    }));
}

/** 申請內容：加簽看名額與已核准加簽數；停修看學分小計。 */
function toDetailItems(request, myStepRole) {
    const head = [
        { label: '申請編號', value: request.id },
        { label: '申請類別', value: request.typeText },
        { label: '我的關卡', value: myStepRole },
        { label: '學生', value: `${request.studentId} ${request.studentName}` },
        { label: '系所年級班級', value: request.studentClassText },
        { label: '課程', value: `${request.code} ${request.courseName}` },
        { label: '授課教師', value: request.instructorName },
    ];
    const body = request.type === 'withdrawal'
        ? [
            { label: '停修理由', value: request.reason },
            { label: '本學期學分小計', value: `${request.studentCreditTotal} 學分` },
            { label: '停修後學分小計', value: `${request.creditAfterWithdrawal} 學分` },
        ]
        : [
            { label: '加簽理由', value: request.reason },
            { label: '已選/上限', value: request.quotaText },
            { label: '已核准加簽數', value: `${request.approvedOverrides} 人` },
        ];
    return [...head, ...body, { label: '申請時間', value: request.createdAtText }];
}

/** 審核後的通知文字：以審核後的申請狀態為準，查不到時退回審核前的關卡位置判斷。 */
function outcomeMessage(decision, before, after) {
    if (decision === '退回') return `申請 ${before.id} 已退回，審核意見已通知學生。`;
    const steps = before.steps || [];
    const wasLastStep = steps.length === 0 || steps[steps.length - 1].state === 'current';
    const finished = after ? after.status === '核准' : wasLastStep;
    if (!finished) {
        const next = (after?.steps || []).find((step) => step.state === 'current');
        const nextText = next ? `（${next.role}${next.assigneeName ? ` ${next.assigneeName}` : ''}）` : '';
        return `申請 ${before.id} 已核准，送交下一關${nextText}審核。`;
    }
    return before.type === 'withdrawal'
        ? `申請 ${before.id} 已核准，三關審核完成，該筆選課紀錄已改為停修並通知學生。`
        : `申請 ${before.id} 已核准，系統已為該生建立選課紀錄（選課方式：加簽）並通知學生。`;
}

export default class InstructorReviewsPage extends PageBase {
    async render() {
        this.filters = {};
        this.modal = null;

        this.header = await this.renderDefinition(this.section(), 'page-header', {
            state: { title: '待審核申請', description: '' },
        });
        if (!this.header) return;

        this.emptyHost = this.section('page-section--card instructor-section');
        this.emptyHost.hidden = true;
        const empty = await this.renderDefinition(this.emptyHost, 'instructor-empty', {
            state: {
                title: '目前沒有待審核的申請',
                description: '有學生向您申請加簽，或停修申請輪到您這一關時，會出現在這裡。',
            },
        });
        if (!empty) return;

        this.listHost = this.section('instructor-section');
        this.list = await this.renderDefinition(this.listHost, 'instructor-reviews.list', {
            mode: 'list',
            pageSize: 20,
            onSearch: (filters) => {
                this.filters = filters || {};
                this.run(() => this.reload());
            },
            onAction: (action, row) => this.run(() => this.handleAction(action, row)),
        });
        if (!this.list) return;

        this.reload();
        this.watch(() => {
            try {
                this.reload();
            } catch (error) {
                notifyError(error);
            }
        });
    }

    /** 頁首說明：帶出目前教師這次是以哪些職務審核。 */
    describe(rows) {
        const who = this.service.getIdentity()?.label || '';
        const prefix = who ? `目前身分：${who}。` : '';
        const rule = '加簽由授課教師一關審核；停修依導師 → 授課教師 → 系所主管三關依序審核，任一關退回即結案。';
        if (rows.length === 0) return `${prefix}目前沒有輪到您審核的申請。${rule}`;
        const roles = [...new Set(rows.map((row) => row.myStepRole).filter(Boolean))].join('、');
        return `${prefix}您以${roles}的職務有 ${rows.length} 筆申請待審核。${rule}`;
    }

    reload() {
        // 切換到其他角色的示範身分時路由會離開本頁，這裡不再向領域服務查教師資料。
        if (this.service.getIdentity()?.role !== this.meta.role) return;

        const all = this.service.listPendingReviews();
        const type = this.filters.type || '';
        const rows = type ? all.filter((row) => row.type === type) : all;
        this.header.getRenderer().setState('description', this.describe(all));
        this.emptyHost.hidden = all.length > 0;
        this.listHost.hidden = all.length === 0;
        this.list.getRenderer().setData(rows, rows.length);
    }

    async handleAction(action, row) {
        if (action !== 'review' || !row) return;
        const request = this.service.getRequest(row.id);
        const myStepRole = row.myStepRole || request.currentStepText || '';
        this.modal?.close();
        this.modal = await openDefinitionModal({
            title: `審核${request.typeText}申請｜${request.studentName}・${request.courseName}`,
            sections: [
                {
                    definition: 'instructor-review-detail',
                    rendererOptions: {
                        state: {
                            items: toDetailItems(request, myStepRole),
                            steps: toTimelineSteps(request.steps),
                            formHeading: myStepRole ? `我的審核（${myStepRole}）` : '我的審核',
                        },
                    },
                },
                {
                    definition: 'instructor-review.form',
                    onSave: (values) => this.submitReview(request, values),
                },
            ],
        });
        if (this.dead) this.modal.close();
    }

    /** 送出審核；領域服務丟出的錯誤（例如退回未填意見）由對話框顯示成通知，表單不關閉。 */
    submitReview(request, values) {
        const decision = values.decision;
        const comment = String(values.comment ?? '').trim();
        // review() 回傳審核後的申請明細（含 status 與 steps）。
        const after = this.service.review(request.id, decision, comment) || null;
        Notification.success(outcomeMessage(decision, request, after));
    }

    destroy() {
        this.modal?.close();
        this.modal = null;
        super.destroy();
    }
}
