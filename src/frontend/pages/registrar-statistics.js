/**
 * 教務處｜選課統計：選課統計（E-ENR-20）、未達開課人數檢查（E-ENR-13）。
 *
 * 定義：page-header、registrar-statistics.tool（摘要）、registrar-statistics.list（統計列表）、
 *       registrar-roster.tool（修課名單對話框）
 */
import { PageBase, loadDefinition, openDefinitionModal } from '../core/kit.js';

/** 生成器的狀態只接受 JSON 值；領域資料缺欄位時以預設值補上。 */
const text = (value) => (value === undefined || value === null ? '' : String(value));
const count = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);

export default class RegistrarStatisticsPage extends PageBase {
    async render() {
        await this.renderDefinition(this.section(), 'page-header', {
            state: {
                title: '選課統計',
                description: '各開課的選課、候補與審核中加簽人數，並標示額滿與未達開課人數下限的課程；可由列表開啟修課名單。',
            },
        });

        const statistics = this.service.getStatistics();
        this.summary = await this.renderDefinition(this.section(), 'registrar-statistics.tool', {
            state: { stats: this.buildStats(statistics.summary) },
        });
        if (!this.summary) return;

        // 開課單位的下拉選項屬於執行期資料：由領域服務取得後補進定義，再交給生成器。
        this.departments = this.service.listDepartments();
        const definition = await loadDefinition('registrar-statistics.list');
        definition.searchFields.find((field) => field.name === 'deptId').options =
            this.departments.map((dept) => ({ value: dept.id, label: dept.name }));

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

    buildStats(summary) {
        return [
            { label: '開課數', value: count(summary.offeringCount), icon: 'notes', color: 'primary' },
            { label: '選課人次', value: count(summary.enrollmentCount), icon: 'people', color: 'success' },
            { label: '候補人次', value: count(summary.waitlistCount), icon: 'queue', color: 'info' },
            { label: '額滿門數', value: count(summary.fullCount), icon: 'done-all', color: 'danger' },
            { label: '未達開課人數門數', value: count(summary.belowMinCount), icon: 'warning', color: 'warning' },
            { label: '審核中申請數', value: count(summary.pendingRequestCount), icon: 'clock', color: 'warning' },
        ];
    }

    /** 切換身分或登出的瞬間本頁可能還沒被換掉；不是教務處身分時不再呼叫教務處的 API。 */
    isRegistrar() {
        return this.service.isLoggedIn() && this.service.getIdentity().role === 'registrar';
    }

    reload() {
        if (!this.isRegistrar()) return;
        const { summary, rows } = this.service.getStatistics();
        this.summary.getRenderer().setState('stats', this.buildStats(summary));
        const filtered = this.applyFilters(rows);
        this.list.getRenderer().setData(filtered, filtered.length);
    }

    /** 搜尋條件只是對領域服務回傳的統計列做畫面篩選，不涉及業務規則。 */
    applyFilters(rows) {
        const keyword = text(this.filters.keyword).trim().toLowerCase();
        const deptId = text(this.filters.deptId);
        const status = text(this.filters.status);
        const deptName = deptId ? this.departments.find((dept) => String(dept.id) === deptId)?.name : '';
        return rows.filter((row) => {
            if (keyword && ![row.courseName, row.code, row.instructorName]
                .some((value) => text(value).toLowerCase().includes(keyword))) return false;
            if (deptId && (row.deptId !== undefined ? String(row.deptId) !== deptId : row.deptName !== deptName)) return false;
            if (status && row.statusText !== status) return false;
            return true;
        });
    }

    async handleAction(action, row) {
        if (action !== 'roster' || !row) return;
        const { offering, rows } = this.service.getRoster(row.id);
        await openDefinitionModal({
            title: `${offering.courseName}｜修課名單`,
            definition: 'registrar-roster.tool',
            mode: 'tool',
            rendererOptions: {
                state: {
                    offeringItems: [
                        { label: '選課代碼', value: text(offering.code) },
                        { label: '課程名稱', value: text(offering.courseName) },
                        { label: '開課單位', value: text(offering.deptName) },
                        { label: '授課教師', value: text(offering.instructorName) },
                        { label: '上課時間', value: text(offering.timeText) },
                        { label: '教室', value: text(offering.roomName) },
                        { label: '已選/上限', value: text(offering.quotaText) },
                        { label: '候補人數', value: text(offering.waitlisted) },
                    ],
                    rosterTitle: `修課名單（共 ${rows.length} 筆）`,
                    rows: rows.map((item, index) => ({
                        seq: index + 1,
                        studentId: text(item.studentId),
                        studentName: text(item.studentName),
                        classText: text(item.classText),
                        methodText: text(item.methodText),
                        statusText: text(item.statusText),
                        changedAtText: text(item.changedAtText),
                    })),
                },
            },
        });
    }
}
