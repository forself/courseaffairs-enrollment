/**
 * 修課名單（E-ENR-18）：教師查看自己授課開課的修課學生。
 *
 * 定義：page-header、instructor-empty、instructor-roster-picker、instructor-roster.list
 */
import { PageBase, notifyError } from '../core/kit.js';

/** 開課摘要：上課時間、教室、已選/上限、候補人數，以及名單各狀態的人數。 */
function toOfferingInfo(offering, rows) {
    const counts = new Map();
    for (const row of rows) counts.set(row.statusText, (counts.get(row.statusText) || 0) + 1);
    const breakdown = [...counts].map(([status, count]) => `${status} ${count} 人`).join('、');
    return [
        { label: '課程', value: `${offering.code} ${offering.courseName}（${offering.courseType}・${offering.credits} 學分）` },
        { label: '上課時間', value: offering.timeText },
        { label: '教室', value: offering.roomName },
        { label: '已選/上限', value: offering.quotaText },
        { label: '候補人數', value: `${offering.waitlisted} 人` },
        { label: '名單狀態', value: breakdown || '尚無修課學生' },
    ];
}

export default class InstructorRostersPage extends PageBase {
    async render() {
        this.offeringId = null;

        const header = await this.renderDefinition(this.section(), 'page-header', {
            state: {
                title: '修課名單',
                description: '選擇自己授課的開課，查看修課學生、選課方式（分發、加選、加簽等）與目前狀態；核准停修的學生會在狀態欄標示為停修。',
            },
        });
        if (!header) return;

        this.emptyHost = this.section('page-section--card instructor-section');
        this.emptyHost.hidden = true;
        const empty = await this.renderDefinition(this.emptyHost, 'instructor-empty', {
            state: {
                title: '本學期沒有授課的開課',
                description: '目前的教師身分沒有授課的開課，所以沒有修課名單可以查看。',
            },
        });
        if (!empty) return;

        this.pickerHost = this.section('page-section--card instructor-section');
        this.picker = await this.renderDefinition(this.pickerHost, 'instructor-roster-picker', {
            state: { offeringItems: [], offeringId: null, offeringInfo: [] },
            commandRegistry: {
                'roster.offering-change': (_ctx, value) => this.run(() => this.selectOffering(value)),
            },
        });
        if (!this.picker) return;

        this.listHost = this.section('instructor-section');
        this.list = await this.renderDefinition(this.listHost, 'instructor-roster.list', {
            mode: 'list',
            pageSize: 50,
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

    selectOffering(value) {
        if (value === null || value === undefined || value === this.offeringId) return;
        this.offeringId = value;
        this.reload();
    }

    reload() {
        // 切換到其他角色的示範身分時路由會離開本頁，這裡不再向領域服務查教師資料。
        if (this.service.getIdentity()?.role !== this.meta.role) return;

        const offerings = this.service.listMyOfferings();
        const hasOfferings = offerings.length > 0;
        this.emptyHost.hidden = hasOfferings;
        this.pickerHost.hidden = !hasOfferings;
        this.listHost.hidden = !hasOfferings;

        // 身分切換後原本選的開課可能不屬於這位教師：重設為第一門。
        if (!offerings.some((offering) => offering.id === this.offeringId)) {
            this.offeringId = offerings[0]?.id ?? null;
        }

        const picker = this.picker.getRenderer();
        picker.setState('offeringItems', offerings.map((offering) => ({
            value: offering.id,
            label: `${offering.code}　${offering.courseName}`,
        })));
        picker.setState('offeringId', this.offeringId);

        if (this.offeringId === null) {
            picker.setState('offeringInfo', []);
            this.list.getRenderer().setData([], 0);
            return;
        }
        const roster = this.service.getRoster(this.offeringId);
        picker.setState('offeringInfo', toOfferingInfo(roster.offering, roster.rows));
        this.list.getRenderer().setData(roster.rows, roster.rows.length);
    }
}
