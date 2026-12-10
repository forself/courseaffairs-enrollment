/**
 * 教務處｜選課階段：系統開放選課階段（E-ENR-03）、系統關閉選課階段（E-ENR-12）。
 * 原分析文件為時間觸發；本示範改由教務處行政人員手動切換。
 *
 * 定義：page-header、registrar-phase.tool
 */
import { PageBase, confirmAction, Notification } from '../core/kit.js';

/**
 * 各階段的說明文字（只是顯示用的說明，實際管制由領域服務依階段判斷）。
 * 階段清單與名稱以 listPhases() 為準；這裡的鍵對應 registrar-phase.tool 定義中的四顆切換按鈕。
 * 取消候補、確認選課清單、撤回申請與審核不受階段限制（領域服務的實際行為）。
 */
const PHASE_GUIDE = {
    closed: {
        variant: 'info',
        allowed: '學生不能加選、退選、申請加簽或申請停修；可查詢開課與課程大綱。',
        impact: '切換後學生不能加選、退選、申請加簽或申請停修。',
    },
    addDrop: {
        variant: 'success',
        allowed: '學生可以加選、退選、候補、申請加簽與確認選課。',
        impact: '切換後學生可以加選、退選、候補、申請加簽與確認選課，但不能申請停修。',
    },
    withdrawal: {
        variant: 'warning',
        allowed: '學生可以對已選課程申請停修；不能再加選、退選或申請加簽。',
        impact: '切換後加退選截止，學生不能再加選、退選或申請加簽，但可以對已選課程申請停修。',
    },
    ended: {
        variant: 'info',
        allowed: '選課作業結束，學生不能加選、退選、申請加簽或申請停修。',
        impact: '切換後本學期選課作業結束，學生不能再加選、退選、申請加簽或申請停修。',
    },
};
const BUTTON_CODES = Object.keys(PHASE_GUIDE);
/** 生成器的狀態只接受 JSON 值；領域資料缺欄位時以 0 補上。 */
const count = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);

export default class RegistrarPhasePage extends PageBase {
    async render() {
        await this.renderDefinition(this.section(), 'page-header', {
            state: {
                title: '選課階段',
                description: '開放與關閉選課階段。原規劃由系統依排定時間自動切換，本示範以手動切換取代排程。',
            },
        });

        const commandRegistry = Object.fromEntries(BUTTON_CODES.map((code) => [
            `phase.switch.${code}`,
            () => this.run(() => this.switchPhase(code)),
        ]));
        this.tool = await this.renderDefinition(this.section(), 'registrar-phase.tool', {
            commandRegistry,
            state: this.buildState(),
        });
        if (!this.tool) return;
        this.watch(() => this.reload());
    }

    buildState() {
        const phases = this.service.listPhases();
        const current = this.service.getPhase();
        const { summary } = this.service.getStatistics();
        const guide = PHASE_GUIDE[current.code];
        const buttons = {};
        for (const code of BUTTON_CODES) {
            const phase = phases.find((item) => item.code === code);
            buttons[code] = {
                label: phase ? `切換為「${phase.label}」` : code,
                // 目前階段的那顆停用；領域服務沒有提供的階段也不可切換。
                disabled: !phase || code === current.code,
            };
        }
        return {
            currentText: `目前選課階段：${current.label}。${guide?.allowed || ''}`,
            currentVariant: guide?.variant || 'info',
            stats: [
                { label: '開課數', value: count(summary.offeringCount), icon: 'notes', color: 'primary' },
                { label: '選課人次', value: count(summary.enrollmentCount), icon: 'people', color: 'success' },
                { label: '候補人次', value: count(summary.waitlistCount), icon: 'queue', color: 'info' },
                { label: '審核中申請數', value: count(summary.pendingRequestCount), icon: 'clock', color: 'warning' },
            ],
            buttons,
            guideRows: phases.map((phase) => ({
                label: phase.label,
                allowed: PHASE_GUIDE[phase.code]?.allowed || '',
                currentText: phase.code === current.code ? '目前階段' : '',
            })),
        };
    }

    /** 切換身分或登出的瞬間本頁可能還沒被換掉；不是教務處身分時不再呼叫教務處的 API。 */
    isRegistrar() {
        return this.service.isLoggedIn() && this.service.getIdentity().role === 'registrar';
    }

    reload() {
        if (!this.tool || !this.isRegistrar()) return;
        const renderer = this.tool.getRenderer();
        const state = this.buildState();
        for (const key of ['currentText', 'currentVariant', 'stats', 'guideRows']) renderer.setState(key, state[key]);
        for (const code of BUTTON_CODES) {
            renderer.setState(`buttons.${code}.label`, state.buttons[code].label);
            renderer.setState(`buttons.${code}.disabled`, state.buttons[code].disabled);
        }
    }

    async switchPhase(code) {
        const target = this.service.listPhases().find((phase) => phase.code === code);
        const current = this.service.getPhase();
        if (!target || target.code === current.code) return;
        const confirmed = await confirmAction({
            title: '切換選課階段',
            message: `確定要把選課階段由「${current.label}」切換為「${target.label}」嗎？${PHASE_GUIDE[code].impact}`,
            confirmText: '切換',
        });
        if (!confirmed || this.dead) return;
        this.service.setPhase(code);
        Notification.success(`選課階段已切換為「${target.label}」。`);
    }
}
