// E-ENR-01 查詢開課、E-ENR-02 課程大綱、OfferingRow 的旗標
import test from 'node:test';
import assert from 'node:assert/strict';
import { createService, createMemoryStorage, DomainError } from '../../src/frontend/domain/service.js';

const FIXED_NOW = new Date(2026, 8, 16, 10, 30);

function setup({ login = true } = {}) {
    const service = createService({ storage: createMemoryStorage(), now: () => FIXED_NOW });
    if (login) service.login('admin', 'admin');
    return service;
}

function throwsCode(fn, code) {
    assert.throws(fn, (error) => {
        assert.ok(error instanceof DomainError, `應丟出 DomainError，實際為 ${error}`);
        assert.equal(error.code, code, error.message);
        return true;
    });
}

const ROW_KEYS = [
    'id', 'code', 'courseCode', 'courseName', 'credits', 'courseType', 'deptId', 'deptName', 'instructorName', 'timeText', 'roomName',
    'accessibleText', 'capacity', 'enrolled', 'remaining', 'waitlisted', 'restrictionText', 'quotaText', 'myStatus', 'myStatusText',
    'canEnroll', 'canOverride', 'canCancelWaitlist', 'hideEnroll', 'hideOverride', 'hideCancelWaitlist',
];

const rowOf = (service, id) => service.searchOfferings().find((row) => row.id === id);

test('訪客（未登入）也可查詢開課；列資料欄位齊全且可 JSON 序列化', () => {
    const service = setup({ login: false });
    const rows = service.searchOfferings();
    assert.equal(rows.length, 24);
    assert.deepEqual(rows.map((row) => row.code), [...rows.map((row) => row.code)].sort(), '依選課代碼排序');
    for (const row of rows) {
        for (const key of ROW_KEYS) assert.ok(key in row, `缺少欄位 ${key}`);
        assert.equal(row.myStatus, 'none');
        assert.equal(row.myStatusText, '');
        assert.equal(row.canEnroll, false);
        assert.equal(row.canOverride, false);
        assert.equal(row.canCancelWaitlist, false);
        assert.equal(row.hideEnroll, true);
        assert.equal(row.hideOverride, true);
        assert.equal(row.hideCancelWaitlist, true);
        assert.equal(row.remaining, Math.max(0, row.capacity - row.enrolled));
        assert.equal(row.quotaText, `${row.enrolled}/${row.capacity}`);
        assert.ok(['是', '否'].includes(row.accessibleText));
    }
    assert.deepEqual(JSON.parse(JSON.stringify(rows)), rows);

    const ds = rows.find((row) => row.id === 'O01');
    assert.equal(ds.courseName, '資料結構');
    assert.equal(ds.courseCode, 'CS2001');
    assert.equal(ds.code, '1101');
    assert.equal(ds.credits, 3);
    assert.equal(ds.courseType, '必修');
    assert.equal(ds.deptName, '資訊工程學系');
    assert.equal(ds.instructorName, '張文華');
    assert.equal(ds.timeText, '二 3–4、四 3');
    assert.equal(ds.roomName, '工程一館 201');
    assert.equal(ds.accessibleText, '是');
    assert.equal(ds.restrictionText, '限資訊工程學系');
    assert.equal(ds.quotaText, '4/45');
    assert.equal(rows.find((row) => row.id === 'O02').restrictionText, '—');
    assert.equal(rows.find((row) => row.id === 'O11').restrictionText, '限資訊工程學系、限三年級以上');
    assert.equal(rows.find((row) => row.id === 'O04').accessibleText, '否');

    // 訪客身分（已登入）結果相同
    service.login('admin', 'admin');
    service.setIdentity('guest');
    assert.deepEqual(service.searchOfferings(), rows);
});

test('查詢條件：關鍵字（課名、科目代碼、選課代碼、教師，不分大小寫）、系所、必選修別、星期、僅顯示有名額', () => {
    const service = setup({ login: false });
    const ids = (filters) => service.searchOfferings(filters).map((row) => row.id);

    assert.deepEqual(ids({ keyword: '資料' }), ['O01', 'O09']);
    assert.deepEqual(ids({ keyword: 'cs2001' }), ['O01']);
    assert.deepEqual(ids({ keyword: ' 1104 ' }), ['O04']);
    assert.deepEqual(ids({ keyword: '張文華' }), ['O01', 'O04', 'O06', 'O11']);
    assert.deepEqual(ids({ keyword: 'DATA STRUCTURES' }), ['O01']);
    assert.deepEqual(ids({ keyword: '不存在的課' }), []);

    assert.deepEqual(ids({ deptId: 'GE' }), ['O21', 'O22', 'O23', 'O24']);
    assert.equal(ids({ deptId: 'CSIE' }).length, 12);
    assert.deepEqual(ids({ courseType: '通識' }), ['O21', 'O22', 'O23', 'O24']);
    assert.deepEqual(ids({ courseType: '選修', deptId: 'IM' }), ['O16']);
    assert.deepEqual(ids({ day: 5 }), ['O08', 'O16', 'O20', 'O21']);
    assert.deepEqual(ids({ day: '4' }), ['O01', 'O04', 'O10', 'O14', 'O19', 'O22']);
    assert.deepEqual(ids({ keyword: '林志明', day: 2 }), ['O09']);

    const available = ids({ onlyAvailable: true });
    assert.equal(available.length, 22);
    assert.ok(!available.includes('O04') && !available.includes('O23'));

    // 空白條件視為未設定
    assert.equal(ids({ keyword: '', deptId: '', courseType: '', day: '', onlyAvailable: false }).length, 24);
    assert.equal(ids(null).length, 24);
    assert.equal(ids().length, 24);
});

test('OfferingRow 旗標：主要示範學生（王小明）', () => {
    const service = setup();
    const rows = service.searchOfferings();
    for (const row of rows) {
        assert.equal(row.hideEnroll, !row.canEnroll);
        assert.equal(row.hideOverride, !row.canOverride);
        assert.equal(row.hideCancelWaitlist, !row.canCancelWaitlist);
    }
    const by = Object.fromEntries(rows.map((row) => [row.id, row]));

    // 已選
    for (const id of ['O01', 'O02', 'O03', 'O04', 'O21', 'O22']) {
        assert.equal(by[id].myStatus, 'enrolled', id);
        assert.equal(by[id].myStatusText, '已選');
        assert.equal(by[id].canEnroll, false);
        assert.equal(by[id].canOverride, false);
        assert.ok(by[id].myEnrollmentId);
    }
    // 有名額且無限制：可加選、不需加簽
    for (const id of ['O05', 'O06', 'O09', 'O10', 'O12', 'O13', 'O15', 'O16', 'O17', 'O18', 'O24']) {
        assert.equal(by[id].canEnroll, true, id);
        assert.equal(by[id].canOverride, false, id);
    }
    // 額滿但無限制：可加選（會變候補），也可加簽
    assert.equal(by.O23.isFull, true);
    assert.equal(by.O23.remaining, 0);
    assert.equal(by.O23.canEnroll, true);
    assert.equal(by.O23.canOverride, true);
    // 有限制（限修或擋修不符）：不可加選、可加簽
    for (const id of ['O07', 'O08', 'O11', 'O14', 'O19', 'O20']) {
        assert.equal(by[id].canEnroll, false, id);
        assert.equal(by[id].canOverride, true, id);
        assert.equal(by[id].restricted, true, id);
        assert.ok(by[id].ineligibleReason.length > 0, id);
    }
    assert.match(by.O07.ineligibleReason, /資料結構/);
    assert.match(by.O14.ineligibleReason, /資訊管理學系/);
    assert.match(by.O08.ineligibleReason, /三年級/);
});

test('OfferingRow 旗標：候補中、加簽審核中、非加退選階段', () => {
    const service = setup();

    service.setIdentity('student-2'); // 李佳穎：O04 候補第 1 位
    let row = rowOf(service, 'O04');
    assert.equal(row.myStatus, 'waitlisted');
    assert.equal(row.myStatusText, '候補中');
    assert.equal(row.myWaitlistId, 'W-0001');
    assert.equal(row.myWaitlistPosition, 1);
    assert.equal(row.waitlisted, 2);
    assert.equal(row.canEnroll, false);
    assert.equal(row.canOverride, true, '額滿，候補中仍可申請加簽');
    assert.equal(row.canCancelWaitlist, true);
    assert.equal(row.hideCancelWaitlist, false);

    service.setIdentity('student-3'); // 蔡宗翰：O04 加簽審核中
    row = rowOf(service, 'O04');
    assert.equal(row.myStatus, 'overridePending');
    assert.equal(row.myStatusText, '加簽審核中');
    assert.equal(row.myRequestId, 'R-0001');
    assert.equal(row.canEnroll, false);
    assert.equal(row.canOverride, false);
    assert.equal(row.canCancelWaitlist, false);

    // 教師與教務處看不到「我的狀態」
    for (const identityId of ['instructor-2', 'registrar']) {
        service.setIdentity(identityId);
        for (const item of service.searchOfferings()) {
            assert.equal(item.myStatus, 'none');
            assert.equal(item.canEnroll || item.canOverride || item.canCancelWaitlist, false);
        }
    }

    // 階段不是加退選：不能加選、加簽；候補仍可取消
    service.setIdentity('registrar');
    service.setPhase('withdrawal');
    service.setIdentity('student-1');
    for (const item of service.searchOfferings()) {
        assert.equal(item.canEnroll, false);
        assert.equal(item.canOverride, false);
    }
    service.setIdentity('student-2');
    assert.equal(rowOf(service, 'O04').canCancelWaitlist, true);
});

test('getOffering：開課明細與課程大綱；找不到丟 NOT_FOUND', () => {
    const service = setup({ login: false });
    const detail = service.getOffering('O01');
    assert.equal(detail.courseName, '資料結構');
    assert.equal(detail.courseNameEn, 'Data Structures');
    assert.equal(detail.hoursPerWeek, 3);
    assert.equal(detail.language, '中文');
    assert.equal(detail.division, '日間部');
    assert.equal(detail.minEnroll, 3);
    assert.equal(detail.prerequisiteText, '程式設計（及格）');
    assert.equal(detail.classText, '資工二甲');
    assert.equal(detail.serial, '1151-0001');
    assert.equal(detail.quotaText, '4/45');
    assert.deepEqual(Object.keys(detail.syllabus).sort(), ['grading', 'objective', 'textbooks', 'weekly']);
    const weeks = detail.syllabus.weekly.split('\n');
    assert.equal(weeks.length, 18);
    assert.equal(weeks[0], '第 1 週：課程介紹與複雜度分析');
    assert.equal(weeks[8], '第 9 週：期中考試');
    assert.equal(weeks[17], '第 18 週：期末考試');
    assert.match(detail.syllabus.grading, /%/);

    const elective = service.getOffering('O16');
    assert.equal(elective.language, '英文');
    assert.equal(elective.prerequisiteText, '—');
    assert.equal(elective.classText, '—');
    assert.equal(elective.minEnroll, 5);

    for (const row of service.searchOfferings()) assert.ok(service.getOffering(row.id).syllabus.objective.length > 10);
    throwsCode(() => service.getOffering('O99'), 'NOT_FOUND');
});
