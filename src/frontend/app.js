/**
 * 課務系統｜選課 — 應用入口。
 *
 * 分工：路由（core/Router.js）→ 頁面定義（definitions/*.json）→ Bricks4Agent 生成器 → 元件。
 * 這個檔案只做：建立領域服務、載入外殼定義、註冊外殼的可信命令、路由表與守衛。
 * 畫面上的控制項全部由 JSON 定義經生成器產生。
 */
import { DynamicPageRenderer } from '../../lib/page-generator/index.js';
import { ModalPanel } from '../../lib/ui_components/index.js';
import { Router } from './core/Router.js';
import { context, loadDefinition, notifyError, confirmAction, Notification } from './core/kit.js';
import { createService } from './domain/service.js';

ModalPanel.defaults.manageFocus = true;

// 假資料存在瀏覽器 localStorage；網址加 ?ns=<名稱> 可使用另一份獨立資料（測試用）。
const namespace = new URLSearchParams(location.search).get('ns') || 'default';
const service = createService({ storage: window.localStorage, namespace });
context.service = service;

/** 路由表：meta.role 為該功能所屬角色；meta.menuId 對應外殼左側目錄的項目 id。 */
// 頁面一律以字面路徑延遲載入（發佈時的封閉性驗證需要可靜態解析的引用）。
const pageLoaders = {
    'login': () => import('./pages/login.js'),
    'offerings': () => import('./pages/offerings.js'),
    'student-enrollments': () => import('./pages/student-enrollments.js'),
    'student-requests': () => import('./pages/student-requests.js'),
    'timetable': () => import('./pages/timetable.js'),
    'transcript': () => import('./pages/transcript.js'),
    'instructor-reviews': () => import('./pages/instructor-reviews.js'),
    'instructor-rosters': () => import('./pages/instructor-rosters.js'),
    'rollsheet': () => import('./pages/rollsheet.js'),
    'gradesheet': () => import('./pages/gradesheet.js'),
    'registrar-phase': () => import('./pages/registrar-phase.js'),
    'registrar-statistics': () => import('./pages/registrar-statistics.js'),
    'notifications': () => import('./pages/notifications.js'),
};
const page = (name) => pageLoaders[name];
const routes = [
    { path: '/login', component: page('login'), meta: { title: '登入', public: true } },
    { path: '/student/offerings', component: page('offerings'), meta: { title: '開課查詢與加選', role: 'student', menuId: 'student-offerings' } },
    { path: '/student/enrollments', component: page('student-enrollments'), meta: { title: '我的選課', role: 'student', menuId: 'student-enrollments' } },
    { path: '/student/requests', component: page('student-requests'), meta: { title: '加簽與停修申請', role: 'student', menuId: 'student-requests' } },
    { path: '/student/timetable', component: page('timetable'), meta: { title: '我的課表', role: 'student', menuId: 'student-timetable' } },
    { path: '/student/transcript', component: page('transcript'), meta: { title: '我的成績單', role: 'student', menuId: 'student-transcript' } },
    { path: '/instructor/reviews', component: page('instructor-reviews'), meta: { title: '待審核申請', role: 'instructor', menuId: 'instructor-reviews' } },
    { path: '/instructor/rosters', component: page('instructor-rosters'), meta: { title: '修課名單', role: 'instructor', menuId: 'instructor-rosters' } },
    { path: '/instructor/timetable', component: page('timetable'), meta: { title: '授課課表', role: 'instructor', menuId: 'instructor-timetable' } },
    { path: '/instructor/rollsheet', component: page('rollsheet'), meta: { title: '點名單', role: 'instructor', menuId: 'instructor-rollsheet' } },
    { path: '/instructor/gradesheet', component: page('gradesheet'), meta: { title: '課程成績單', role: 'instructor', menuId: 'instructor-gradesheet' } },
    { path: '/registrar/phase', component: page('registrar-phase'), meta: { title: '選課階段', role: 'registrar', menuId: 'registrar-phase' } },
    { path: '/registrar/statistics', component: page('registrar-statistics'), meta: { title: '選課統計', role: 'registrar', menuId: 'registrar-statistics' } },
    { path: '/registrar/rollsheet', component: page('rollsheet'), meta: { title: '點名單', role: 'registrar', menuId: 'registrar-rollsheet' } },
    { path: '/registrar/transcript', component: page('transcript'), meta: { title: '學生成績單', role: 'registrar', menuId: 'registrar-transcript' } },
    { path: '/guest/offerings', component: page('offerings'), meta: { title: '開課查詢', role: 'guest', menuId: 'guest-offerings' } },
    { path: '/notifications', component: page('notifications'), meta: { title: '通知', menuId: '' } },
].map((route) => ({ ...route, exact: true, meta: { ...route.meta, title: `${route.meta.title}｜課務系統` } }));

const menuRoutes = new Map(routes.filter((route) => route.meta.menuId).map((route) => [route.meta.menuId, route.path]));
const homeOfRole = { student: '/student/offerings', instructor: '/instructor/reviews', registrar: '/registrar/phase', guest: '/guest/offerings' };
const phaseVariants = { closed: 'default', addDrop: 'success', withdrawal: 'warning', ended: 'default' };
/** 各角色上次使用的示範身分，從左側目錄切換角色時沿用。 */
const lastIdentityOfRole = new Map();

const root = document.getElementById('app');
let router = null;
let shell = null;

function shellState(menuActiveId = '') {
    const loggedIn = service.isLoggedIn();
    const identity = loggedIn ? service.getIdentity() : null;
    const phase = service.getPhase();
    const unread = identity && identity.role !== 'guest' ? service.unreadCount() : 0;
    return {
        termText: service.getTerm().label,
        phaseText: `選課階段：${phase.label}`,
        phaseVariant: phaseVariants[phase.code] || 'default',
        identityItems: loggedIn ? service.listIdentities().map((item) => ({ value: item.id, label: item.label })) : [],
        identityId: identity?.id ?? null,
        notificationLabel: unread > 0 ? `通知（${unread}）` : '通知',
        menuActiveId,
    };
}

function refreshShell() {
    if (!shell) return;
    root.classList.toggle('app--anonymous', !service.isLoggedIn());
    const renderer = shell.getRenderer();
    const menuActiveId = router?.getCurrentRoute().meta.menuId ?? '';
    for (const [path, value] of Object.entries(shellState(menuActiveId))) renderer.setState(path, value);
}
context.refreshShell = refreshShell;

/** 切換到指定角色（沿用該角色上次使用的身分），回傳是否有切換。 */
function ensureRole(role) {
    const current = service.getIdentity();
    if (current.role === role) return false;
    const identities = service.listIdentities().filter((item) => item.role === role);
    const target = identities.find((item) => item.id === lastIdentityOfRole.get(role)) || identities[0];
    if (!target) return false;
    service.setIdentity(target.id);
    return true;
}

const commands = {
    'shell.menu-select': (_ctx, item) => {
        const path = menuRoutes.get(item?.id);
        if (path) router.navigate(path);
    },
    'shell.identity-change': (_ctx, value) => {
        if (!value || value === service.getIdentity().id) {
            refreshShell();
            return;
        }
        try {
            service.setIdentity(value);
            const identity = service.getIdentity();
            lastIdentityOfRole.set(identity.role, identity.id);
            const currentRole = router.getCurrentRoute().meta.role;
            // 換成另一種角色時，帶到該角色的第一個功能；同角色換人則留在原頁（頁面自行重新載入）。
            if (currentRole && currentRole !== identity.role) router.navigate(homeOfRole[identity.role]);
        } catch (error) {
            notifyError(error);
        }
    },
    'shell.notifications': () => router.navigate('/notifications'),
    'shell.reset': async () => {
        const confirmed = await confirmAction({
            title: '重置示範資料',
            message: '所有選課、候補、申請與通知會回到初始的假資料，確定要重置嗎？',
            confirmText: '重置',
        });
        if (!confirmed) return;
        try {
            service.resetDemo();
            Notification.success('示範資料已重置。');
        } catch (error) {
            notifyError(error);
        }
    },
    'shell.logout': () => {
        service.logout();
        router.navigate('/login');
    },
};

shell = new DynamicPageRenderer({
    definition: await loadDefinition('shell'),
    commandRegistry: commands,
    state: shellState(),
});
await shell.init();
shell.mount(root);
root.classList.toggle('app--anonymous', !service.isLoggedIn());

router = new Router({
    mode: 'hash',
    routes,
    layout: { getContentArea: () => shell.getRenderer().getHost('content') },
});

router.beforeEach((to, _from, next) => {
    if (!service.isLoggedIn()) {
        if (to.meta.public) next();
        else next('/login');
        return;
    }
    if (to.meta.public) {
        next(homeOfRole[service.getIdentity().role]);
        return;
    }
    // 從左側目錄點了另一個角色的功能：自動切換成該角色的示範身分。
    if (to.meta.role) ensureRole(to.meta.role);
    next();
});
router.afterEach(() => refreshShell());

// 領域狀態異動（加退選、審核、切換身分或階段…）時同步外殼。
service.subscribe(() => {
    const identity = service.isLoggedIn() ? service.getIdentity() : null;
    if (identity) lastIdentityOfRole.set(identity.role, identity.id);
    refreshShell();
});

if (!location.hash || location.hash === '#/' || location.hash === '#') {
    location.replace('#' + (service.isLoggedIn() ? homeOfRole[service.getIdentity().role] : '/login'));
}
router.start();

// 冒煙測試用
window.__appReady = true;
