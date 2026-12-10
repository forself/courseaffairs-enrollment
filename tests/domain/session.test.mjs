// 登入登出、示範身分、選課階段、參考資料、身分權限
import test from 'node:test';
import assert from 'node:assert/strict';
import { createService, createMemoryStorage, DomainError } from '../../src/frontend/domain/service.js';

const FIXED_NOW = new Date(2026, 8, 16, 10, 30);

function setup({ login = true } = {}) {
    const storage = createMemoryStorage();
    const service = createService({ storage, now: () => FIXED_NOW });
    if (login) service.login('admin', 'admin');
    return { service, storage };
}

/** 斷言丟出指定錯誤碼的 DomainError，且訊息是非空的中文說明 */
function throwsCode(fn, code) {
    assert.throws(fn, (error) => {
        assert.ok(error instanceof DomainError, `應丟出 DomainError，實際為 ${error}`);
        assert.equal(error.code, code, error.message);
        assert.match(error.message, /[一-鿿]/);
        return true;
    });
}

test('createService：沒有 storage 時丟 TypeError', () => {
    assert.throws(() => createService({}), TypeError);
});

test('登入：帳號密碼錯誤丟 AUTH_FAILED，正確則登入並預設為第一位學生', () => {
    const { service } = setup({ login: false });
    assert.equal(service.isLoggedIn(), false);
    assert.equal(service.getIdentity().role, 'guest');
    throwsCode(() => service.login('admin', 'wrong'), 'AUTH_FAILED');
    throwsCode(() => service.login('someone', 'admin'), 'AUTH_FAILED');
    throwsCode(() => service.login('', ''), 'AUTH_FAILED');
    assert.equal(service.isLoggedIn(), false);

    service.login('admin', 'admin');
    assert.equal(service.isLoggedIn(), true);
    const identity = service.getIdentity();
    assert.equal(identity.id, 'student-1');
    assert.equal(identity.role, 'student');
    assert.equal(identity.label, '學生｜王小明（資工二甲）');
});

test('登出後回到訪客，需登入的操作丟 NOT_LOGGED_IN', () => {
    const { service } = setup();
    service.logout();
    assert.equal(service.isLoggedIn(), false);
    assert.equal(service.getIdentity().id, 'guest');
    throwsCode(() => service.getMyEnrollments(), 'NOT_LOGGED_IN');
    throwsCode(() => service.enroll('O05'), 'NOT_LOGGED_IN');
    throwsCode(() => service.setIdentity('student-2'), 'NOT_LOGGED_IN');
    throwsCode(() => service.setPhase('closed'), 'NOT_LOGGED_IN');
    throwsCode(() => service.getStatistics(), 'NOT_LOGGED_IN');
    // 通知對訪客不丟錯，回傳空的
    assert.deepEqual(service.listNotifications(), []);
    assert.equal(service.unreadCount(), 0);
});

test('示範身分：訪客、3 位學生、3 位教師、1 位教務處', () => {
    const { service } = setup();
    const identities = service.listIdentities();
    assert.deepEqual(identities.map((item) => item.role), ['guest', 'student', 'student', 'student', 'instructor', 'instructor', 'instructor', 'registrar']);
    assert.deepEqual(identities.map((item) => item.label), [
        '訪客',
        '學生｜王小明（資工二甲）',
        '學生｜李佳穎（資工二甲）',
        '學生｜蔡宗翰（資管二甲）',
        '教師｜陳怡君（資工二甲導師）',
        '教師｜張文華（資工三甲導師）',
        '教師｜林志明（資工系主任）',
        '教務處｜周淑惠（課務組）',
    ]);
    for (const item of identities) {
        assert.deepEqual(Object.keys(item).sort(), ['id', 'label', 'name', 'personId', 'role', 'roleText']);
    }
    assert.equal(service.setIdentity('instructor-2').personId, 'T003');
    assert.equal(service.getIdentity().id, 'instructor-2');
    throwsCode(() => service.setIdentity('nobody'), 'NOT_FOUND');
});

test('參考資料：學年期、規則、系所、節次', () => {
    const { service } = setup({ login: false });
    const term = service.getTerm();
    assert.equal(term.id, '115-1');
    assert.equal(term.label, '115 學年度第 1 學期');
    assert.equal(term.startDateText, '2026/09/14');
    assert.equal(term.endDateText, '2027/01/17');
    assert.equal(term.weeks, 18);

    assert.deepEqual(service.getRules(), { creditMin: 12, creditMax: 25, passScore: 60, reasonMaxLength: 200 });
    assert.deepEqual(service.listDepartments(), [
        { id: 'CSIE', name: '資訊工程學系' },
        { id: 'IM', name: '資訊管理學系' },
        { id: 'EE', name: '電機工程學系' },
        { id: 'GE', name: '通識教育中心' },
    ]);
    assert.deepEqual(service.listCourseTypes(), ['必修', '選修', '通識']);

    const periods = service.listPeriods();
    assert.ok(periods.length >= 10);
    assert.deepEqual(periods[0], { no: 1, start: '08:10', end: '09:00' });
    for (let i = 0; i < periods.length; i += 1) {
        assert.equal(periods[i].no, i + 1);
        assert.match(periods[i].start, /^\d{2}:\d{2}$/);
        assert.ok(periods[i].start < periods[i].end, '每節的開始早於結束');
        if (i > 0) assert.ok(periods[i - 1].end <= periods[i].start, '節次時間不可重疊');
    }
});

test('選課階段：初始為加退選，只有教務處可以切換', () => {
    const { service } = setup();
    assert.deepEqual(service.getPhase().code, 'addDrop');
    assert.equal(service.getPhase().label, '加退選');
    assert.deepEqual(service.listPhases().map((phase) => phase.code), ['closed', 'addDrop', 'withdrawal', 'ended']);
    assert.deepEqual(service.listPhases().filter((phase) => phase.current).map((phase) => phase.code), ['addDrop']);

    throwsCode(() => service.setPhase('withdrawal'), 'FORBIDDEN'); // 學生
    service.setIdentity('instructor-1');
    throwsCode(() => service.setPhase('withdrawal'), 'FORBIDDEN');
    service.setIdentity('guest');
    throwsCode(() => service.setPhase('withdrawal'), 'FORBIDDEN');

    service.setIdentity('registrar');
    throwsCode(() => service.setPhase('nope'), 'INVALID_INPUT');
    const result = service.setPhase('withdrawal');
    assert.equal(result.code, 'withdrawal');
    assert.equal(result.label, '停修期間');
    assert.equal(service.getPhase().code, 'withdrawal');
    assert.deepEqual(service.listPhases().filter((phase) => phase.current).map((phase) => phase.code), ['withdrawal']);
});

test('身分權限：角色不符一律 FORBIDDEN', () => {
    const { service } = setup();

    // 學生不能用教師與教務處的功能
    throwsCode(() => service.listPendingReviews(), 'FORBIDDEN');
    throwsCode(() => service.review('R-0001', '核准', ''), 'FORBIDDEN');
    throwsCode(() => service.listMyOfferings(), 'FORBIDDEN');
    throwsCode(() => service.getRoster('O01'), 'FORBIDDEN');
    throwsCode(() => service.getStatistics(), 'FORBIDDEN');
    throwsCode(() => service.listAllRequests(), 'FORBIDDEN');
    throwsCode(() => service.listStudents(), 'FORBIDDEN');
    throwsCode(() => service.getRollSheet('O01'), 'FORBIDDEN');
    throwsCode(() => service.getGradeSheet('O01'), 'FORBIDDEN');
    throwsCode(() => service.getTranscript('B11405001'), 'FORBIDDEN');

    // 教師、教務處、訪客不能用學生的功能
    for (const identityId of ['instructor-1', 'registrar', 'guest']) {
        service.setIdentity(identityId);
        throwsCode(() => service.enroll('O05'), 'FORBIDDEN');
        throwsCode(() => service.drop('E-0001'), 'FORBIDDEN');
        throwsCode(() => service.cancelWaitlist('W-0001'), 'FORBIDDEN');
        throwsCode(() => service.requestOverride('O23', '想修這門課'), 'FORBIDDEN');
        throwsCode(() => service.requestWithdrawal('E-0001', '課業負擔過重'), 'FORBIDDEN');
        throwsCode(() => service.withdrawRequest('R-0001'), 'FORBIDDEN');
        throwsCode(() => service.confirmEnrollment(), 'FORBIDDEN');
        throwsCode(() => service.getMyEnrollments(), 'FORBIDDEN');
        throwsCode(() => service.getMyWaitlist(), 'FORBIDDEN');
        throwsCode(() => service.getMyRequests(), 'FORBIDDEN');
        throwsCode(() => service.getMyTranscript(), 'FORBIDDEN');
    }

    // 教師只能看自己授課的修課名單；教務處都能看
    service.setIdentity('instructor-1'); // 陳怡君
    throwsCode(() => service.getRoster('O01'), 'FORBIDDEN'); // 張文華的課
    assert.equal(service.getRoster('O02').offering.courseName, '離散數學');
    throwsCode(() => service.getStatistics(), 'FORBIDDEN');
    service.setIdentity('registrar');
    assert.equal(service.getRoster('O01').offering.courseName, '資料結構');
    throwsCode(() => service.listPendingReviews(), 'FORBIDDEN');
    throwsCode(() => service.listMyOfferings(), 'FORBIDDEN');
    throwsCode(() => service.getMyTimetable(), 'FORBIDDEN');

    // 學生不能動別人的選課紀錄、候補與申請
    service.setIdentity('student-2');
    throwsCode(() => service.drop('E-0001'), 'FORBIDDEN'); // 王小明的
    throwsCode(() => service.withdrawRequest('R-0001'), 'FORBIDDEN'); // 蔡宗翰的
    throwsCode(() => service.getRequest('R-0001'), 'FORBIDDEN');
    service.setIdentity('student-1');
    throwsCode(() => service.cancelWaitlist('W-0001'), 'FORBIDDEN'); // 李佳穎的
});

test('subscribe：狀態異動（含切換身分、階段）後通知，取消後不再通知', () => {
    const { service } = setup({ login: false });
    let calls = 0;
    const unsubscribe = service.subscribe(() => {
        calls += 1;
    });
    service.login('admin', 'admin');
    assert.equal(calls, 1);
    service.setIdentity('registrar');
    assert.equal(calls, 2);
    service.setPhase('closed');
    assert.equal(calls, 3);
    service.getPhase(); // 查詢不通知
    service.searchOfferings();
    assert.equal(calls, 3);
    assert.throws(() => service.setPhase('nope')); // 失敗不通知
    assert.equal(calls, 3);
    service.resetDemo();
    assert.equal(calls, 4);
    unsubscribe();
    service.logout();
    assert.equal(calls, 4);
});
