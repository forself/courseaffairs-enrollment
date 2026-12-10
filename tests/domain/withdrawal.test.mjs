// E-ENR-15 申請停修、E-ENR-16 審核停修（三關：導師 → 授課教師 → 系所主管）、撤回
import test from 'node:test';
import assert from 'node:assert/strict';
import { createService, createMemoryStorage, DomainError } from '../../src/frontend/domain/service.js';

/** 預設已切到停修期間 */
function setup({ phase = 'withdrawal' } = {}) {
    let clock = new Date(2026, 10, 2, 9, 0);
    const service = createService({ storage: createMemoryStorage(), now: () => clock });
    service.login('admin', 'admin');
    const setPhase = (code) => {
        const before = service.getIdentity().id;
        service.setIdentity('registrar');
        service.setPhase(code);
        service.setIdentity(before);
    };
    if (phase !== 'addDrop') setPhase(phase);
    return {
        service,
        setPhase,
        as(identityId) {
            service.setIdentity(identityId);
            return service;
        },
        advance(minutes) {
            clock = new Date(clock.getTime() + minutes * 60000);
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

const REASON = '本學期修課負擔過重，與導師討論後決定停修。';
const ADVISOR = 'instructor-1'; // 陳怡君：資工二甲導師
const TEACHER = 'instructor-2'; // 張文華：〈資料結構〉〈物件導向程式設計〉授課教師
const CHAIR = 'instructor-3'; // 林志明：資工系主任
const myEnrollment = (service, offeringId) => service.getMyEnrollments().rows.find((row) => row.offeringId === offeringId);
const stepStates = (detail) => detail.steps.map((step) => step.state);

test('申請停修：產生三關（導師 → 授課教師 → 系所主管）並通知第一關', () => {
    const { service, as } = setup();
    as(ADVISOR);
    const unreadBefore = service.unreadCount();

    as('student-1');
    const enrollment = myEnrollment(service, 'O01');
    assert.equal(enrollment.canWithdraw, true);
    assert.equal(enrollment.hideWithdraw, false);
    assert.equal(enrollment.canDrop, false);

    const row = service.requestWithdrawal(enrollment.id, REASON);
    assert.equal(row.id, 'R-0002');
    assert.equal(row.type, 'withdrawal');
    assert.equal(row.typeText, '停修');
    assert.equal(row.status, '審核中');
    assert.equal(row.courseName, '資料結構');
    assert.equal(row.currentStepText, '導師審核中');
    assert.equal(row.enrollmentId, enrollment.id);
    assert.equal(row.canWithdrawRequest, true);

    const detail = service.getRequest(row.id);
    assert.deepEqual(
        detail.steps.map((step) => [step.seq, step.role, step.assigneeName, step.result, step.state]),
        [[1, '導師', '陳怡君', null, 'current'], [2, '授課教師', '張文華', null, 'pending'], [3, '系所主管', '林志明', null, 'pending']],
    );
    assert.equal(detail.studentCreditTotal, 16);
    assert.equal(detail.creditAfterWithdrawal, 13);

    // 申請中：選課紀錄仍是已選，但不能重複申請
    const after = myEnrollment(service, 'O01');
    assert.equal(after.statusText, '已選');
    assert.equal(after.noteText, '停修審核中');
    assert.equal(after.canWithdraw, false);
    assert.equal(after.hideWithdraw, true);
    assert.equal(service.getMyEnrollments().creditTotal, 16);

    as(ADVISOR);
    assert.equal(service.unreadCount(), unreadBefore + 1);
    assert.equal(service.listNotifications()[0].title, '停修申請待審核');
    assert.deepEqual(service.listPendingReviews().map((item) => [item.id, item.myStepRole]), [['R-0002', '導師']]);
    // 還沒輪到的關卡看不到待審、也不能審
    assert.ok(!as(TEACHER).listPendingReviews().some((item) => item.id === 'R-0002'));
    throwsCode(() => service.review('R-0002', '核准', ''), 'FORBIDDEN', /導師陳怡君/);
    assert.deepEqual(as(CHAIR).listPendingReviews(), []);
    throwsCode(() => service.review('R-0002', '核准', ''), 'FORBIDDEN');
});

test('停修三關全過：選課紀錄改為停修，通知學生與授課教師', () => {
    const { service, as, advance } = setup();
    as('student-1');
    const enrollment = myEnrollment(service, 'O01');
    const request = service.requestWithdrawal(enrollment.id, REASON);
    const studentUnread = service.unreadCount();

    // 第一關：導師
    advance(60);
    let result = as(ADVISOR).review(request.id, '核准', '已與學生晤談，同意停修。');
    assert.equal(result.status, '審核中');
    assert.equal(result.currentStepText, '授課教師審核中');
    assert.deepEqual(stepStates(result), ['approved', 'current', 'pending']);
    assert.match(result.message, /送交授課教師張文華審核/);
    assert.deepEqual(service.listPendingReviews(), []);
    assert.equal(as('student-1').unreadCount(), studentUnread, '中間關卡核准不通知學生');
    assert.equal(myEnrollment(service, 'O01').statusText, '已選');

    // 第二關：授課教師
    advance(60);
    as(TEACHER);
    assert.equal(service.listNotifications()[0].title, '停修申請待審核');
    assert.match(service.listNotifications()[0].message, /已通過導師審核，請以授課教師身分審核/);
    assert.deepEqual(
        service.listPendingReviews().filter((item) => item.type === 'withdrawal').map((item) => [item.id, item.myStepRole]),
        [[request.id, '授課教師']],
    );
    const teacherUnread = service.unreadCount();
    result = service.review(request.id, '核准', '');
    assert.equal(result.currentStepText, '系所主管審核中');
    assert.deepEqual(stepStates(result), ['approved', 'approved', 'current']);

    // 第三關：系所主管
    advance(60);
    as(CHAIR);
    assert.deepEqual(service.listPendingReviews().map((item) => [item.id, item.myStepRole]), [[request.id, '系所主管']]);
    result = service.review(request.id, '核准', '同意。');
    assert.equal(result.status, '核准');
    assert.equal(result.currentStepText, '—');
    assert.deepEqual(stepStates(result), ['approved', 'approved', 'approved']);
    assert.deepEqual(result.steps.map((step) => step.atText), ['2026/11/02 10:00', '2026/11/02 11:00', '2026/11/02 12:00']);
    assert.equal(result.studentCreditTotal, 13);
    assert.equal(result.creditAfterWithdrawal, 13);
    throwsCode(() => service.review(request.id, '核准', ''), 'INVALID_STATE');

    // 學生：紀錄改為停修（仍列在清單，不計學分、不在課表）
    as('student-1');
    const mine = service.getMyEnrollments();
    const row = mine.rows.find((item) => item.offeringId === 'O01');
    assert.equal(row.statusText, '停修');
    assert.equal(row.changedAtText, '2026/11/02 12:00');
    assert.equal(row.canWithdraw, false);
    assert.equal(row.canDrop, false);
    assert.equal(mine.creditTotal, 13);
    assert.equal(mine.courseCount, 5);
    assert.equal(mine.rows.length, 6);
    assert.ok(!service.getMyTimetable().some((item) => item.offeringId === 'O01'));
    assert.equal(service.unreadCount(), studentUnread + 1);
    assert.equal(service.listNotifications()[0].title, '停修申請已核准');
    const offering = service.searchOfferings().find((item) => item.id === 'O01');
    assert.equal(offering.myStatus, 'withdrawn');
    assert.equal(offering.myStatusText, '已停修');
    assert.equal(offering.quotaText, '3/45');
    throwsCode(() => service.requestWithdrawal(enrollment.id, REASON), 'INVALID_STATE');

    // 授課教師：收到通知，修課名單另標示停修
    as(TEACHER);
    assert.equal(service.unreadCount(), teacherUnread + 1);
    assert.equal(service.listNotifications()[0].title, '學生停修通知');
    const roster = service.getRoster('O01');
    assert.equal(roster.enrolledCount, 3);
    assert.equal(roster.withdrawnCount, 1);
    const rosterRow = roster.rows.find((item) => item.studentId === 'B11405001');
    assert.equal(rosterRow.statusText, '停修');
    assert.equal(rosterRow.withdrawn, true);
    assert.equal(service.listMyOfferings().find((item) => item.id === 'O01').withdrawnCount, 1);
});

test('第二關退回：申請退回、意見通知學生，選課紀錄維持已選，之後可重新申請', () => {
    const { service, as } = setup();
    as('student-1');
    const enrollment = myEnrollment(service, 'O01');
    const request = service.requestWithdrawal(enrollment.id, REASON);
    as(ADVISOR).review(request.id, '核准', '');

    as(TEACHER);
    throwsCode(() => service.review(request.id, '退回', ''), 'INVALID_INPUT');
    const result = service.review(request.id, '退回', '期中成績尚可，建議再努力看看。');
    assert.equal(result.status, '退回');
    assert.equal(result.currentStepText, '—');
    assert.deepEqual(stepStates(result), ['approved', 'returned', 'cancelled']);
    assert.equal(result.steps[2].result, null);

    // 第三關不會收到，也不能審
    as(CHAIR);
    assert.deepEqual(service.listPendingReviews(), []);
    throwsCode(() => service.review(request.id, '核准', ''), 'INVALID_STATE');

    as('student-1');
    const notice = service.listNotifications()[0];
    assert.equal(notice.title, '停修申請遭退回');
    assert.match(notice.message, /授課教師張文華退回。審核意見：期中成績尚可，建議再努力看看。/);
    const row = myEnrollment(service, 'O01');
    assert.equal(row.statusText, '已選');
    assert.equal(row.noteText, '');
    assert.equal(row.canWithdraw, true);
    assert.equal(service.getMyEnrollments().creditTotal, 16);
    assert.equal(service.getMyRequests()[0].lastCommentText, '期中成績尚可，建議再努力看看。');
    assert.equal(service.requestWithdrawal(enrollment.id, REASON).id, 'R-0003');
});

test('第一關退回：後面兩關都是 cancelled', () => {
    const { service, as } = setup();
    const request = as('student-1').requestWithdrawal(myEnrollment(service, 'O01').id, REASON);
    const result = as(ADVISOR).review(request.id, '退回', '請先與授課教師討論。');
    assert.equal(result.status, '退回');
    assert.deepEqual(stepStates(result), ['returned', 'cancelled', 'cancelled']);
});

test('撤回審核中的停修申請：已審的關卡保留、未審的關卡為 cancelled', () => {
    const { service, as } = setup();
    as('student-1');
    const enrollment = myEnrollment(service, 'O01');
    const request = service.requestWithdrawal(enrollment.id, REASON);
    as(ADVISOR).review(request.id, '核准', '');

    const result = as('student-1').withdrawRequest(request.id);
    assert.equal(result.status, '已撤回');
    assert.deepEqual(stepStates(service.getRequest(request.id)), ['approved', 'cancelled', 'cancelled']);
    assert.equal(myEnrollment(service, 'O01').statusText, '已選');
    assert.equal(myEnrollment(service, 'O01').canWithdraw, true);
    throwsCode(() => service.withdrawRequest(request.id), 'INVALID_STATE');

    as(TEACHER);
    assert.ok(!service.listPendingReviews().some((item) => item.id === request.id));
    assert.equal(service.listNotifications()[0].title, '停修申請已撤回');
    throwsCode(() => service.review(request.id, '核准', ''), 'INVALID_STATE');
});

test('同一人身兼兩關仍須分別審核：導師也是授課教師', () => {
    const { service, as } = setup();
    // 〈離散數學〉授課教師陳怡君同時是資工二甲導師：第一、二關都由她審
    const request = as('student-1').requestWithdrawal(myEnrollment(service, 'O02').id, REASON);
    assert.deepEqual(service.getRequest(request.id).steps.map((step) => step.assigneeName), ['陳怡君', '陳怡君', '林志明']);

    as(ADVISOR);
    assert.deepEqual(service.listPendingReviews().map((item) => item.myStepRole), ['導師']);
    let result = service.review(request.id, '核准', '');
    assert.equal(result.status, '審核中', '核准一關後仍在審核中');
    assert.deepEqual(stepStates(result), ['approved', 'current', 'pending']);
    assert.deepEqual(service.listPendingReviews().map((item) => item.myStepRole), ['授課教師'], '同一人要以另一個身分再審一次');
    assert.equal(service.listNotifications()[0].title, '停修申請待審核');
    assert.match(service.listNotifications()[0].message, /請以授課教師身分審核/);

    result = service.review(request.id, '核准', '');
    assert.equal(result.status, '審核中');
    assert.deepEqual(stepStates(result), ['approved', 'approved', 'current']);
    assert.deepEqual(service.listPendingReviews(), []);

    result = as(CHAIR).review(request.id, '核准', '');
    assert.equal(result.status, '核准');
    assert.equal(as('student-1').getMyEnrollments().creditTotal, 13);
});

test('同一人身兼兩關仍須分別審核：授課教師也是系所主管', () => {
    const { service, as } = setup();
    // 〈線性代數〉授課教師林志明同時是資工系主任：第二、三關都由他審
    const request = as('student-1').requestWithdrawal(myEnrollment(service, 'O03').id, REASON);
    assert.deepEqual(service.getRequest(request.id).steps.map((step) => step.assigneeName), ['陳怡君', '林志明', '林志明']);
    as(ADVISOR).review(request.id, '核准', '');

    as(CHAIR);
    assert.deepEqual(service.listPendingReviews().map((item) => item.myStepRole), ['授課教師']);
    let result = service.review(request.id, '核准', '');
    assert.equal(result.status, '審核中');
    assert.deepEqual(stepStates(result), ['approved', 'approved', 'current']);
    assert.equal(as('student-1').getMyEnrollments().rows.find((row) => row.offeringId === 'O03').statusText, '已選');

    as(CHAIR);
    assert.deepEqual(service.listPendingReviews().map((item) => item.myStepRole), ['系所主管']);
    result = service.review(request.id, '核准', '');
    assert.equal(result.status, '核准');
    assert.deepEqual(service.listReviewedRequests().map((item) => [item.id, item.myStepRole, item.myResult]), [[request.id, '系所主管', '核准']]);
    assert.equal(as('student-1').getMyEnrollments().rows.find((row) => row.offeringId === 'O03').statusText, '停修');
});

test('申請停修的拒絕條件：階段、學分下限（含其他審核中的停修）、重複申請、事由', () => {
    const { service, as, setPhase } = setup();
    as('student-1');
    const ds = myEnrollment(service, 'O01');
    const literature = myEnrollment(service, 'O21');

    throwsCode(() => service.requestWithdrawal('E-9999', REASON), 'NOT_FOUND');
    throwsCode(() => service.requestWithdrawal(ds.id, ''), 'INVALID_INPUT');
    throwsCode(() => service.requestWithdrawal(ds.id, '字'.repeat(201)), 'INVALID_INPUT');
    throwsCode(() => as('student-2').requestWithdrawal(ds.id, REASON), 'FORBIDDEN');

    as('student-1');
    const request = service.requestWithdrawal(ds.id, REASON); // 16 → 13
    throwsCode(() => service.requestWithdrawal(ds.id, REASON), 'DUPLICATE_REQUEST', new RegExp(request.id));
    // 另一門 2 學分：16 − 3（審核中）− 2 = 11 < 12
    throwsCode(() => service.requestWithdrawal(literature.id, REASON), 'CREDIT_MIN', /只剩 11 學分/);
    // 撤回後就可以申請 2 學分那門（16 − 2 = 14）
    service.withdrawRequest(request.id);
    assert.equal(service.requestWithdrawal(literature.id, REASON).status, '審核中');

    // 不在停修期間
    for (const phase of ['addDrop', 'closed', 'ended']) {
        setPhase(phase);
        throwsCode(() => service.requestWithdrawal(ds.id, REASON), 'PHASE_CLOSED', /停修期間/);
    }
});

test('學分下限：停修後低於 12 學分不可申請', () => {
    const { service, as, setPhase } = setup({ phase: 'addDrop' });
    as('student-1');
    service.drop(myEnrollment(service, 'O04').id); // 13 學分
    setPhase('withdrawal');
    throwsCode(() => service.requestWithdrawal(myEnrollment(service, 'O01').id, REASON), 'CREDIT_MIN', /只剩 10 學分，低於學分下限 12 學分/);
    throwsCode(() => service.requestWithdrawal(myEnrollment(service, 'O21').id, REASON), 'CREDIT_MIN', /只剩 11 學分/);
    assert.deepEqual(service.getMyRequests(), []);
});

test('停修核准後釋出名額並觸發遞補', () => {
    const { service, as } = setup();
    // 〈物件導向程式設計〉額滿（4/4），李佳穎候補第 1 位
    const request = as('student-1').requestWithdrawal(myEnrollment(service, 'O04').id, REASON);
    as(ADVISOR).review(request.id, '核准', '');
    as(TEACHER).review(request.id, '核准', '');
    assert.equal(as('student-2').getMyWaitlist().length, 1, '最後一關核准前不會遞補');
    as(CHAIR).review(request.id, '核准', '');

    as('student-2');
    assert.deepEqual(service.getMyWaitlist(), []);
    assert.equal(myEnrollment(service, 'O04').methodText, '加選');
    assert.equal(service.listNotifications()[0].title, '候補遞補成功');

    const roster = as(TEACHER).getRoster('O04');
    assert.equal(roster.offering.quotaText, '4/4');
    assert.equal(roster.offering.waitlisted, 1);
    assert.equal(roster.enrolledCount, 4);
    assert.equal(roster.withdrawnCount, 1);
    assert.deepEqual(roster.rows.map((row) => [row.studentId, row.statusText]), [
        ['B11405001', '停修'],
        ['B11405002', '已選'],
        ['B11405003', '已選'],
        ['B11405004', '已選'],
        ['B11405005', '已選'],
    ]);
});

test('停修期間不可退選；有審核中停修申請的課回到加退選也不能直接退選', () => {
    const { service, as, setPhase } = setup();
    as('student-1');
    const enrollment = myEnrollment(service, 'O01');
    throwsCode(() => service.drop(enrollment.id), 'PHASE_CLOSED');
    service.requestWithdrawal(enrollment.id, REASON);
    setPhase('addDrop');
    throwsCode(() => service.drop(enrollment.id), 'INVALID_STATE', /請先撤回申請/);
    assert.equal(myEnrollment(service, 'O01').canDrop, false);
    // 其他課的退選要把審核中的停修學分先扣掉：16 − 3（審核中）− 2 = 11
    throwsCode(() => service.drop(myEnrollment(service, 'O21').id), 'CREDIT_MIN');
});
