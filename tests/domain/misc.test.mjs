// E-ENR-14 確認選課、E-ENR-18 修課名單、E-ENR-20 選課統計、E-SYS-08 通知、狀態持久化、resetDemo
import test from 'node:test';
import assert from 'node:assert/strict';
import { createService, createMemoryStorage, DomainError } from '../../src/frontend/domain/service.js';

const FIXED_NOW = new Date(2026, 8, 16, 10, 30);

function setup({ storage = createMemoryStorage(), namespace, login = true } = {}) {
    let clock = FIXED_NOW;
    const service = createService({ storage, namespace, now: () => clock });
    if (login) service.login('admin', 'admin');
    return {
        service,
        storage,
        as(identityId) {
            service.setIdentity(identityId);
            return service;
        },
        advance(minutes) {
            clock = new Date(clock.getTime() + minutes * 60000);
        },
    };
}

function throwsCode(fn, code) {
    assert.throws(fn, (error) => {
        assert.ok(error instanceof DomainError, `應丟出 DomainError，實際為 ${error}`);
        assert.equal(error.code, code, error.message);
        return true;
    });
}

const myEnrollment = (service, offeringId) => service.getMyEnrollments().rows.find((row) => row.offeringId === offeringId);

test('確認選課清單：記錄時間與學分小計；之後選課有異動標示需重新確認', () => {
    const { service, as, advance } = setup();
    let mine = service.getMyEnrollments();
    assert.equal(mine.confirmed, false);
    assert.equal(mine.confirmedAtText, '尚未確認');
    assert.equal(mine.needsReconfirm, false);
    assert.equal(mine.confirmStatusText, '尚未確認');
    assert.equal(mine.creditMin, 12);
    assert.equal(mine.creditMax, 25);

    const result = service.confirmEnrollment();
    assert.equal(result.creditTotal, 16);
    assert.equal(result.confirmedAt, FIXED_NOW.toISOString());
    assert.equal(result.confirmedAtText, '2026/09/16 10:30');
    mine = service.getMyEnrollments();
    assert.equal(mine.confirmed, true);
    assert.equal(mine.confirmedAtText, '2026/09/16 10:30');
    assert.equal(mine.confirmedCreditTotal, 16);
    assert.equal(mine.needsReconfirm, false);
    assert.equal(mine.confirmStatusText, '已確認');

    // 登記候補不算選課異動
    service.enroll('O23');
    assert.equal(service.getMyEnrollments().needsReconfirm, false);

    // 加選 → 需重新確認
    advance(10);
    service.enroll('O05');
    mine = service.getMyEnrollments();
    assert.equal(mine.needsReconfirm, true);
    assert.equal(mine.confirmStatusText, '選課有異動，請重新確認');
    assert.equal(mine.confirmedAtText, '2026/09/16 10:30', '仍顯示上次確認時間');

    // 重新確認
    assert.equal(service.confirmEnrollment().creditTotal, 19);
    mine = service.getMyEnrollments();
    assert.equal(mine.needsReconfirm, false);
    assert.equal(mine.confirmedAtText, '2026/09/16 10:40');

    // 退選 → 需重新確認
    service.drop(myEnrollment(service, 'O05').id);
    assert.equal(service.getMyEnrollments().needsReconfirm, true);
});

test('確認選課後因遞補或加簽核准而選上，也標示需重新確認', () => {
    const { service, as } = setup();
    as('student-2').confirmEnrollment();
    as('student-3').confirmEnrollment();
    assert.equal(as('student-2').getMyEnrollments().needsReconfirm, false);

    as('instructor-2').review('R-0001', '核准', ''); // 蔡宗翰加簽核准
    assert.equal(as('student-3').getMyEnrollments().needsReconfirm, true);

    as('student-1').drop(myEnrollment(service, 'O04').id); // 5 → 4 仍額滿，不遞補
    assert.equal(as('student-2').getMyEnrollments().needsReconfirm, false);
    as('student-3').drop(myEnrollment(service, 'O04').id); // 4 → 3，李佳穎遞補
    assert.equal(as('student-2').getMyEnrollments().needsReconfirm, true);
});

test('選課統計：各開課的選課人數、候補人數、額滿、未達開課人數下限', () => {
    const { service, as } = setup();
    as('registrar');
    let stats = service.getStatistics();
    assert.deepEqual(stats.summary, {
        offeringCount: 24,
        enrollmentCount: 82,
        waitlistCount: 2,
        fullCount: 2,
        belowMinCount: 4,
        pendingRequestCount: 1,
    });
    assert.equal(stats.rows.length, 24);
    const by = Object.fromEntries(stats.rows.map((row) => [row.id, row]));
    assert.deepEqual(by.O04, {
        id: 'O04', code: '1104', courseName: '物件導向程式設計', deptName: '資訊工程學系', instructorName: '張文華',
        capacity: 4, minEnroll: 3, enrolled: 4, waitlisted: 2, pendingOverrides: 1,
        isFull: true, belowMin: false, fullText: '是', belowMinText: '否', statusText: '額滿',
    });
    assert.equal(by.O23.statusText, '額滿');
    assert.equal(by.O16.statusText, '未達開課人數');
    assert.equal(by.O16.belowMinText, '是');
    assert.equal(by.O16.fullText, '否');
    assert.equal(by.O16.enrolled, 2);
    assert.equal(by.O16.minEnroll, 5);
    assert.equal(by.O01.statusText, '正常');
    assert.deepEqual(stats.rows.filter((row) => row.belowMin).map((row) => row.id), ['O11', 'O16', 'O17', 'O19']);
    assert.equal(stats.summary.enrollmentCount, stats.rows.reduce((sum, row) => sum + row.enrolled, 0));

    // 異動後數字跟著變
    as('student-1');
    service.enroll('O16'); // 電子商務 2 → 3（仍未達 5）
    stats = as('registrar').getStatistics();
    assert.equal(stats.summary.enrollmentCount, 83);
    assert.equal(stats.summary.belowMinCount, 4);
    assert.equal(stats.rows.find((row) => row.id === 'O16').enrolled, 3);
    assert.equal(stats.rows.find((row) => row.id === 'O16').statusText, '未達開課人數');
});

test('選課統計：候補、加簽、停修都反映在統計上', () => {
    const { service, as } = setup();
    as('student-1');
    service.enroll('O23'); // 候補
    service.requestOverride('O07', '想提前修習演算法。'); // 加簽申請
    service.drop(myEnrollment(service, 'O22').id); // 環境與永續發展 4 → 3
    const stats = as('registrar').getStatistics();
    assert.equal(stats.summary.enrollmentCount, 81);
    assert.equal(stats.summary.waitlistCount, 3);
    assert.equal(stats.summary.pendingRequestCount, 2);
    assert.equal(stats.rows.find((row) => row.id === 'O23').waitlisted, 1);
    assert.equal(stats.rows.find((row) => row.id === 'O07').pendingOverrides, 1);
    assert.equal(stats.rows.find((row) => row.id === 'O22').enrolled, 3);
});

test('修課名單：授課教師本人或教務處可查；列出已選者，依學號排序', () => {
    const { service, as } = setup();
    const roster = as('instructor-2').getRoster('O01');
    assert.equal(roster.offering.courseName, '資料結構');
    assert.equal(roster.offering.quotaText, '4/45');
    assert.equal(roster.offering.myStatus, 'none');
    assert.deepEqual(roster.rows.map((row) => [row.seq, row.studentId, row.studentName, row.classText, row.methodText, row.statusText]), [
        [1, 'B11405001', '王小明', '資工二甲', '分發', '已選'],
        [2, 'B11405002', '李佳穎', '資工二甲', '分發', '已選'],
        [3, 'B11405003', '陳柏翰', '資工二甲', '分發', '已選'],
        [4, 'B11405004', '林雅婷', '資工二甲', '分發', '已選'],
    ]);
    assert.equal(roster.rows[0].changedAtText, '2026/09/09 10:00');
    assert.equal(roster.enrolledCount, 4);
    assert.equal(roster.withdrawnCount, 0);

    assert.deepEqual(service.listMyOfferings().map((row) => row.courseName), ['資料結構', '物件導向程式設計', '程式設計', '機器學習導論']);
    assert.equal(service.listMyOfferings().find((row) => row.id === 'O04').pendingOverrides, 1);
    throwsCode(() => service.getRoster('O02'), 'FORBIDDEN');
    throwsCode(() => service.getRoster('O99'), 'NOT_FOUND');

    // 退選者不列
    as('student-1').drop(myEnrollment(service, 'O01').id);
    assert.deepEqual(as('registrar').getRoster('O01').rows.map((row) => row.studentId), ['B11405002', 'B11405003', 'B11405004']);
});

test('通知：依目前身分列出（新到舊）、未讀數、標為已讀', () => {
    const { service, as } = setup();
    let list = service.listNotifications();
    assert.deepEqual(list.map((item) => [item.title, item.timeText, item.read]), [
        ['加退選已開放', '2026/09/14 08:00', false],
        ['初選分發結果已公布', '2026/09/09 10:00', true],
    ]);
    assert.deepEqual(Object.keys(list[0]).sort(), ['id', 'message', 'read', 'timeText', 'title']);
    assert.equal(service.unreadCount(), 1);

    assert.deepEqual(service.markNotificationRead(list[0].id), { unread: 0 });
    assert.equal(service.unreadCount(), 0);
    assert.ok(service.listNotifications().every((item) => item.read));

    // 不能把別人的通知標為已讀
    const teacherNotice = as('instructor-2').listNotifications()[0];
    assert.equal(teacherNotice.title, '加簽申請待審核');
    assert.equal(service.unreadCount(), 1);
    throwsCode(() => as('student-1').markNotificationRead(teacherNotice.id), 'NOT_FOUND');
    throwsCode(() => service.markNotificationRead('N-9999'), 'NOT_FOUND');
    assert.equal(as('instructor-2').unreadCount(), 1);

    // 全部已讀
    as('student-3').withdrawRequest('R-0001'); // 產生一則給張文華的通知
    as('instructor-2');
    assert.equal(service.unreadCount(), 2);
    assert.deepEqual(service.markAllNotificationsRead(), { unread: 0 });
    assert.equal(service.unreadCount(), 0);
    assert.equal(service.listNotifications().length, 3);

    // 訪客沒有通知
    as('guest');
    assert.deepEqual(service.listNotifications(), []);
    assert.equal(service.unreadCount(), 0);
    // 其他人的未讀數不受影響
    assert.equal(as('student-2').unreadCount(), 1);
});

test('狀態持久化：同一個 storage 重新 createService 後資料仍在；不同 namespace 互不影響', () => {
    const first = setup();
    first.as('student-1');
    first.service.enroll('O05');
    first.service.enroll('O23');
    first.as('registrar').setPhase('withdrawal');
    first.as('student-2');
    assert.ok(first.storage.getItem('courseaffairs:default'), '狀態存在鍵 courseaffairs:default');
    assert.equal(first.storage.length, 1);

    const second = setup({ storage: first.storage, login: false });
    assert.equal(second.service.isLoggedIn(), true, '登入狀態也保留');
    assert.equal(second.service.getIdentity().id, 'student-2');
    assert.equal(second.service.getPhase().code, 'withdrawal');
    second.as('student-1');
    const mine = second.service.getMyEnrollments();
    assert.equal(mine.creditTotal, 19);
    assert.ok(mine.rows.some((row) => row.offeringId === 'O05' && row.methodText === '加選'));
    assert.equal(second.service.getMyWaitlist()[0].offeringId, 'O23');

    // 另一個 namespace 是全新的 seed
    const other = setup({ storage: first.storage, namespace: 'demo2', login: false });
    assert.equal(other.service.isLoggedIn(), false);
    assert.equal(other.service.getPhase().code, 'addDrop');
    assert.ok(first.storage.getItem('courseaffairs:demo2'));
    other.service.login('admin', 'admin');
    assert.equal(other.service.getMyEnrollments().creditTotal, 16);
    // 不影響原本的 namespace
    assert.equal(second.service.getMyEnrollments().creditTotal, 19);
});

test('同一個 storage 上的多個服務實例看到同一份資料，訂閱者也都會被通知', () => {
    const storage = createMemoryStorage();
    const a = setup({ storage });
    const b = setup({ storage, login: false });
    let calls = 0;
    const unsubscribe = b.service.subscribe(() => {
        calls += 1;
    });
    a.service.enroll('O05');
    assert.equal(calls, 1);
    assert.equal(b.service.getMyEnrollments().creditTotal, 19);
    b.service.drop(b.service.getMyEnrollments().rows.find((row) => row.offeringId === 'O05').id);
    assert.equal(a.service.getMyEnrollments().creditTotal, 16);
    unsubscribe();
});

test('storage 內容毀損或版本不符時由 seed 重新初始化', () => {
    const storage = createMemoryStorage({ 'courseaffairs:default': '{不是 JSON' });
    const { service } = setup({ storage, login: false });
    assert.equal(service.isLoggedIn(), false);
    assert.equal(service.searchOfferings().length, 24);
    assert.equal(JSON.parse(storage.getItem('courseaffairs:default')).phase, 'addDrop');

    const outdated = createMemoryStorage({ 'courseaffairs:default': JSON.stringify({ version: 0, phase: 'ended' }) });
    assert.equal(setup({ storage: outdated, login: false }).service.getPhase().code, 'addDrop');
});

test('resetDemo：清掉狀態並由 seed 重新初始化，保留登入與目前身分', () => {
    const { service, as, storage } = setup();
    service.enroll('O05');
    service.enroll('O23');
    service.confirmEnrollment();
    service.markAllNotificationsRead();
    as('instructor-2').review('R-0001', '核准', '');
    as('registrar').setPhase('ended');
    as('student-2');

    service.resetDemo();
    assert.equal(service.isLoggedIn(), true);
    assert.equal(service.getIdentity().id, 'student-2');
    assert.equal(service.getPhase().code, 'addDrop');
    assert.equal(service.getMyWaitlist()[0].position, 1);
    as('student-1');
    const mine = service.getMyEnrollments();
    assert.equal(mine.creditTotal, 16);
    assert.equal(mine.confirmed, false);
    assert.deepEqual(service.getMyWaitlist(), []);
    assert.equal(service.unreadCount(), 1);
    assert.equal(as('student-3').getMyRequests()[0].status, '審核中');
    assert.deepEqual(as('registrar').getStatistics().summary, {
        offeringCount: 24, enrollmentCount: 82, waitlistCount: 2, fullCount: 2, belowMinCount: 4, pendingRequestCount: 1,
    });
    // 重置後新紀錄的編號重新起算
    assert.equal(as('student-1').requestOverride('O07', '想提前修習演算法。').id, 'R-0002');
    assert.equal(JSON.parse(storage.getItem('courseaffairs:default')).session.loggedIn, true);

    // 未登入時重置：維持未登入
    service.logout();
    service.resetDemo();
    assert.equal(service.isLoggedIn(), false);
    assert.equal(service.getPhase().code, 'addDrop');
});

test('預設的 now 為系統時間；時間顯示格式為 YYYY/MM/DD HH:mm', () => {
    const service = createService({ storage: createMemoryStorage() });
    service.login('admin', 'admin');
    service.enroll('O05');
    const row = service.getMyEnrollments().rows.find((item) => item.offeringId === 'O05');
    assert.match(row.changedAtText, /^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}$/);
    for (const item of service.getMyEnrollments().rows) assert.match(item.changedAtText, /^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}$/);
    for (const item of service.listNotifications()) assert.match(item.timeText, /^\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}$/);
});
