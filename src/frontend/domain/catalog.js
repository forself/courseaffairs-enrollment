/**
 * 參考資料的索引與不依賴狀態的規則（限修、擋修、年級、文字）。
 */
import * as seed from '../data/seed.js';
import { gradeChar, timeText } from './format.js';

const indexById = (list) => new Map(list.map((item) => [item.id, item]));

const maps = {
    department: indexById(seed.departments),
    instructor: indexById(seed.instructors),
    staff: indexById(seed.staff),
    classGroup: indexById(seed.classGroups),
    student: indexById(seed.students),
    course: indexById(seed.courses),
    room: indexById(seed.rooms),
    offering: indexById(seed.offerings),
    identity: indexById(seed.identities),
    phase: new Map(seed.phases.map((phase) => [phase.code, phase])),
    term: indexById(seed.terms),
};

export const catalog = {
    term: seed.term,
    terms: seed.terms,
    rules: seed.rules,
    phases: seed.phases,
    periods: seed.periods,
    departments: seed.departments,
    instructors: seed.instructors,
    classGroups: seed.classGroups,
    students: seed.students,
    courses: seed.courses,
    rooms: seed.rooms,
    offerings: seed.offerings,
    prerequisites: seed.prerequisites,
    transcripts: seed.transcripts,
    currentScores: seed.currentScores,
    identities: seed.identities,
    defaultIdentityId: seed.defaultIdentityId,

    department: (id) => maps.department.get(id) ?? null,
    instructor: (id) => maps.instructor.get(id) ?? null,
    staffMember: (id) => maps.staff.get(id) ?? null,
    classGroup: (id) => maps.classGroup.get(id) ?? null,
    student: (id) => maps.student.get(id) ?? null,
    course: (id) => maps.course.get(id) ?? null,
    room: (id) => maps.room.get(id) ?? null,
    offering: (id) => maps.offering.get(id) ?? null,
    identity: (id) => maps.identity.get(id) ?? null,
    phase: (code) => maps.phase.get(code) ?? null,
    termById: (id) => maps.term.get(id) ?? null,
};

/** 教師、學生或行政人員的姓名 */
export function personName(personId) {
    return (catalog.student(personId) ?? catalog.instructor(personId) ?? catalog.staffMember(personId))?.name ?? '';
}

/** 學生的班級、系所與年級 */
export function studentProfile(student) {
    const classGroup = catalog.classGroup(student.classGroupId);
    const department = catalog.department(classGroup.deptId);
    const grade = catalog.term.year - student.admissionYear + 1;
    return { classGroup, department, grade };
}

/** 限修條件的文字；無限制時為「—」。 */
export function restrictionText(offering) {
    const restriction = offering.restriction;
    if (!restriction) return '—';
    const parts = [];
    if (restriction.deptIds?.length) parts.push(`限${restriction.deptIds.map((id) => catalog.department(id).name).join('、')}`);
    if (restriction.minGrade) parts.push(`限${gradeChar(restriction.minGrade)}年級以上`);
    return parts.length ? parts.join('、') : '—';
}

/** 學生不符合開課的限修條件時回傳原因（可直接顯示），符合時回傳 null。 */
export function restrictionProblem(student, offering) {
    const restriction = offering.restriction;
    if (!restriction) return null;
    const course = catalog.course(offering.courseId);
    const { department, grade } = studentProfile(student);
    if (restriction.deptIds?.length && !restriction.deptIds.includes(department.id)) {
        const names = restriction.deptIds.map((id) => catalog.department(id).name).join('、');
        return `〈${course.name}〉限${names}學生修習，你的系所是${department.name}`;
    }
    if (restriction.minGrade && grade < restriction.minGrade) {
        return `〈${course.name}〉限${gradeChar(restriction.minGrade)}年級以上修習，你目前是${gradeChar(grade)}年級`;
    }
    return null;
}

/** 課程的先修條件 */
export function prerequisitesOf(courseId) {
    return catalog.prerequisites.filter((item) => item.courseId === courseId);
}

/** 先修條件的文字，例如「資料結構（及格）」；沒有時為「—」。 */
export function prerequisiteText(courseId) {
    const items = prerequisitesOf(courseId);
    if (!items.length) return '—';
    return items.map((item) => `${catalog.course(item.requiredCourseId).name}（${item.condition}）`).join('、');
}

/** 學生修某課程的最高成績；沒修過回傳 null。 */
export function bestPastScore(studentId, courseId) {
    const scores = catalog.transcripts
        .filter((record) => record.studentId === studentId && record.courseId === courseId && record.score !== null)
        .map((record) => record.score);
    return scores.length ? Math.max(...scores) : null;
}

/** 學生不符合先修條件（擋修）時回傳原因，符合時回傳 null。 */
export function prerequisiteProblem(student, course) {
    for (const item of prerequisitesOf(course.id)) {
        const required = catalog.course(item.requiredCourseId);
        const score = bestPastScore(student.id, required.id);
        if (score === null) {
            const need = item.condition === '及格' ? `須先修過〈${required.name}〉且成績及格` : `須先修過〈${required.name}〉`;
            return `〈${course.name}〉${need}，你尚未修過這門課`;
        }
        if (item.condition === '及格' && score < catalog.rules.passScore) {
            return `〈${course.name}〉須先修過〈${required.name}〉且成績及格，你的成績為 ${score} 分（未及格）`;
        }
    }
    return null;
}

/** 開課的上課時間文字 */
export const offeringTimeText = (offering) => timeText(offering.slots);

/** 百分制成績 → 等第 */
export function gradeLetter(score) {
    if (score === null || score === undefined) return '—';
    if (score >= 90) return 'A+';
    if (score >= 85) return 'A';
    if (score >= 80) return 'A-';
    if (score >= 77) return 'B+';
    if (score >= 73) return 'B';
    if (score >= 70) return 'B-';
    if (score >= 67) return 'C+';
    if (score >= 63) return 'C';
    if (score >= 60) return 'C-';
    return 'F';
}
