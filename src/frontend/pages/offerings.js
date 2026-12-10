/**
 * 開課查詢（E-ENR-01）、課程大綱（E-ENR-02）、加選（E-ENR-06）、申請加簽（E-ENR-10）、取消候補（E-ENR-09）。
 * 學生與訪客共用：訪客只能查詢與看大綱（列動作由領域服務回傳的 hideXxx 旗標決定是否顯示）。
 *
 * 定義：page-header、offerings.list、offering.detail、override-request.form
 */
import { PageBase, loadDefinition, openDefinitionModal, Notification } from '../core/kit.js';

export default class OfferingsPage extends PageBase {
    async render() {
        const isGuest = this.meta.role === 'guest';
        await this.renderDefinition(this.section(), 'page-header', {
            state: {
                title: isGuest ? '開課查詢' : '開課查詢與加選',
                description: isGuest
                    ? '訪客可查詢已公告的開課、剩餘名額與課程大綱。'
                    : '查詢已公告的開課並加選；額滿時加選會排入候補，額滿或不符限修條件時可向授課教師申請加簽。',
            },
        });

        // 下拉選項屬於執行期資料：由領域服務取得後補進定義，再交給生成器。
        const definition = await loadDefinition('offerings.list');
        definition.searchFields.find((field) => field.name === 'deptId').options =
            this.service.listDepartments().map((dept) => ({ value: dept.id, label: dept.name }));

        this.filters = {};
        this.list = await this.renderDefinition(this.section(), definition, {
            mode: 'list',
            pageSize: 20,
            onSearch: (filters) => {
                this.filters = filters || {};
                this.reload();
            },
            onAction: (action, row) => this.run(() => this.handleAction(action, row)),
        });
        if (!this.list) return;
        this.reload();
        this.watch(() => this.reload());
    }

    reload() {
        const { keyword, deptId, courseType, day, onlyAvailable } = this.filters;
        const rows = this.service.searchOfferings({
            keyword: keyword || '',
            deptId: deptId || '',
            courseType: courseType || '',
            day: day ? Number(day) : null,
            onlyAvailable: onlyAvailable === true || onlyAvailable === 'true',
        });
        this.list.getRenderer().setData(rows, rows.length);
    }

    async handleAction(action, row) {
        if (!row) return;
        if (action === 'syllabus') {
            const { syllabus, ...offering } = this.service.getOffering(row.id);
            await openDefinitionModal({
                title: `${offering.courseName}｜開課資料與課程大綱`,
                definition: 'offering.detail',
                mode: 'detail',
                data: { ...offering, ...syllabus },
            });
        } else if (action === 'enroll') {
            const result = this.service.enroll(row.id);
            if (result.result === 'waitlisted') Notification.warning(result.message);
            else Notification.success(result.message);
        } else if (action === 'override') {
            await openDefinitionModal({
                title: '申請加簽',
                definition: 'override-request.form',
                data: { ...row, reason: '' },
                onSave: (values) => {
                    const request = this.service.requestOverride(row.id, values.reason);
                    Notification.success(`加簽申請已送出（申請編號 ${request.id}），待授課教師審核。`);
                },
            });
        } else if (action === 'cancelWaitlist') {
            const entry = this.service.getMyWaitlist().find((item) => item.offeringId === row.id);
            if (!entry) return;
            this.service.cancelWaitlist(entry.id);
            Notification.success(`已取消〈${row.courseName}〉的候補。`);
        }
    }
}
