/**
 * 通知：使用者查詢通知（E-SYS-08）。所有角色共用；訪客沒有通知，只顯示提示。
 * 外殼右上角的通知數由主程式（app.js）處理，這裡只管本頁內容。
 *
 * 定義：page-header、notifications.list（通知列表）、notifications-guest.tool（訪客提示）
 */
import { PageBase, Notification, notifyError } from '../core/kit.js';

export default class NotificationsPage extends PageBase {
    async render() {
        this.header = await this.renderDefinition(this.section(), 'page-header', {
            state: { title: '通知', description: '' },
        });
        if (!this.header) return;
        this.bodyHost = this.section();
        this.body = null;
        this.bodyMode = null;
        this.bodyToken = 0;
        await this.reload();
        if (this.dead) return;
        // 切換示範身分、他人審核或遞補產生新通知時重新載入。
        this.watch(() => this.reload().catch((error) => {
            if (!this.dead) notifyError(error);
        }));
    }

    /** 依目前身分決定內容：訪客顯示提示（不呼叫通知 API），其餘身分顯示通知列表。 */
    async reload() {
        if (this.dead || !this.service.isLoggedIn()) return;
        const identity = this.service.getIdentity();
        const mode = identity.role === 'guest' ? 'guest' : 'list';
        const rows = mode === 'list' ? this.loadRows() : [];
        const unread = rows.filter((row) => !row.read).length;
        this.header.getRenderer().setState('description', mode === 'guest'
            ? `目前示範身分：${identity.label}。`
            : `目前示範身分：${identity.label}。共 ${rows.length} 則通知，其中 ${unread} 則未讀。`);

        if (mode !== this.bodyMode) {
            await this.switchBody(mode);
            return;
        }
        if (mode === 'list' && this.body) this.body.getRenderer().setData(rows, rows.length);
    }

    loadRows() {
        return this.service.listNotifications().map((item) => ({
            ...item,
            readText: item.read ? '已讀' : '未讀',
            hideMarkRead: item.read === true,
        }));
    }

    /** 在訪客提示與通知列表之間切換：銷毀舊內容，掛上另一份定義。 */
    async switchBody(mode) {
        const token = ++this.bodyToken;
        this.bodyMode = mode;
        this.body?.destroy();
        this.body = null;
        const renderer = mode === 'guest'
            ? await this.renderDefinition(this.bodyHost, 'notifications-guest.tool')
            : await this.renderDefinition(this.bodyHost, 'notifications.list', {
                mode: 'list',
                pageSize: 20,
                onAction: (action, row) => this.run(() => this.handleAction(action, row)),
            });
        if (!renderer) return;
        if (token !== this.bodyToken) {
            // 等待定義載入期間身分又換了：這一份已經過時，交給較新的那次切換處理。
            renderer.destroy();
            return;
        }
        this.body = renderer;
        if (mode === 'list' && this.service.isLoggedIn() && this.service.getIdentity().role !== 'guest') {
            const rows = this.loadRows();
            renderer.getRenderer().setData(rows, rows.length);
        }
    }

    handleAction(action, row) {
        if (action === 'markRead') {
            if (!row) return;
            this.service.markNotificationRead(row.id);
            Notification.success(`已將「${row.title}」標為已讀。`);
        } else if (action === 'markAllRead') {
            const unread = this.service.listNotifications().filter((item) => !item.read).length;
            if (unread === 0) {
                Notification.info('目前沒有未讀通知。');
                return;
            }
            this.service.markAllNotificationsRead();
            Notification.success(`已將 ${unread} 則通知全部標為已讀。`);
        }
    }
}
