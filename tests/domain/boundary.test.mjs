// 規則邊界：遞補的學分上限、衝堂的節次端點、先修的及格分數。
// 預期值只依 docs/domain-api.md 與 src/frontend/data/seed.js 的規則說明寫成，不參照領域服務的實作：
//   - 遞補：候補者「不超過學分上限」才遞補（遞補規則 E-ENR-08）；上限 25（getRules）→ 剛好 25 可以，26 不行。
//   - 衝堂：「與已選課程時段重疊」（enroll 第 6 項檢查）；時段「二 3–4」包含第 3、4 兩節，
//     所以共用任何一節就是重疊，節次相鄰（四 1–2 與 四 3，王小明的初始課表）不是。
//   - 先修：「60 分以上＝及格」（報表〈成績單〉）→ 剛好 60 可以，59 不行。
import test from 'node:test';
import assert from 'node:assert/strict';
import * as seed from '../../src/frontend/data/seed.js';

// 假資料沒有學生在「及格」條件的先修課剛好考 60 或 59 分，所以在載入領域服務之前先改兩筆成績
// （每個測試檔在自己的行程執行，不影響其他測試檔）。
const PASS_EXACT = { studentId: 'B11405001', courseId: 'CS1002', score: 60 }; // 王小明〈程式設計〉
const JUST_FAILED = { studentId: 'B11405002', courseId: 'CS1002', score: 59 }; // 李佳穎〈程式設計〉
for (const { studentId, courseId, score } of [PASS_EXACT, JUST_FAILED]) {
    const record = seed.transcripts.find((item) => item.studentId === studentId && item.courseId === courseId);
    record.score = score;
}
const { createService, createMemoryStorage, DomainError } = await import('../../src/frontend/domain/service.js');

function setup() {
    const service = createService({ storage: createMemoryStorage(), now: () => new Date(2026, 8, 16, 10, 30) });
    service.login('admin', 'admin');
    return {
        service,
        as(identityId) {
            service.setIdentity(identityId);
            return service;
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
const dropMine = (service, offeringId) => service.drop(myEnrollment(service, offeringId).id);
const offeringRow = (service, id) => service.searchOfferings().find((row) => row.id === id);

// ---------------------------------------------------------------------------
// 遞補的學分上限
// ---------------------------------------------------------------------------

/** 王小明候補〈電影與文化〉（2 學分、額滿）第 1 位，再加選 offeringIds；之後李佳穎退選，釋出 1 個名額。 */
function promoteWith(offeringIds, creditsBefore) {
    const { service, as } = setup();
    assert.equal(service.enroll('O23').position, 1);
    for (const id of offeringIds) assert.equal(service.enroll(id).result, 'enrolled');
    assert.equal(service.getMyEnrollments().creditTotal, creditsBefore);
    dropMine(as('student-2'), 'O23');
    as('student-1');
    return service;
}

test('遞補的學分上限：遞補後剛好 25 學分（等於上限）可以遞補', () => {
    const service = promoteWith(['O13', 'O16', 'O24'], 23); // 16 + 3 + 3 + 1
    assert.equal(myEnrollment(service, 'O23')?.statusText, '已選');
    assert.equal(service.getMyEnrollments().creditTotal, 25);
    assert.equal(service.getMyEnrollments().creditTotal, service.getRules().creditMax);
    assert.deepEqual(service.getMyWaitlist(), []);
    assert.equal(service.listNotifications()[0].title, '候補遞補成功');
});

test('遞補的學分上限：遞補後會是 26 學分（超過 1 學分）就略過並保留候補', () => {
    const service = promoteWith(['O12', 'O13', 'O16'], 24); // 16 + 2 + 3 + 3
    assert.equal(myEnrollment(service, 'O23'), undefined);
    assert.equal(service.getMyEnrollments().creditTotal, 24);
    assert.equal(service.getMyWaitlist()[0].position, 1);
    assert.equal(offeringRow(service, 'O23').quotaText, '2/3', '名額空著');
});

// ---------------------------------------------------------------------------
// 衝堂的節次端點
// ---------------------------------------------------------------------------

test('衝堂端點：只共用一節也算衝堂，不論新選的課在前或在後', () => {
    // 計算機組織 一 6–8、體育：羽球 一 8–9，只共用第 8 節；王小明星期一另有 2–4 離散數學，不相干
    const later = setup().service;
    later.enroll('O05');
    throwsCode(() => later.enroll('O24'), 'TIME_CONFLICT', /計算機組織/);

    const earlier = setup().service;
    earlier.enroll('O24');
    throwsCode(() => earlier.enroll('O05'), 'TIME_CONFLICT', /羽球/);
});

test('衝堂端點：同一天節次相鄰但沒有共用的節不算衝堂，不論新選的課在前或在後', () => {
    // 環境與永續發展 四 1–2、資料結構 四 3（王小明初始都已選）；各退選一次再加選回來
    const { service } = setup();
    dropMine(service, 'O22');
    assert.equal(service.enroll('O22').result, 'enrolled', '新選的在前（1–2），已選的在後（3）');
    dropMine(service, 'O01');
    assert.equal(service.enroll('O01').result, 'enrolled', '新選的在後（3），已選的在前（1–2）');
    assert.equal(service.getMyEnrollments().creditTotal, 16);
});

test('衝堂端點：遞補時也適用，只共用一節就略過，節次相鄰仍遞補', () => {
    // 電影與文化 三 8–9；工程數學 三 6–8 共用第 8 節，網頁程式設計 三 6–7 相鄰
    const shared = promoteWith(['O18'], 19);
    assert.equal(myEnrollment(shared, 'O23'), undefined);
    assert.equal(shared.getMyWaitlist()[0].position, 1);

    const adjacent = promoteWith(['O12'], 18);
    assert.equal(myEnrollment(adjacent, 'O23')?.statusText, '已選');
    assert.deepEqual(adjacent.getMyWaitlist(), []);
});

// ---------------------------------------------------------------------------
// 先修的及格分數（〈資料結構〉須〈程式設計〉及格）
// ---------------------------------------------------------------------------

const programmingGrade = (service) => service.getMyTranscript().terms[0].rows.find((row) => row.courseCode === PASS_EXACT.courseId);

test('先修及格分數：剛好 60 分算及格，可以加選；成績單同樣是及格', () => {
    const { service } = setup();
    assert.equal(service.getRules().passScore, PASS_EXACT.score);
    assert.equal(programmingGrade(service).score, 60);
    assert.equal(programmingGrade(service).resultText, '及格');
    dropMine(service, 'O01');
    assert.equal(offeringRow(service, 'O01').canEnroll, true);
    assert.equal(service.enroll('O01').result, 'enrolled');
});

test('先修及格分數：59 分不及格，擋修；成績單同樣是不及格', () => {
    const service = setup().as('student-2');
    assert.equal(programmingGrade(service).score, 59);
    assert.equal(programmingGrade(service).resultText, '不及格');
    dropMine(service, 'O01');
    assert.equal(offeringRow(service, 'O01').canEnroll, false);
    throwsCode(() => service.enroll('O01'), 'PREREQUISITE', /程式設計/);
});
