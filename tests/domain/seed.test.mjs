// 假資料自身的一致性：參照完整、沒有衝堂、符合規則，以及示範情境所需的初始狀態
import test from 'node:test';
import assert from 'node:assert/strict';
import * as seed from '../../src/frontend/data/seed.js';
import { catalog, prerequisiteProblem, restrictionProblem } from '../../src/frontend/domain/catalog.js';
import { slotsOverlap } from '../../src/frontend/domain/format.js';

const state = seed.createInitialState();
const offeringsOverlap = (a, b) => a.slots.some((x) => b.slots.some((y) => slotsOverlap(x, y)));
const enrolledIn = (offeringId) => state.enrollments.filter((item) => item.offeringId === offeringId && item.status === '已選');
const enrollmentsOf = (studentId) => state.enrollments.filter((item) => item.studentId === studentId && item.status === '已選');
const creditsOf = (studentId) => enrollmentsOf(studentId).reduce((sum, item) => sum + catalog.course(catalog.offering(item.offeringId).courseId).credits, 0);

test('規模：4 個系所、約 8 位教師、4 個班級、約 14 位學生、約 22 門課、約 24 筆開課', () => {
    assert.equal(seed.departments.length, 4);
    assert.ok(seed.instructors.length >= 8 && seed.instructors.length <= 10);
    assert.equal(seed.classGroups.length, 4);
    assert.equal(seed.students.length, 14);
    assert.ok(seed.courses.length >= 22);
    assert.equal(seed.offerings.length, 24);
    assert.ok(seed.periods.length >= 10);
    assert.deepEqual(new Set(seed.courses.map((course) => course.type)), new Set(['必修', '選修', '通識']));
    for (const course of seed.courses) assert.ok(course.credits >= 1 && course.credits <= 3, course.name);
});

test('參照完整：系所主管、導師、班級、課程、教師、教室都存在', () => {
    for (const dept of seed.departments) assert.ok(catalog.instructor(dept.chairId), `${dept.name} 的主管`);
    for (const group of seed.classGroups) {
        assert.ok(catalog.instructor(group.advisorId), `${group.name} 的導師`);
        assert.ok(catalog.department(group.deptId));
    }
    for (const student of seed.students) {
        const group = catalog.classGroup(student.classGroupId);
        assert.ok(group, student.name);
        assert.equal(student.admissionYear, group.admissionYear);
    }
    for (const item of seed.prerequisites) {
        assert.ok(catalog.course(item.courseId) && catalog.course(item.requiredCourseId));
        assert.ok(['修過', '及格'].includes(item.condition));
    }
    for (const identity of seed.identities) {
        if (identity.role === 'student') assert.ok(catalog.student(identity.personId));
        if (identity.role === 'instructor') assert.ok(catalog.instructor(identity.personId));
        if (identity.role === 'registrar') assert.ok(catalog.staffMember(identity.personId));
    }
    assert.equal(new Set(seed.offerings.map((item) => item.code)).size, seed.offerings.length, '選課代碼不可重複');
    assert.equal(new Set(seed.offerings.map((item) => item.serial)).size, seed.offerings.length, '開課序號不可重複');
});

test('開課：時段合法、時數相符、教室容量足夠、教室與教師不撞期、課程大綱完整', () => {
    for (const offering of seed.offerings) {
        const course = catalog.course(offering.courseId);
        const room = catalog.room(offering.roomId);
        assert.ok(course && room && catalog.instructor(offering.instructorId), offering.id);
        assert.equal(offering.status, '公告');
        assert.ok(offering.capacity <= room.capacity, `${course.name} 的人數上限超過教室容量`);
        assert.ok(offering.minEnroll >= 1 && offering.minEnroll <= offering.capacity);
        let hours = 0;
        for (const slot of offering.slots) {
            assert.ok(slot.day >= 1 && slot.day <= 5, `${course.name} 的星期`);
            assert.ok(slot.periodStart >= 1 && slot.periodEnd <= seed.periods.length && slot.periodStart <= slot.periodEnd);
            hours += slot.periodEnd - slot.periodStart + 1;
        }
        assert.equal(hours, course.hoursPerWeek, `${course.name} 的每週時數`);
        assert.equal(offering.syllabus.weekly.split('\n').length, 18, `${course.name} 的每週進度應有 18 週`);
        for (const key of ['objective', 'grading', 'textbooks']) assert.ok(offering.syllabus[key].length > 5, `${course.name} 的 ${key}`);
    }
    for (const a of seed.offerings) {
        for (const b of seed.offerings) {
            if (a.id >= b.id || !offeringsOverlap(a, b)) continue;
            assert.notEqual(a.roomId, b.roomId, `${a.id} 與 ${b.id} 同時使用同一間教室`);
            assert.notEqual(a.instructorId, b.instructorId, `${a.id} 與 ${b.id} 同一位教師同時上課`);
        }
    }
    assert.ok(new Set(seed.offerings.flatMap((item) => item.slots.map((slot) => slot.day))).size === 5, '時段分散在星期一到五');
    assert.ok(seed.rooms.some((room) => room.accessible) && seed.rooms.some((room) => !room.accessible));
    assert.ok(seed.offerings.some((item) => item.restriction?.deptIds) && seed.offerings.some((item) => item.restriction?.minGrade));
    assert.ok(seed.offerings.some((item) => item.capacity <= 5));
});

test('初始選課：每位學生不衝堂、學分在上下限內、符合限修與擋修、沒有重複', () => {
    for (const student of seed.students) {
        const mine = enrollmentsOf(student.id);
        assert.equal(new Set(mine.map((item) => item.offeringId)).size, mine.length, `${student.name} 重複選課`);
        const credits = creditsOf(student.id);
        assert.ok(credits >= seed.rules.creditMin && credits <= seed.rules.creditMax, `${student.name} 的學分 ${credits}`);
        for (const a of mine) {
            const offeringA = catalog.offering(a.offeringId);
            assert.equal(restrictionProblem(student, offeringA), null, `${student.name} ${offeringA.id}`);
            assert.equal(prerequisiteProblem(student, catalog.course(offeringA.courseId)), null, `${student.name} ${offeringA.id}`);
            for (const b of mine) {
                if (a.id < b.id) assert.ok(!offeringsOverlap(offeringA, catalog.offering(b.offeringId)), `${student.name} 的 ${a.offeringId} 與 ${b.offeringId} 衝堂`);
            }
        }
    }
    for (const offering of seed.offerings) {
        assert.ok(enrolledIn(offering.id).length <= offering.capacity, `${offering.id} 超過人數上限`);
    }
});

test('示範情境：主要示範學生 16 學分、兩門額滿（一門有 2 位候補）、有未達開課人數的開課、有一筆待審加簽', () => {
    const primary = seed.identities.find((item) => item.id === 'student-1').personId;
    assert.equal(seed.defaultIdentityId, 'student-1');
    assert.equal(creditsOf(primary), 16);
    assert.ok(enrollmentsOf(primary).some((item) => catalog.course(catalog.offering(item.offeringId).courseId).type === '必修'));
    assert.equal(seed.initialPhase, 'addDrop');
    assert.equal(state.phase, 'addDrop');
    assert.deepEqual(seed.rules.creditMin, 12);
    assert.deepEqual(seed.rules.creditMax, 25);

    const full = seed.offerings.filter((item) => enrolledIn(item.id).length >= item.capacity).map((item) => item.id);
    assert.deepEqual(full, ['O04', 'O23']);
    const waiting = state.waitlist.filter((item) => item.status === '候補中');
    assert.deepEqual(waiting.map((item) => [item.offeringId, item.studentId]), [['O04', 'B11405002'], ['O04', 'B11406002']]);
    // 候補者本身仍符合條件（不衝堂、不超過學分上限、符合擋修）
    for (const entry of waiting) {
        const offering = catalog.offering(entry.offeringId);
        const student = catalog.student(entry.studentId);
        assert.equal(prerequisiteProblem(student, catalog.course(offering.courseId)), null);
        for (const item of enrollmentsOf(student.id)) assert.ok(!offeringsOverlap(offering, catalog.offering(item.offeringId)));
        assert.ok(creditsOf(student.id) + 3 <= seed.rules.creditMax);
    }

    const belowMin = seed.offerings.filter((item) => enrolledIn(item.id).length < item.minEnroll).map((item) => item.id);
    assert.deepEqual(belowMin, ['O11', 'O16', 'O17', 'O19']);

    const pending = state.requests.filter((item) => item.status === '審核中');
    assert.equal(pending.length, 1);
    assert.equal(pending[0].type, 'override');
    assert.equal(pending[0].steps[0].assigneeId, 'T003');
    assert.ok(state.notifications.length >= 5);

    // 主要示範學生的停修三關可由三個教師身分走完：導師 T002、授課教師 T003、系主任 T001
    const demoTeachers = seed.identities.filter((item) => item.role === 'instructor').map((item) => item.personId);
    assert.deepEqual(demoTeachers, ['T002', 'T003', 'T001']);
    assert.equal(catalog.classGroup('CSIE2A').advisorId, 'T002');
    assert.equal(catalog.department('CSIE').chairId, 'T001');
    const taughtBy = (id) => enrollmentsOf(primary).some((item) => catalog.offering(item.offeringId).instructorId === id);
    assert.ok(taughtBy('T001') && taughtBy('T002') && taughtBy('T003'));
});

test('成績：每位學生都有上學期成績（含少數不及格）；本學期成績只給已選且已送出成績的開課', () => {
    for (const student of seed.students) {
        const records = seed.transcripts.filter((item) => item.studentId === student.id && item.termId === '114-2');
        assert.ok(records.length >= 3, `${student.name} 的上學期成績`);
        for (const record of records) {
            assert.ok(catalog.course(record.courseId));
            assert.ok(Number.isInteger(record.score) && record.score >= 0 && record.score <= 100);
        }
    }
    const failed = seed.transcripts.filter((item) => item.score < 60).length;
    assert.ok(failed >= 2 && failed <= seed.transcripts.length / 5, '少數不及格');

    for (const [offeringId, scores] of Object.entries(seed.currentScores)) {
        assert.equal(catalog.offering(offeringId).gradeSubmitted, true, offeringId);
        const enrolled = enrolledIn(offeringId).map((item) => item.studentId).sort();
        assert.deepEqual(Object.keys(scores).sort(), enrolled, `${offeringId} 的成績名單應與已選名單一致`);
    }
    const submitted = seed.offerings.filter((item) => item.gradeSubmitted).map((item) => item.id);
    assert.deepEqual(submitted, Object.keys(seed.currentScores));
    assert.ok(submitted.length < seed.offerings.length, '部分開課尚未送出成績');
});

test('createInitialState 每次回傳全新的物件', () => {
    const a = seed.createInitialState();
    const b = seed.createInitialState();
    assert.deepEqual(a, b);
    a.enrollments[0].status = '退選';
    a.session.loggedIn = true;
    assert.equal(b.enrollments[0].status, '已選');
    assert.equal(seed.createInitialState().session.loggedIn, false);
});
