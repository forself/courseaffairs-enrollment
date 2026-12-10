// E-ENR-06 加選、E-ENR-07 退選、E-ENR-08 遞補、E-ENR-09 取消候補、階段限制、個人課表
import test from 'node:test';
import assert from 'node:assert/strict';
import { createService, createMemoryStorage, DomainError } from '../../src/frontend/domain/service.js';
import { catalog, prerequisiteProblem } from '../../src/frontend/domain/catalog.js';

function setup() {
    let clock = new Date(2026, 8, 16, 10, 30);
    const service = createService({ storage: createMemoryStorage(), now: () => clock });
    service.login('admin', 'admin');
    return {
        service,
        as(identityId) {
            service.setIdentity(identityId);
            return service;
        },
        advance(minutes) {
            clock = new Date(clock.getTime() + minutes * 60000);
        },
        setPhase(code) {
            const before = service.getIdentity().id;
            service.setIdentity('registrar');
            service.setPhase(code);
            service.setIdentity(before);
        },
    };
}

function throwsCode(fn, code, messagePattern) {
    assert.throws(fn, (error) => {
        assert.ok(error instanceof DomainError, `應丟出 DomainError，實際為 ${error}`);
        assert.equal(error.code, code, error.message);
        if (messagePattern) assert.match(error.message, messagePattern);
        return true;
    });
}

const offeringRow = (service, id) => service.searchOfferings().find((row) => row.id === id);
const myEnrollment = (service, offeringId) => service.getMyEnrollments().rows.find((row) => row.offeringId === offeringId);
const rosterIds = (service, offeringId) => {
    const before = service.getIdentity().id;
    service.setIdentity('registrar');
    const ids = service.getRoster(offeringId).rows.filter((row) => row.statusText === '已選').map((row) => row.studentId);
    service.setIdentity(before);
    return ids;
};

test('加選成功：產生選課紀錄（方式＝加選），學分與名額同步更新', () => {
    const { service } = setup();
    const result = service.enroll('O05');
    assert.equal(result.result, 'enrolled');
    assert.equal(result.position, undefined);
    assert.match(result.message, /已加選〈計算機組織〉/);

    const mine = service.getMyEnrollments();
    assert.equal(mine.creditTotal, 19);
    assert.equal(mine.courseCount, 7);
    const row = mine.rows.find((item) => item.offeringId === 'O05');
    assert.equal(row.methodText, '加選');
    assert.equal(row.statusText, '已選');
    assert.equal(row.changedAtText, '2026/09/16 10:30');
    assert.equal(row.canDrop, true);
    assert.equal(row.hideDrop, false);
    assert.equal(row.canWithdraw, false);
    assert.equal(row.hideWithdraw, true);

    const offering = offeringRow(service, 'O05');
    assert.equal(offering.quotaText, '4/50');
    assert.equal(offering.myStatus, 'enrolled');
    assert.equal(offering.canEnroll, false);
    throwsCode(() => service.enroll('O99'), 'NOT_FOUND');
});

test('衝堂：訊息指出衝堂的已選課程與時段', () => {
    const { service } = setup();
    throwsCode(() => service.enroll('O09'), 'TIME_CONFLICT');
    assert.throws(() => service.enroll('O09'), { message: '與已選課程〈資料結構〉（星期二第3–4節）衝堂' });
    assert.throws(() => service.enroll('O15'), { code: 'TIME_CONFLICT', message: '與已選課程〈線性代數〉（星期三第2–4節）衝堂' });
    assert.throws(() => service.enroll('O17'), { code: 'TIME_CONFLICT', message: '與已選課程〈離散數學〉（星期一第2–4節）衝堂' });
    assert.throws(() => service.enroll('O10'), { code: 'TIME_CONFLICT', message: '與已選課程〈物件導向程式設計〉（星期四第6–8節）衝堂' });
    assert.equal(service.getMyEnrollments().creditTotal, 16);
});

test('擋修：先修課程未修過，或條件為及格但未及格', () => {
    const { service } = setup();
    throwsCode(() => service.enroll('O07'), 'PREREQUISITE', /須先修過〈資料結構〉且成績及格/); // 演算法
    throwsCode(() => service.enroll('O19'), 'PREREQUISITE', /電路學/); // 電子學

    // 張家豪修過〈程式設計〉但 52 分未及格：〈資料結構〉（及格）擋修，〈物件導向程式設計〉（修過）可修
    const failed = catalog.student('B11405005');
    assert.match(prerequisiteProblem(failed, catalog.course('CS2001')), /52 分（未及格）/);
    assert.equal(prerequisiteProblem(failed, catalog.course('CS2004')), null);
    // 王小明〈程式設計〉85 分及格
    assert.equal(prerequisiteProblem(catalog.student('B11405001'), catalog.course('CS2001')), null);
});

test('限修：限系所、限年級；限修先於擋修檢查', () => {
    const { service, as } = setup();
    throwsCode(() => service.enroll('O14'), 'RESTRICTED', /限資訊管理學系/);
    throwsCode(() => service.enroll('O20'), 'RESTRICTED', /限電機工程學系/);
    throwsCode(() => service.enroll('O08'), 'RESTRICTED', /限三年級以上/); // 同時也擋修，先回報限修
    throwsCode(() => service.enroll('O11'), 'RESTRICTED', /三年級/);
    // 資管系學生不能選限資工系的〈資料結構〉
    throwsCode(() => as('student-3').enroll('O01'), 'RESTRICTED', /限資訊工程學系/);
});

test('學分上限：超過 25 學分不可加選', () => {
    const { service } = setup();
    service.enroll('O13'); // 19
    service.enroll('O18'); // 22
    service.enroll('O16'); // 25
    assert.equal(service.getMyEnrollments().creditTotal, 25);
    throwsCode(() => service.enroll('O24'), 'CREDIT_MAX', /共 26 學分，超過學分上限 25 學分/);
    assert.equal(service.getMyEnrollments().creditTotal, 25);
});

test('重複選：已選丟 ALREADY_ENROLLED，已候補丟 ALREADY_WAITLISTED', () => {
    const { service, as } = setup();
    throwsCode(() => service.enroll('O01'), 'ALREADY_ENROLLED');
    throwsCode(() => service.enroll('O04'), 'ALREADY_ENROLLED');
    throwsCode(() => as('student-2').enroll('O04'), 'ALREADY_WAITLISTED', /候補第 1 位/);
});

test('額滿轉候補：回傳候補序，候補清單與開課的候補人數更新', () => {
    const { service, as } = setup();
    const first = service.enroll('O23');
    assert.equal(first.result, 'waitlisted');
    assert.equal(first.position, 1);
    assert.match(first.message, /候補第 1 位/);
    assert.equal(service.getMyEnrollments().creditTotal, 16, '候補不計學分');

    const waitlist = service.getMyWaitlist();
    assert.equal(waitlist.length, 1);
    assert.deepEqual(
        { ...waitlist[0], id: undefined },
        {
            id: undefined, offeringId: 'O23', code: '1903', courseName: '電影與文化', credits: 2, instructorName: '鄭美玲',
            timeText: '三 8–9', position: 1, quotaText: '3/3', createdAtText: '2026/09/16 10:30',
        },
    );
    assert.equal(waitlist[0].id, first.waitlistId);

    let row = offeringRow(service, 'O23');
    assert.equal(row.myStatus, 'waitlisted');
    assert.equal(row.waitlisted, 1);
    assert.equal(row.quotaText, '3/3');
    throwsCode(() => service.enroll('O23'), 'ALREADY_WAITLISTED');

    const second = as('student-3').enroll('O23');
    assert.equal(second.result, 'waitlisted');
    assert.equal(second.position, 2);
    row = offeringRow(service, 'O23');
    assert.equal(row.waitlisted, 2);
    assert.equal(row.myWaitlistPosition, 2);
});

test('退選：紀錄改為退選（不刪除）、不列在選課清單；退選後不得低於學分下限', () => {
    const { service, as, advance } = setup();
    const target = myEnrollment(service, 'O04');
    advance(5);
    const result = service.drop(target.id);
    assert.match(result.message, /已退選〈物件導向程式設計〉/);
    let mine = service.getMyEnrollments();
    assert.equal(mine.creditTotal, 13);
    assert.equal(mine.rows.length, 5);
    assert.ok(!mine.rows.some((row) => row.offeringId === 'O04'));
    assert.equal(offeringRow(service, 'O04').myStatus, 'none');

    // 紀錄還在：教務處的修課名單不列退選者，但再退一次會是 INVALID_STATE 而不是 NOT_FOUND
    throwsCode(() => service.drop(target.id), 'INVALID_STATE');
    throwsCode(() => service.drop('E-9999'), 'NOT_FOUND');

    // 13 學分再退 2 學分 → 11 < 12
    throwsCode(() => service.drop(myEnrollment(service, 'O21').id), 'CREDIT_MIN', /只剩 11 學分，低於學分下限 12 學分/);
    throwsCode(() => service.drop(myEnrollment(service, 'O01').id), 'CREDIT_MIN');
    mine = service.getMyEnrollments();
    assert.equal(mine.creditTotal, 13);

    // 退選後可以再加選同一門課（產生新的選課紀錄）
    as('student-3');
    const before = myEnrollment(service, 'O12');
    service.drop(before.id);
    assert.equal(service.getMyEnrollments().creditTotal, 14);
    assert.equal(service.enroll('O12').result, 'enrolled');
    const after = myEnrollment(service, 'O12');
    assert.notEqual(after.id, before.id);
    assert.equal(after.methodText, '加選');
});

test('退選後自動遞補：候補第 1 位選上（方式＝加選）、候補紀錄改為已遞補並通知該生', () => {
    const { service, as } = setup();
    as('student-2');
    const unreadBefore = service.unreadCount();
    assert.equal(service.getMyWaitlist()[0].position, 1);

    as('student-1').drop(myEnrollment(service, 'O04').id);

    as('student-2');
    assert.deepEqual(service.getMyWaitlist(), []);
    const row = myEnrollment(service, 'O04');
    assert.equal(row.methodText, '加選');
    assert.equal(row.statusText, '已選');
    assert.equal(service.getMyEnrollments().creditTotal, 21);
    assert.equal(service.unreadCount(), unreadBefore + 1);
    const notice = service.listNotifications()[0];
    assert.equal(notice.title, '候補遞補成功');
    assert.match(notice.message, /物件導向程式設計/);
    assert.equal(notice.read, false);

    const offering = offeringRow(service, 'O04');
    assert.equal(offering.quotaText, '4/4');
    assert.equal(offering.waitlisted, 1, '原候補第 2 位仍在候補');
    assert.deepEqual(rosterIds(service, 'O04'), ['B11405002', 'B11405003', 'B11405004', 'B11405005']);
});

test('遞補略過衝堂者：候補第 1 位已選了衝堂的課，改由第 2 位遞補，第 1 位保留候補', () => {
    const { service, as } = setup();
    assert.equal(as('student-2').enroll('O10').result, 'enrolled'); // 計算機網路 四 7–9，與 O04 四 6–8 衝堂

    as('student-1').drop(myEnrollment(service, 'O04').id);

    as('student-2');
    assert.equal(myEnrollment(service, 'O04'), undefined);
    const waitlist = service.getMyWaitlist();
    assert.equal(waitlist.length, 1);
    assert.equal(waitlist[0].position, 1, '仍是候補第 1 位');
    assert.ok(!service.listNotifications().some((item) => item.title === '候補遞補成功'));

    // 許雅筑（原候補第 2 位）遞補
    assert.deepEqual(rosterIds(service, 'O04'), ['B11405003', 'B11405004', 'B11405005', 'B11406002']);
    const offering = offeringRow(service, 'O04');
    assert.equal(offering.quotaText, '4/4');
    assert.equal(offering.waitlisted, 1);
});

test('遞補略過超過學分上限者；之後條件恢復且仍有名額時再遞補', () => {
    const { service, as } = setup();
    assert.equal(service.enroll('O23').position, 1); // 王小明候補〈電影與文化〉第 1 位
    assert.equal(as('student-3').enroll('O23').position, 2); // 蔡宗翰第 2 位
    as('student-1');
    service.enroll('O05');
    service.enroll('O13');
    service.enroll('O16'); // 25 學分，再加 2 學分會超過上限

    as('student-2').drop(myEnrollment(service, 'O23').id); // 李佳穎退選，釋出 1 個名額

    as('student-3');
    assert.equal(myEnrollment(service, 'O23').methodText, '加選', '第 2 位遞補');
    assert.deepEqual(service.getMyWaitlist(), []);
    as('student-1');
    assert.equal(myEnrollment(service, 'O23'), undefined);
    assert.equal(service.getMyWaitlist()[0].position, 1, '王小明被略過，保留候補');
    assert.equal(offeringRow(service, 'O23').quotaText, '3/3');

    // 蔡宗翰退選 → 有名額但王小明仍超過學分上限 → 名額空著
    as('student-3').drop(myEnrollment(service, 'O23').id);
    assert.equal(offeringRow(service, 'O23').quotaText, '2/3');
    as('student-1');
    assert.equal(service.getMyWaitlist().length, 1);
    // 王小明退掉 3 學分後符合條件，立即遞補
    service.drop(myEnrollment(service, 'O16').id);
    assert.equal(myEnrollment(service, 'O23').methodText, '加選');
    assert.deepEqual(service.getMyWaitlist(), []);
    assert.equal(service.getMyEnrollments().creditTotal, 24);
    assert.equal(service.listNotifications()[0].title, '候補遞補成功');
});

test('取消候補：紀錄改為已取消，後面的候補序往前', () => {
    const { service, as } = setup();
    as('student-2');
    const entry = service.getMyWaitlist()[0];
    assert.equal(entry.id, 'W-0001');
    const result = service.cancelWaitlist(entry.id);
    assert.match(result.message, /已取消〈物件導向程式設計〉的候補/);
    assert.deepEqual(service.getMyWaitlist(), []);
    const row = offeringRow(service, 'O04');
    assert.equal(row.myStatus, 'none');
    assert.equal(row.waitlisted, 1);
    throwsCode(() => service.cancelWaitlist(entry.id), 'INVALID_STATE');
    throwsCode(() => service.cancelWaitlist('W-9999'), 'NOT_FOUND');

    // 取消後不會被遞補：王小明退選後由原第 2 位遞補
    as('student-1').drop(myEnrollment(service, 'O04').id);
    assert.deepEqual(rosterIds(service, 'O04'), ['B11405003', 'B11405004', 'B11405005', 'B11406002']);
    // 取消後可重新登記候補，排在最後
    assert.equal(as('student-2').enroll('O04').result, 'waitlisted');
    assert.equal(service.getMyWaitlist()[0].position, 1);
});

test('階段關閉：非加退選階段不可加選、退選、申請加簽；非停修期間不可申請停修', () => {
    const { service, setPhase } = setup();
    const enrollmentId = myEnrollment(service, 'O04').id;
    throwsCode(() => service.requestWithdrawal(enrollmentId, '課業負擔過重'), 'PHASE_CLOSED', /停修期間/);

    for (const phase of ['closed', 'withdrawal', 'ended']) {
        setPhase(phase);
        throwsCode(() => service.enroll('O05'), 'PHASE_CLOSED', /加退選/);
        throwsCode(() => service.drop(enrollmentId), 'PHASE_CLOSED');
        throwsCode(() => service.requestOverride('O23', '想修這門課'), 'PHASE_CLOSED');
        const mine = service.getMyEnrollments();
        assert.equal(mine.creditTotal, 16);
        assert.ok(mine.rows.every((row) => row.canDrop === false && row.hideDrop === true));
        if (phase !== 'withdrawal') {
            throwsCode(() => service.requestWithdrawal(enrollmentId, '課業負擔過重'), 'PHASE_CLOSED');
            assert.ok(mine.rows.every((row) => row.canWithdraw === false));
        }
    }
    setPhase('addDrop');
    assert.equal(service.enroll('O05').result, 'enrolled');
});

test('個人課表：只含已選的課，一門課每個連續時段一筆', () => {
    const { service } = setup();
    const items = service.getMyTimetable();
    assert.deepEqual(
        items.map((item) => [item.day, item.periodStart, item.periodEnd, item.courseName]),
        [
            [1, 2, 4, '離散數學'],
            [2, 3, 4, '資料結構'],
            [3, 2, 4, '線性代數'],
            [4, 1, 2, '環境與永續發展'],
            [4, 3, 3, '資料結構'],
            [4, 6, 8, '物件導向程式設計'],
            [5, 3, 4, '文學與人生'],
        ],
    );
    assert.deepEqual(
        { ...items[0] },
        { offeringId: 'O02', code: '1102', courseName: '離散數學', roomName: '工程一館 305', instructorName: '陳怡君', day: 1, dayText: '一', periodStart: 2, periodEnd: 4 },
    );
    service.enroll('O23'); // 候補不進課表
    service.drop(myEnrollment(service, 'O04').id); // 退選後移出課表
    assert.equal(service.getMyTimetable().length, 6);
    assert.ok(!service.getMyTimetable().some((item) => item.offeringId === 'O04' || item.offeringId === 'O23'));
});
