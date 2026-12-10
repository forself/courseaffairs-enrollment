// E-ENR-10 申請加簽、E-ENR-11 教師審核加簽、E-SYS-09 撤回申請
import test from 'node:test';
import assert from 'node:assert/strict';
import { createService, createMemoryStorage, DomainError } from '../../src/frontend/domain/service.js';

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

const REASON = '這門課與我的專題方向相關，懇請老師同意加簽。';
const offeringRow = (service, id) => service.searchOfferings().find((row) => row.id === id);
const myEnrollment = (service, offeringId) => service.getMyEnrollments().rows.find((row) => row.offeringId === offeringId);

const REQUEST_ROW_KEYS = [
    'id', 'type', 'typeText', 'studentId', 'studentName', 'studentClassText', 'offeringId', 'code', 'courseName', 'instructorName', 'reason',
    'status', 'createdAtText', 'currentStepText', 'quotaText', 'approvedOverrides', 'canWithdrawRequest', 'hideWithdrawRequest',
];

test('預先存在的加簽申請：學生、授課教師與教務處看得到，欄位齊全', () => {
    const { service, as } = setup();
    const mine = as('student-3').getMyRequests();
    assert.equal(mine.length, 1);
    const row = mine[0];
    for (const key of REQUEST_ROW_KEYS) assert.ok(key in row, `缺少欄位 ${key}`);
    assert.equal(row.id, 'R-0001');
    assert.equal(row.type, 'override');
    assert.equal(row.typeText, '加簽');
    assert.equal(row.studentId, 'B11406001');
    assert.equal(row.studentName, '蔡宗翰');
    assert.equal(row.studentClassText, '資管二甲');
    assert.equal(row.courseName, '物件導向程式設計');
    assert.equal(row.instructorName, '張文華');
    assert.equal(row.status, '審核中');
    assert.equal(row.statusCode, 'pending');
    assert.equal(row.createdAtText, '2026/09/15 14:20');
    assert.equal(row.currentStepText, '授課教師審核中');
    assert.equal(row.quotaText, '4/4');
    assert.equal(row.approvedOverrides, 0);
    assert.equal(row.canWithdrawRequest, true);
    assert.equal(row.hideWithdrawRequest, false);

    const detail = service.getRequest('R-0001');
    assert.equal(detail.steps.length, 1);
    assert.deepEqual(
        detail.steps[0],
        { seq: 1, role: '授課教師', title: '授課教師審核', assigneeId: 'T003', assigneeName: '張文華', result: null, comment: '', at: null, atText: '', state: 'current', stateText: '審核中' },
    );
    assert.equal(detail.studentCreditTotal, 16);
    assert.equal(detail.creditAfterApproval, 19);

    as('instructor-2'); // 張文華
    const pending = service.listPendingReviews();
    assert.equal(pending.length, 1);
    assert.equal(pending[0].id, 'R-0001');
    assert.equal(pending[0].myStepRole, '授課教師');
    assert.equal(pending[0].canWithdrawRequest, false);
    assert.equal(pending[0].hideWithdrawRequest, true);
    assert.equal(service.getRequest('R-0001').id, 'R-0001');

    assert.deepEqual(as('instructor-1').listPendingReviews(), []);
    throwsCode(() => service.getRequest('R-0001'), 'FORBIDDEN'); // 陳怡君與此申請無關
    assert.equal(as('registrar').getRequest('R-0001').id, 'R-0001');
    assert.deepEqual(service.listAllRequests().map((item) => item.id), ['R-0001']);
    throwsCode(() => service.getRequest('R-9999'), 'NOT_FOUND');
});

test('申請加簽的拒絕條件', () => {
    const { service, as, setPhase } = setup();

    // 有名額且符合條件：不需加簽
    throwsCode(() => service.requestOverride('O05', REASON), 'OVERRIDE_NOT_NEEDED', /請直接加選/);
    // 已選
    throwsCode(() => service.requestOverride('O01', REASON), 'ALREADY_ENROLLED');
    throwsCode(() => service.requestOverride('O04', REASON), 'ALREADY_ENROLLED');
    // 找不到
    throwsCode(() => service.requestOverride('O99', REASON), 'NOT_FOUND');
    // 事由空白或超過 200 字
    throwsCode(() => service.requestOverride('O23', ''), 'INVALID_INPUT', /請填寫申請事由/);
    throwsCode(() => service.requestOverride('O23', '   \n '), 'INVALID_INPUT');
    throwsCode(() => service.requestOverride('O23', undefined), 'INVALID_INPUT');
    throwsCode(() => service.requestOverride('O23', '字'.repeat(201)), 'INVALID_INPUT', /不可超過 200 個字/);
    // 衝堂無法以加簽放寬（系統分析與設計 四 2–4 與 環境與永續發展 四 1–2 衝堂）
    throwsCode(() => service.requestOverride('O14', REASON), 'TIME_CONFLICT', /衝堂/);
    // 同一開課已有審核中的加簽申請
    throwsCode(() => as('student-3').requestOverride('O04', REASON), 'DUPLICATE_REQUEST', /R-0001/);
    assert.equal(service.getMyRequests().length, 1);

    // 學分上限無法以加簽放寬
    as('student-1');
    service.enroll('O13');
    service.enroll('O18');
    service.enroll('O16'); // 25 學分
    throwsCode(() => service.requestOverride('O07', REASON), 'CREDIT_MAX');

    // 不在加退選期間
    setPhase('withdrawal');
    throwsCode(() => service.requestOverride('O07', REASON), 'PHASE_CLOSED');
    assert.deepEqual(service.getMyRequests(), []);
});

test('申請加簽成功：額滿或有限制時可申請，產生一關（授課教師）並通知授課教師', () => {
    const { service, as } = setup();
    as('instructor-3'); // 林志明：〈演算法〉授課教師
    const unreadBefore = service.unreadCount();

    as('student-1');
    const row = service.requestOverride('O07', `  ${REASON}  `); // 擋修不符
    assert.equal(row.id, 'R-0002');
    assert.equal(row.type, 'override');
    assert.equal(row.status, '審核中');
    assert.equal(row.reason, REASON, '事由去除頭尾空白');
    assert.equal(row.courseName, '演算法');
    assert.equal(row.instructorName, '林志明');
    assert.equal(row.currentStepText, '授課教師審核中');
    assert.equal(row.createdAtText, '2026/09/16 10:30');
    assert.match(row.message, /R-0002/);
    assert.equal(service.requestOverride('O23', '字'.repeat(200)).id, 'R-0003'); // 額滿；剛好 200 字可以

    assert.deepEqual(service.getMyRequests().map((item) => item.id), ['R-0003', 'R-0002'], '新到舊');
    const offering = offeringRow(service, 'O07');
    assert.equal(offering.myStatus, 'overridePending');
    assert.equal(offering.myRequestId, 'R-0002');
    assert.equal(offering.canOverride, false);
    assert.equal(service.getMyEnrollments().creditTotal, 16, '申請中不計學分');

    as('instructor-3');
    assert.equal(service.unreadCount(), unreadBefore + 1);
    const notice = service.listNotifications()[0];
    assert.equal(notice.title, '加簽申請待審核');
    assert.match(notice.message, /王小明（資工二甲）申請加簽〈演算法〉/);
    const pending = service.listPendingReviews();
    assert.deepEqual(pending.map((item) => [item.id, item.myStepRole]), [['R-0002', '授課教師']]);
    assert.equal(service.listMyOfferings().find((item) => item.id === 'O07').pendingOverrides, 1);
});

test('教師核准加簽：產生選課紀錄（方式＝加簽），可超過人數上限，並通知學生', () => {
    const { service, as, advance } = setup();
    as('student-3');
    const unreadBefore = service.unreadCount();

    advance(30);
    as('instructor-2');
    const result = service.review('R-0001', '核准', '歡迎加入，請第一週就來上課。');
    assert.equal(result.status, '核准');
    assert.equal(result.statusCode, 'approved');
    assert.equal(result.currentStepText, '—');
    assert.equal(result.quotaText, '5/4', '加簽可超過人數上限');
    assert.equal(result.approvedOverrides, 1);
    assert.deepEqual(
        result.steps.map((step) => [step.role, step.assigneeName, step.result, step.comment, step.atText, step.state]),
        [['授課教師', '張文華', '核准', '歡迎加入，請第一週就來上課。', '2026/09/16 11:00', 'approved']],
    );
    assert.match(result.message, /已核准 蔡宗翰 加簽〈物件導向程式設計〉/);
    assert.deepEqual(service.listPendingReviews(), []);
    assert.deepEqual(service.listReviewedRequests().map((item) => [item.id, item.myResult]), [['R-0001', '核准']]);
    throwsCode(() => service.review('R-0001', '核准', ''), 'INVALID_STATE');

    const roster = service.getRoster('O04');
    assert.equal(roster.offering.quotaText, '5/4');
    assert.equal(roster.offering.remaining, 0);
    assert.deepEqual(roster.rows.find((row) => row.studentId === 'B11406001').methodText, '加簽');

    as('student-3');
    const row = myEnrollment(service, 'O04');
    assert.equal(row.methodText, '加簽');
    assert.equal(row.statusText, '已選');
    assert.equal(service.getMyEnrollments().creditTotal, 19);
    assert.equal(service.unreadCount(), unreadBefore + 1);
    const notice = service.listNotifications()[0];
    assert.equal(notice.title, '加簽申請已核准');
    assert.match(notice.message, /歡迎加入/);
    assert.equal(service.getMyRequests()[0].canWithdrawRequest, false);
    throwsCode(() => service.withdrawRequest('R-0001'), 'INVALID_STATE');

    // 超收後有人退選（5 → 4）仍是額滿，不會遞補
    as('student-1').drop(myEnrollment(service, 'O04').id);
    const offering = offeringRow(service, 'O04');
    assert.equal(offering.quotaText, '4/4');
    assert.equal(offering.waitlisted, 2);
    assert.equal(as('student-2').getMyWaitlist()[0].position, 1);
});

test('教師退回加簽：意見必填，並把意見通知學生；不產生選課紀錄', () => {
    const { service, as } = setup();
    as('instructor-2');
    throwsCode(() => service.review('R-0001', '退回', ''), 'INVALID_INPUT', /請填寫審核意見/);
    throwsCode(() => service.review('R-0001', '退回', '  '), 'INVALID_INPUT');
    throwsCode(() => service.review('R-0001', '退回', '字'.repeat(201)), 'INVALID_INPUT');
    throwsCode(() => service.review('R-0001', '同意', ''), 'INVALID_INPUT', /核准」或「退回/);
    throwsCode(() => service.review('R-0001'), 'INVALID_INPUT');
    throwsCode(() => service.review('R-9999', '核准', ''), 'NOT_FOUND');

    const result = service.review('R-0001', '退回', '電腦教室座位已滿，無法再加收。');
    assert.equal(result.status, '退回');
    assert.equal(result.statusCode, 'returned');
    assert.equal(result.currentStepText, '—');
    assert.equal(result.steps[0].state, 'returned');
    assert.equal(result.steps[0].result, '退回');
    assert.equal(result.lastCommentText, '電腦教室座位已滿，無法再加收。');
    assert.equal(result.quotaText, '4/4');
    throwsCode(() => service.review('R-0001', '核准', ''), 'INVALID_STATE');

    as('student-3');
    const notice = service.listNotifications()[0];
    assert.equal(notice.title, '加簽申請遭退回');
    assert.match(notice.message, /授課教師張文華退回。審核意見：電腦教室座位已滿，無法再加收。/);
    assert.equal(myEnrollment(service, 'O04'), undefined);
    assert.equal(service.getMyRequests()[0].status, '退回');
    // 退回後可以重新申請
    assert.equal(offeringRow(service, 'O04').canOverride, true);
    assert.equal(service.requestOverride('O04', REASON).id, 'R-0002');
});

test('審核權限：不是這一關的審核人丟 FORBIDDEN', () => {
    const { service, as } = setup();
    throwsCode(() => as('instructor-1').review('R-0001', '核准', ''), 'FORBIDDEN', /張文華/);
    throwsCode(() => as('instructor-3').review('R-0001', '退回', '不同意'), 'FORBIDDEN');
    throwsCode(() => as('registrar').review('R-0001', '核准', ''), 'FORBIDDEN');
    throwsCode(() => as('student-3').review('R-0001', '核准', ''), 'FORBIDDEN');
    assert.equal(as('student-3').getMyRequests()[0].status, '審核中');
});

test('撤回審核中的加簽申請：狀態改為已撤回、未審的關卡為 cancelled，教師不再需要審核', () => {
    const { service, as } = setup();
    as('instructor-2');
    const unreadBefore = service.unreadCount();

    as('student-3');
    const result = service.withdrawRequest('R-0001');
    assert.equal(result.status, '已撤回');
    assert.equal(result.statusCode, 'withdrawn');
    assert.equal(result.canWithdrawRequest, false);
    assert.equal(result.hideWithdrawRequest, true);
    const detail = service.getRequest('R-0001');
    assert.equal(detail.steps[0].state, 'cancelled');
    assert.equal(detail.steps[0].result, null);
    assert.equal(detail.currentStepText, '—');
    throwsCode(() => service.withdrawRequest('R-0001'), 'INVALID_STATE');
    throwsCode(() => service.withdrawRequest('R-9999'), 'NOT_FOUND');
    assert.equal(offeringRow(service, 'O04').myStatus, 'none');

    as('instructor-2');
    assert.deepEqual(service.listPendingReviews(), []);
    assert.equal(service.unreadCount(), unreadBefore + 1);
    assert.equal(service.listNotifications()[0].title, '加簽申請已撤回');
    throwsCode(() => service.review('R-0001', '核准', ''), 'INVALID_STATE');

    // 撤回後可重新申請
    assert.equal(as('student-3').requestOverride('O04', REASON).id, 'R-0002');
});

test('候補中也可申請加簽；核准後候補紀錄取消', () => {
    const { service, as } = setup();
    as('student-2');
    const request = service.requestOverride('O04', REASON);
    let row = offeringRow(service, 'O04');
    assert.equal(row.myStatus, 'overridePending');
    assert.equal(row.canCancelWaitlist, true, '候補仍在，可取消');
    assert.equal(service.getMyWaitlist().length, 1);

    as('instructor-2').review(request.id, '核准', '');
    as('student-2');
    assert.equal(myEnrollment(service, 'O04').methodText, '加簽');
    assert.deepEqual(service.getMyWaitlist(), []);
    row = offeringRow(service, 'O04');
    assert.equal(row.quotaText, '5/4');
    assert.equal(row.waitlisted, 1);
});

test('加簽審核中因候補遞補而選上：申請自動撤回並通知授課教師', () => {
    const { service, as } = setup();
    const request = as('student-2').requestOverride('O04', REASON);
    as('student-1').drop(myEnrollment(service, 'O04').id); // 釋出名額 → 李佳穎遞補

    as('student-2');
    assert.equal(myEnrollment(service, 'O04').methodText, '加選');
    assert.equal(service.getMyRequests()[0].status, '已撤回');
    as('instructor-2');
    assert.deepEqual(service.listPendingReviews().map((item) => item.id), ['R-0001']);
    assert.equal(service.listNotifications()[0].title, '加簽申請已自動撤回');
    throwsCode(() => service.review(request.id, '核准', ''), 'INVALID_STATE');
});

test('核准時學生已與其他課衝堂：無法核准（INVALID_STATE），仍可退回', () => {
    const { service, as } = setup();
    as('student-3').enroll('O10'); // 計算機網路 四 7–9，與申請加簽的 O04 四 6–8 衝堂
    as('instructor-2');
    throwsCode(() => service.review('R-0001', '核准', ''), 'INVALID_STATE', /衝堂/);
    assert.equal(service.getRequest('R-0001').status, '審核中');
    assert.equal(service.review('R-0001', '退回', '你已選了同時段的計算機網路。').status, '退回');
});
