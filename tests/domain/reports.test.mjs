// 報表：課表、點名單（E-ATT-01 推算上課場次）、成績單、課程成績單
import test from 'node:test';
import assert from 'node:assert/strict';
import { createService, createMemoryStorage, DomainError } from '../../src/frontend/domain/service.js';
import { gradeLetter } from '../../src/frontend/domain/catalog.js';

function setup() {
    let clock = new Date(2026, 11, 10, 15, 5);
    const service = createService({ storage: createMemoryStorage(), now: () => clock });
    service.login('admin', 'admin');
    const as = (identityId) => {
        service.setIdentity(identityId);
        return service;
    };
    return {
        service,
        as,
        setPhase(code) {
            const before = service.getIdentity().id;
            as('registrar').setPhase(code);
            as(before);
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

const myEnrollment = (service, offeringId) => service.getMyEnrollments().rows.find((row) => row.offeringId === offeringId);

/** 把一位學生的某門課走完停修三關 */
function withdrawCourse({ service, as, setPhase }, offeringId) {
    setPhase('withdrawal');
    const request = as('student-1').requestWithdrawal(myEnrollment(service, offeringId).id, '課業負擔過重，申請停修。');
    for (;;) {
        const detail = service.getRequest(request.id);
        const current = detail.steps.find((step) => step.state === 'current');
        if (!current) break;
        const identity = service.listIdentities().find((item) => item.personId === current.assigneeId);
        as(identity.id).review(request.id, '核准', '');
        as('student-1');
    }
}

// ---------------------------------------------------------------------------
// 課表
// ---------------------------------------------------------------------------

test('課表報表：學生個人課表', () => {
    const { service } = setup();
    const report = service.getTimetableReport();
    assert.equal(report.title, '學生個人課表');
    assert.equal(report.termLabel, '115 學年度第 1 學期');
    assert.equal(report.ownerText, 'B11405001 王小明｜資工二甲');
    assert.equal(report.creditTotal, 16);
    assert.equal(report.totalLabel, '學分小計');
    assert.equal(report.generatedAtText, '2026/12/10 15:05');
    assert.deepEqual(report.items, service.getMyTimetable());
    assert.equal(report.items.length, 7);
    for (const item of report.items) {
        for (const key of ['offeringId', 'courseName', 'roomName', 'instructorName', 'day', 'periodStart', 'periodEnd']) assert.ok(key in item, key);
    }
    assert.deepEqual(report.rows.map((row) => [row.code, row.courseName, row.courseType, row.credits, row.instructorName, row.timeText, row.roomName]), [
        ['1101', '資料結構', '必修', 3, '張文華', '二 3–4、四 3', '工程一館 201'],
        ['1102', '離散數學', '必修', 3, '陳怡君', '一 2–4', '工程一館 305'],
        ['1103', '線性代數', '必修', 3, '林志明', '三 2–4', '工程一館 201'],
        ['1104', '物件導向程式設計', '選修', 3, '張文華', '四 6–8', '資訊大樓 B01 電腦教室'],
        ['1901', '文學與人生', '通識', 2, '鄭美玲', '五 3–4', '綜合教學大樓 301'],
        ['1902', '環境與永續發展', '通識', 2, '鄭美玲', '四 1–2', '綜合教學大樓 301'],
    ]);
    assert.deepEqual(JSON.parse(JSON.stringify(report)), report);
});

test('課表報表：教師授課課表（授課時數）；getMyTimetable 教師也可用', () => {
    const { service, as } = setup();
    as('instructor-2'); // 張文華
    const items = service.getMyTimetable();
    assert.deepEqual(items.map((item) => [item.day, item.periodStart, item.periodEnd, item.courseName, item.instructorName]), [
        [2, 3, 4, '資料結構', '張文華'],
        [2, 6, 8, '程式設計', '張文華'],
        [3, 6, 8, '機器學習導論', '張文華'],
        [4, 3, 3, '資料結構', '張文華'],
        [4, 6, 8, '物件導向程式設計', '張文華'],
    ]);
    const report = service.getTimetableReport();
    assert.equal(report.title, '教師授課課表');
    assert.equal(report.ownerText, 'T003 張文華｜資訊工程學系');
    assert.equal(report.creditTotal, 12);
    assert.equal(report.totalLabel, '授課時數');
    assert.deepEqual(report.items, items);
    assert.deepEqual(report.rows.map((row) => row.courseName), ['資料結構', '物件導向程式設計', '程式設計', '機器學習導論']);

    // 體育 1 學分、每週 2 小時：授課時數以時數計
    // （許志豪不是示範身分；以林志明驗證時數加總）
    assert.equal(as('instructor-3').getTimetableReport().creditTotal, 12);
    assert.equal(as('instructor-1').getTimetableReport().creditTotal, 11);
});

test('課表：教務處與訪客不可用（FORBIDDEN），未登入為 NOT_LOGGED_IN', () => {
    const { service, as } = setup();
    for (const identityId of ['registrar', 'guest']) {
        as(identityId);
        throwsCode(() => service.getMyTimetable(), 'FORBIDDEN');
        throwsCode(() => service.getTimetableReport(), 'FORBIDDEN');
    }
    service.logout();
    throwsCode(() => service.getTimetableReport(), 'NOT_LOGGED_IN');
});

// ---------------------------------------------------------------------------
// 點名單
// ---------------------------------------------------------------------------

test('點名單：依學年期起訖與開課時段推算整學期場次，只列已選學生（依學號）', () => {
    const { service, as } = setup();
    const sheet = as('instructor-2').getRollSheet('O01'); // 資料結構：二 3–4、四 3
    assert.equal(sheet.offering.courseName, '資料結構');
    assert.equal(sheet.termLabel, '115 學年度第 1 學期');
    assert.equal(sheet.generatedAtText, '2026/12/10 15:05');
    assert.equal(sheet.sessions.length, 36, '18 週 × 每週 2 次');
    assert.deepEqual(sheet.sessions.slice(0, 4).map((item) => [item.no, item.dateText, item.weekdayText, item.periodText, item.week]), [
        [1, '09/15', '二', '3–4', 1],
        [2, '09/17', '四', '3', 1],
        [3, '09/22', '二', '3–4', 2],
        [4, '09/24', '四', '3', 2],
    ]);
    assert.deepEqual(sheet.sessions.slice(-2).map((item) => [item.no, item.dateText, item.weekdayText, item.periodText, item.week]), [
        [35, '01/12', '二', '3–4', 18],
        [36, '01/14', '四', '3', 18],
    ]);
    assert.equal(sheet.sessions[35].date, '2027-01-14');
    const dates = sheet.sessions.map((item) => item.date);
    assert.deepEqual(dates, [...dates].sort(), '依日期排序');
    assert.deepEqual(sheet.sessions.map((item) => item.no), Array.from({ length: 36 }, (_, index) => index + 1));

    assert.deepEqual(sheet.rows, [
        { seq: 1, studentId: 'B11405001', studentName: '王小明', classText: '資工二甲', statusText: '已選' },
        { seq: 2, studentId: 'B11405002', studentName: '李佳穎', classText: '資工二甲', statusText: '已選' },
        { seq: 3, studentId: 'B11405003', studentName: '陳柏翰', classText: '資工二甲', statusText: '已選' },
        { seq: 4, studentId: 'B11405004', studentName: '林雅婷', classText: '資工二甲', statusText: '已選' },
    ]);
    assert.equal(sheet.studentCount, 4);

    // 每週一次的課：18 場，第一場是開學當天（星期一）
    const weekly = as('instructor-1').getRollSheet('O02'); // 離散數學：一 2–4
    assert.equal(weekly.sessions.length, 18);
    assert.deepEqual([weekly.sessions[0].dateText, weekly.sessions[0].weekdayText, weekly.sessions[0].periodText], ['09/14', '一', '2–4']);
    assert.equal(weekly.sessions[17].dateText, '01/11');
});

test('點名單：權限（授課教師本人或教務處）；退選與停修者不列', () => {
    const ctx = setup();
    const { service, as } = ctx;
    throwsCode(() => service.getRollSheet('O01'), 'FORBIDDEN'); // 學生
    throwsCode(() => as('instructor-1').getRollSheet('O01'), 'FORBIDDEN', /張文華/); // 不是授課教師
    throwsCode(() => as('guest').getRollSheet('O01'), 'FORBIDDEN');
    throwsCode(() => as('registrar').getRollSheet('O99'), 'NOT_FOUND');
    assert.equal(as('registrar').getRollSheet('O01').studentCount, 4);

    // 跨系的名單依學號排序
    assert.deepEqual(as('registrar').getRollSheet('O09').rows.map((row) => [row.seq, row.studentId, row.classText]), [
        [1, 'B11305001', '資工三甲'],
        [2, 'B11305002', '資工三甲'],
        [3, 'B11305003', '資工三甲'],
        [4, 'B11406001', '資管二甲'],
        [5, 'B11406002', '資管二甲'],
    ]);

    as('student-2').drop(myEnrollment(service, 'O01').id); // 李佳穎退選
    withdrawCourse(ctx, 'O01'); // 王小明停修
    const sheet = as('instructor-2').getRollSheet('O01');
    assert.deepEqual(sheet.rows.map((row) => [row.seq, row.studentId]), [[1, 'B11405003'], [2, 'B11405004']]);
    assert.equal(sheet.studentCount, 2);
});

// ---------------------------------------------------------------------------
// 成績單
// ---------------------------------------------------------------------------

test('等第對照', () => {
    const cases = [[100, 'A+'], [90, 'A+'], [89, 'A'], [85, 'A'], [84, 'A-'], [80, 'A-'], [79, 'B+'], [77, 'B+'], [76, 'B'], [73, 'B'], [72, 'B-'], [70, 'B-'],
        [69, 'C+'], [67, 'C+'], [66, 'C'], [63, 'C'], [62, 'C-'], [60, 'C-'], [59, 'F'], [0, 'F']];
    for (const [score, letter] of cases) assert.equal(gradeLetter(score), letter, `${score} 分`);
    assert.equal(gradeLetter(null), '—');
});

test('個人成績單：上學期與本學期、學分加權平均、未送出者不計', () => {
    const { service } = setup();
    const transcript = service.getMyTranscript();
    assert.deepEqual(transcript.student, { id: 'B11405001', name: '王小明', classText: '資工二甲', deptName: '資訊工程學系', entryYear: 114 });
    assert.equal(transcript.generatedAtText, '2026/12/10 15:05');
    assert.deepEqual(transcript.terms.map((term) => term.termLabel), ['114 學年度第 2 學期', '115 學年度第 1 學期']);

    const [previous, current] = transcript.terms;
    const cells = (row) => [row.courseCode, row.courseName, row.courseType, row.credits, row.scoreText, row.gradeText, row.resultText];
    assert.deepEqual(previous.rows.map(cells), [
        ['CS1001', '計算機概論', '必修', 3, '88', 'A', '及格'],
        ['CS1002', '程式設計', '必修', 3, '85', 'A', '及格'],
        ['EE1002', '微積分', '必修', 3, '76', 'B', '及格'],
        ['GE1005', '英文閱讀與寫作', '通識', 2, '82', 'A-', '及格'],
    ]);
    assert.equal(previous.creditsAttempted, 11);
    assert.equal(previous.creditsEarned, 11);
    assert.equal(previous.averageText, '82.82'); // (88×3 + 85×3 + 76×3 + 82×2) ÷ 11

    assert.deepEqual(current.rows.map(cells), [
        ['CS2001', '資料結構', '必修', 3, '未送出', '—', '—'],
        ['CS2002', '離散數學', '必修', 3, '81', 'A-', '及格'],
        ['CS2003', '線性代數', '必修', 3, '74', 'B', '及格'],
        ['CS2004', '物件導向程式設計', '選修', 3, '未送出', '—', '—'],
        ['GE1001', '文學與人生', '通識', 2, '88', 'A', '及格'],
        ['GE1002', '環境與永續發展', '通識', 2, '未送出', '—', '—'],
    ]);
    assert.equal(current.creditsAttempted, 16);
    assert.equal(current.creditsEarned, 8);
    assert.equal(current.averageText, '80.13'); // (81×3 + 74×3 + 88×2) ÷ 8 = 80.125

    assert.equal(transcript.totalCreditsEarned, 19);
    assert.equal(transcript.overallAverageText, '81.68'); // 1552 ÷ 19
    assert.deepEqual(JSON.parse(JSON.stringify(transcript)), transcript);
});

test('成績單：不及格不計入已得學分；上學期成績與擋修判斷一致', () => {
    const { service, as } = setup();
    as('registrar');
    const failed = service.getTranscript('B11405005'); // 張家豪：程式設計 52 分
    const previous = failed.terms[0];
    const programming = previous.rows.find((row) => row.courseCode === 'CS1002');
    assert.deepEqual([programming.scoreText, programming.gradeText, programming.resultText], ['52', 'F', '不及格']);
    assert.equal(previous.creditsAttempted, 11);
    assert.equal(previous.creditsEarned, 8);
    assert.equal(previous.averageText, '62.09'); // (66×3 + 52×3 + 61×3 + 73×2) ÷ 11 = 683 ÷ 11
    const current = failed.terms[1];
    assert.deepEqual(
        current.rows.filter((row) => row.resultText === '不及格').map((row) => [row.courseName, row.scoreText]),
        [['離散數學', '55']],
    );
    // 修過未及格 → 不能修〈資料結構〉（及格），本學期重修〈程式設計〉
    assert.ok(current.rows.some((row) => row.courseCode === 'CS1002'));
    assert.ok(!current.rows.some((row) => row.courseCode === 'CS2001'));

    // 王小明沒有〈資料結構〉成績 → 〈演算法〉擋修；有〈程式設計〉及格 → 可修〈資料結構〉
    const primary = service.getTranscript('B11405001');
    assert.ok(!primary.terms[0].rows.some((row) => row.courseCode === 'CS2001'));
    assert.equal(primary.terms[0].rows.find((row) => row.courseCode === 'CS1002').resultText, '及格');
});

test('成績單：停修的課程列出並標示「停修」，不計學分與平均；退選不列；新加選的課為未送出', () => {
    const ctx = setup();
    const { service, as } = ctx;
    as('student-1');
    service.drop(myEnrollment(service, 'O22').id); // 退選〈環境與永續發展〉
    service.enroll('O05'); // 加選〈計算機組織〉（該課成績已送出，但新選上的學生沒有成績）
    withdrawCourse(ctx, 'O02'); // 停修〈離散數學〉（原本 81 分）

    const current = as('student-1').getMyTranscript().terms[1];
    assert.deepEqual(current.rows.map((row) => [row.courseName, row.scoreText, row.gradeText, row.resultText]), [
        ['資料結構', '未送出', '—', '—'],
        ['離散數學', '—', '—', '停修'],
        ['線性代數', '74', 'B', '及格'],
        ['物件導向程式設計', '未送出', '—', '—'],
        ['計算機組織', '未送出', '—', '—'],
        ['文學與人生', '88', 'A', '及格'],
    ]);
    assert.equal(current.creditsAttempted, 14); // 不含停修的 3 學分
    assert.equal(current.creditsEarned, 5);
    assert.equal(current.averageText, '79.60'); // (74×3 + 88×2) ÷ 5
});

test('成績單權限：教務處可查任何學生；教師只能查自己導生；學生只能查自己', () => {
    const { service, as } = setup();
    throwsCode(() => service.getTranscript('B11405001'), 'FORBIDDEN'); // 學生用 getMyTranscript
    throwsCode(() => as('guest').getTranscript('B11405001'), 'FORBIDDEN');

    as('instructor-1'); // 陳怡君：資工二甲導師
    assert.equal(service.getTranscript('B11405001').student.name, '王小明');
    assert.deepEqual(service.getTranscript('B11405001'), as('student-1').getMyTranscript());
    as('instructor-1');
    assert.equal(service.getTranscript('B11405002').terms[0].averageText, '89.45');
    throwsCode(() => service.getTranscript('B11406001'), 'FORBIDDEN', /吳淑芬/); // 資管二甲的導師是吳淑芬
    throwsCode(() => service.getTranscript('B11305001'), 'FORBIDDEN');

    as('instructor-2'); // 張文華：資工三甲導師（雖然是王小明的授課教師，但不是導師）
    throwsCode(() => service.getTranscript('B11405001'), 'FORBIDDEN', /陳怡君/);
    assert.equal(service.getTranscript('B11305001').student.classText, '資工三甲');

    as('instructor-3'); // 林志明：系主任但不是任何班的導師
    throwsCode(() => service.getTranscript('B11405001'), 'FORBIDDEN');

    as('registrar');
    for (const student of service.listStudents()) {
        const transcript = service.getTranscript(student.id);
        assert.equal(transcript.terms.length, 2, student.name);
        assert.match(transcript.overallAverageText, /^\d+\.\d{2}$/);
    }
    throwsCode(() => service.getTranscript('B00000000'), 'NOT_FOUND');
    throwsCode(() => service.getMyTranscript(), 'FORBIDDEN');
});

test('listStudents：教務處與教師可用，標示可否查看成績單', () => {
    const { service, as } = setup();
    throwsCode(() => service.listStudents(), 'FORBIDDEN');
    throwsCode(() => as('guest').listStudents(), 'FORBIDDEN');

    const all = as('registrar').listStudents();
    assert.equal(all.length, 14);
    assert.deepEqual(
        { ...all[0] },
        { id: 'B11405001', name: '王小明', classText: '資工二甲', deptName: '資訊工程學系', advisorName: '陳怡君', canViewTranscript: true, hideViewTranscript: false },
    );
    assert.ok(all.every((item) => item.canViewTranscript));

    const forAdvisor = as('instructor-1').listStudents();
    assert.equal(forAdvisor.length, 14);
    assert.deepEqual(forAdvisor.filter((item) => item.canViewTranscript).map((item) => item.name), ['王小明', '李佳穎', '陳柏翰', '林雅婷', '張家豪']);
    assert.ok(forAdvisor.every((item) => item.hideViewTranscript === !item.canViewTranscript));
    assert.deepEqual(as('instructor-3').listStudents().filter((item) => item.canViewTranscript), []);
});

// ---------------------------------------------------------------------------
// 課程成績單
// ---------------------------------------------------------------------------

test('課程成績單：成績、等第、平均與及格人數', () => {
    const { service, as } = setup();
    const sheet = as('instructor-1').getGradeSheet('O02'); // 離散數學
    assert.equal(sheet.offering.courseName, '離散數學');
    assert.equal(sheet.termLabel, '115 學年度第 1 學期');
    assert.equal(sheet.generatedAtText, '2026/12/10 15:05');
    assert.deepEqual(sheet.rows.map((row) => [row.seq, row.studentId, row.studentName, row.classText, row.scoreText, row.gradeText, row.resultText]), [
        [1, 'B11405001', '王小明', '資工二甲', '81', 'A-', '及格'],
        [2, 'B11405002', '李佳穎', '資工二甲', '92', 'A+', '及格'],
        [3, 'B11405003', '陳柏翰', '資工二甲', '63', 'C', '及格'],
        [4, 'B11405004', '林雅婷', '資工二甲', '78', 'B+', '及格'],
        [5, 'B11405005', '張家豪', '資工二甲', '55', 'F', '不及格'],
    ]);
    assert.equal(sheet.averageText, '73.80');
    assert.equal(sheet.passCount, 4);
    assert.equal(sheet.failCount, 1);
    assert.equal(sheet.pendingCount, 0);

    // 尚未送出成績的開課
    const pending = as('instructor-2').getGradeSheet('O01');
    assert.ok(pending.rows.every((row) => row.scoreText === '未送出' && row.gradeText === '—' && row.resultText === '—'));
    assert.equal(pending.averageText, '—');
    assert.equal(pending.passCount, 0);
    assert.equal(pending.failCount, 0);
    assert.equal(pending.pendingCount, 4);
});

test('課程成績單：權限；新選上的學生未送出；停修者標示且不計入統計', () => {
    const ctx = setup();
    const { service, as } = ctx;
    throwsCode(() => service.getGradeSheet('O02'), 'FORBIDDEN'); // 學生
    throwsCode(() => as('instructor-2').getGradeSheet('O02'), 'FORBIDDEN', /陳怡君/);
    throwsCode(() => as('registrar').getGradeSheet('O99'), 'NOT_FOUND');
    assert.equal(as('registrar').getGradeSheet('O02').averageText, '73.80');

    as('student-1').enroll('O05'); // 計算機組織：成績已送出，但王小明是新選上的
    let sheet = as('registrar').getGradeSheet('O05');
    assert.deepEqual(sheet.rows.map((row) => [row.studentName, row.scoreText]), [['王小明', '未送出'], ['李佳穎', '90'], ['陳柏翰', '66'], ['林雅婷', '79']]);
    assert.equal(sheet.averageText, '78.33'); // (90 + 66 + 79) ÷ 3
    assert.equal(sheet.passCount, 3);
    assert.equal(sheet.pendingCount, 1);

    withdrawCourse(ctx, 'O02'); // 王小明停修〈離散數學〉
    sheet = as('instructor-1').getGradeSheet('O02');
    assert.deepEqual([sheet.rows[0].studentName, sheet.rows[0].scoreText, sheet.rows[0].gradeText, sheet.rows[0].resultText], ['王小明', '—', '—', '停修']);
    assert.equal(sheet.rows.length, 5);
    assert.equal(sheet.averageText, '72.00'); // (92 + 63 + 78 + 55) ÷ 4
    assert.equal(sheet.passCount, 3);
    assert.equal(sheet.failCount, 1);
    assert.equal(sheet.pendingCount, 0);
    assert.equal(sheet.withdrawnCount, 1);
});
