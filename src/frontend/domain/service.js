/**
 * 選課模組的領域服務（純 JavaScript，不碰 DOM）。
 *
 *   import { createService } from './domain/service.js';
 *   const service = createService({ storage: window.localStorage, namespace: 'default' });
 *
 * - 全部狀態存在 storage 的 `courseaffairs:<namespace>`，首次使用時由 seed 初始化，每次異動後寫回。
 * - 失敗一律丟 DomainError(code, message)；message 為可直接顯示的繁體中文。
 * - 回傳值都是可 JSON 序列化的純物件。
 *
 * 完整的 API 說明見 docs/domain-api.md。
 *
 * 實作結構：`queries`（唯讀）與 `commands`（會異動狀態）兩組函式；對外的每個方法都先由 storage 讀取最新狀態，
 * commands 執行成功後寫回並通知訂閱者。內部互相呼叫時直接用 queries／commands 裡的函式，不經過對外的包裝。
 */
import { DomainError } from './errors.js';
import {
    COURSE_TYPES,
    DECISION,
    ENROLLMENT_METHOD as METHOD,
    ENROLLMENT_STATUS as STATUS,
    MY_STATUS_TEXT,
    REQUEST_STATUS as RSTATUS,
    REQUEST_STATUS_CODE,
    REQUEST_TYPE_TEXT,
    ROLE_TEXT,
    STEP_ROLE,
    STEP_STATE_TEXT,
    WAITLIST_STATUS as WSTATUS,
} from './constants.js';
import {
    catalog,
    gradeLetter,
    offeringTimeText,
    personName,
    prerequisiteProblem,
    prerequisiteText,
    restrictionProblem,
    restrictionText,
    studentProfile,
} from './catalog.js';
import { averageText, dayChar, formatDate, formatDateTime, pad2, periodRangeText, slotLongText, slotsOverlap } from './format.js';
import { openStore } from './store.js';

export { DomainError, ERROR_CODES } from './errors.js';
export { createMemoryStorage } from './memory-storage.js';

const DEMO_USERNAME = 'admin';
const DEMO_PASSWORD = 'admin';

const GUEST = catalog.identity('guest');

const byCode = (a, b) => a.code.localeCompare(b.code);
const seqOf = (id) => Number(String(id).split('-')[1]);
const newestFirst = (timeKey) => (a, b) => b[timeKey].localeCompare(a[timeKey]) || seqOf(b.id) - seqOf(a.id);

/**
 * @param {{ storage: { getItem(key: string): string | null, setItem(key: string, value: string): void, removeItem(key: string): void },
 *           namespace?: string, now?: () => Date }} options
 */
export function createService({ storage, namespace = 'default', now = () => new Date() } = {}) {
    if (!storage || ['getItem', 'setItem', 'removeItem'].some((name) => typeof storage[name] !== 'function')) {
        throw new TypeError('createService 需要 storage（具備 getItem / setItem / removeItem 的物件）');
    }
    const store = openStore({ storage, namespace });
    const { rules } = catalog;

    /** 目前操作使用的狀態；每個對外方法開始時由 storage 重新讀取。 */
    let state = null;

    const nowIso = () => new Date(now()).toISOString();

    // -----------------------------------------------------------------------
    // 身分與權限
    // -----------------------------------------------------------------------

    function currentIdentity() {
        if (!state.session.loggedIn) return GUEST;
        return catalog.identity(state.session.identityId) ?? GUEST;
    }

    function identityLabel(identity) {
        if (identity.role === 'student') {
            const student = catalog.student(identity.personId);
            return `學生｜${student.name}（${studentProfile(student).classGroup.name}）`;
        }
        if (identity.role === 'instructor') {
            const instructor = catalog.instructor(identity.personId);
            const duties = [
                ...catalog.departments.filter((dept) => dept.chairId === instructor.id).map((dept) => `${dept.shortName}主任`),
                ...catalog.classGroups.filter((group) => group.advisorId === instructor.id).map((group) => `${group.name}導師`),
            ];
            const note = duties.length ? duties.join('、') : catalog.department(instructor.deptId).shortName;
            return `教師｜${instructor.name}（${note}）`;
        }
        if (identity.role === 'registrar') {
            const member = catalog.staffMember(identity.personId);
            return `教務處｜${member.name}（${member.unitShort}）`;
        }
        return '訪客';
    }

    function identityRow(identity) {
        return {
            id: identity.id,
            role: identity.role,
            roleText: ROLE_TEXT[identity.role],
            label: identityLabel(identity),
            personId: identity.personId,
            name: identity.personId ? personName(identity.personId) : '訪客',
        };
    }

    function requireLogin() {
        if (!state.session.loggedIn) throw new DomainError('NOT_LOGGED_IN', '請先登入系統');
    }

    /** 檢查目前身分的角色；roles 可為單一角色或陣列。回傳目前身分。 */
    function requireRole(roles, actionText) {
        requireLogin();
        const identity = currentIdentity();
        const allowed = Array.isArray(roles) ? roles : [roles];
        if (!allowed.includes(identity.role)) {
            const who = allowed.map((role) => ROLE_TEXT[role]).join('或');
            throw new DomainError('FORBIDDEN', `只有${who}身分可以${actionText}，目前身分是${ROLE_TEXT[identity.role]}`);
        }
        return identity;
    }

    function requireStudent(actionText) {
        return catalog.student(requireRole('student', actionText).personId);
    }

    /** 目前身分是學生時回傳學生資料，否則 null（用來計算「我的狀態」）。 */
    function viewerStudent() {
        const identity = currentIdentity();
        return identity.role === 'student' ? catalog.student(identity.personId) : null;
    }

    function requirePhase(code, actionText) {
        if (state.phase === code) return;
        const current = catalog.phase(state.phase);
        const needed = catalog.phase(code);
        throw new DomainError('PHASE_CLOSED', `目前選課階段為「${current.label}」，只有在「${needed.label}」階段才能${actionText}`);
    }

    // -----------------------------------------------------------------------
    // 查找
    // -----------------------------------------------------------------------

    function requireOffering(offeringId) {
        const offering = catalog.offering(offeringId);
        if (!offering) throw new DomainError('NOT_FOUND', `找不到開課資料（${offeringId}）`);
        return offering;
    }

    function requireRequest(requestId) {
        const request = state.requests.find((item) => item.id === requestId);
        if (!request) throw new DomainError('NOT_FOUND', `找不到申請（${requestId}）`);
        return request;
    }

    /** 授課教師本人或教務處才可使用的開課資料（修課名單、點名單、課程成績單）。 */
    function requireOfferingStaff(offeringId, actionText) {
        const identity = requireRole(['instructor', 'registrar'], actionText);
        const offering = requireOffering(offeringId);
        if (identity.role === 'instructor' && offering.instructorId !== identity.personId) {
            const course = catalog.course(offering.courseId);
            throw new DomainError('FORBIDDEN', `〈${course.name}〉的授課教師是${personName(offering.instructorId)}，只有授課教師本人或教務處可以${actionText}`);
        }
        return offering;
    }

    const courseOf = (offering) => catalog.course(offering.courseId);

    // -----------------------------------------------------------------------
    // 狀態上的計算
    // -----------------------------------------------------------------------

    function nextId(kind, prefix) {
        state.counters[kind] += 1;
        return `${prefix}-${String(state.counters[kind]).padStart(4, '0')}`;
    }

    /** 學生目前「已選」的選課紀錄 */
    function activeEnrollments(studentId) {
        return state.enrollments.filter((item) => item.studentId === studentId && item.status === STATUS.ENROLLED);
    }

    /** 開課目前「已選」的人數（含加簽，可能超過人數上限） */
    function enrolledCount(offeringId) {
        return state.enrollments.filter((item) => item.offeringId === offeringId && item.status === STATUS.ENROLLED).length;
    }

    /** 開課的候補名單（候補中），依登記順序 */
    function waitingList(offeringId) {
        return state.waitlist
            .filter((item) => item.offeringId === offeringId && item.status === WSTATUS.WAITING)
            .sort((a, b) => seqOf(a.id) - seqOf(b.id));
    }

    function waitlistPosition(entry) {
        return waitingList(entry.offeringId).findIndex((item) => item.id === entry.id) + 1;
    }

    /** 學分小計：狀態為已選的課程學分合計 */
    function creditTotal(studentId) {
        return activeEnrollments(studentId).reduce((sum, item) => sum + courseOf(catalog.offering(item.offeringId)).credits, 0);
    }

    function pendingRequests(type) {
        return state.requests.filter((item) => item.status === RSTATUS.PENDING && (!type || item.type === type));
    }

    function pendingWithdrawalOf(enrollmentId) {
        return pendingRequests('withdrawal').find((item) => item.enrollmentId === enrollmentId) ?? null;
    }

    /** 學生有審核中停修申請的課程學分合計（核准後就會扣掉，計算學分下限時要先扣除） */
    function pendingWithdrawalCredits(studentId, exceptEnrollmentId = null) {
        return pendingRequests('withdrawal')
            .filter((item) => item.studentId === studentId && item.enrollmentId !== exceptEnrollmentId)
            .reduce((sum, item) => sum + courseOf(catalog.offering(item.offeringId)).credits, 0);
    }

    function pendingOverrideOf(studentId, offeringId) {
        return pendingRequests('override').find((item) => item.studentId === studentId && item.offeringId === offeringId) ?? null;
    }

    /** 與學生已選課程的衝堂：回傳 { offering, slot }（已選課程與其重疊的時段）或 null */
    function findConflict(studentId, offering) {
        for (const enrollment of activeEnrollments(studentId)) {
            if (enrollment.offeringId === offering.id) continue;
            const other = catalog.offering(enrollment.offeringId);
            for (const otherSlot of other.slots) {
                if (offering.slots.some((slot) => slotsOverlap(otherSlot, slot))) return { offering: other, slot: otherSlot };
            }
        }
        return null;
    }

    function conflictMessage(conflict) {
        return `與已選課程〈${courseOf(conflict.offering).name}〉（${slotLongText(conflict.slot)}）衝堂`;
    }

    /** 學生在某開課上的紀錄：未退選的選課紀錄、候補中的紀錄、審核中的加簽申請 */
    function standingOf(studentId, offeringId) {
        return {
            enrollment: state.enrollments.find((item) => item.studentId === studentId && item.offeringId === offeringId && item.status !== STATUS.DROPPED) ?? null,
            waiting: state.waitlist.find((item) => item.studentId === studentId && item.offeringId === offeringId && item.status === WSTATUS.WAITING) ?? null,
            pendingOverride: pendingOverrideOf(studentId, offeringId),
        };
    }

    function notify(personId, title, message) {
        if (!personId) return;
        state.notifications.push({ id: nextId('notification', 'N'), personId, title, message, at: nowIso(), read: false });
    }

    function latestConfirmation(studentId) {
        const list = state.confirmations.filter((item) => item.studentId === studentId);
        return list.length ? list[list.length - 1] : null;
    }

    /** 選課有異動：把學生最近一次的選課確認標成需重新確認 */
    function markEnrollmentChanged(studentId) {
        const confirmation = latestConfirmation(studentId);
        if (confirmation) confirmation.stale = true;
    }

    function closeRequest(request, status) {
        request.status = status;
        request.closedAt = nowIso();
    }

    /**
     * 產生選課紀錄。若該生對同一開課還有審核中的加簽申請（例如先申請加簽、後來候補遞補成功），
     * 申請已無必要，自動撤回並通知授課教師。
     */
    function addEnrollment(studentId, offeringId, method) {
        const stamp = nowIso();
        const enrollment = { id: nextId('enrollment', 'E'), studentId, offeringId, method, status: STATUS.ENROLLED, createdAt: stamp, changedAt: stamp };
        state.enrollments.push(enrollment);
        markEnrollmentChanged(studentId);
        const pending = pendingOverrideOf(studentId, offeringId);
        if (pending) {
            closeRequest(pending, RSTATUS.WITHDRAWN);
            const offering = catalog.offering(offeringId);
            notify(offering.instructorId, '加簽申請已自動撤回', `${personName(studentId)}已選上〈${courseOf(offering).name}〉，加簽申請（${pending.id}）已自動撤回，無須審核。`);
        }
        return enrollment;
    }

    /** E-ENR-08 遞補：有名額時，依候補序找第一位仍符合條件（不衝堂、不超過學分上限）的學生；不符者略過並保留候補。 */
    function fillVacancies(offering) {
        const course = courseOf(offering);
        for (;;) {
            if (enrolledCount(offering.id) >= offering.capacity) return;
            const candidate = waitingList(offering.id).find((entry) =>
                !findConflict(entry.studentId, offering) && creditTotal(entry.studentId) + course.credits <= rules.creditMax);
            if (!candidate) return;
            candidate.status = WSTATUS.PROMOTED;
            candidate.changedAt = nowIso();
            addEnrollment(candidate.studentId, offering.id, METHOD.ADD);
            notify(candidate.studentId, '候補遞補成功', `〈${course.name}〉有名額釋出，你已由候補遞補選上，請至「我的選課」確認。`);
        }
    }

    /** 名額釋出（退選、停修）後，對所有還有候補的開課嘗試遞補。 */
    function fillAllVacancies() {
        for (const offering of catalog.offerings) {
            if (waitingList(offering.id).length) fillVacancies(offering);
        }
    }

    /** 事由／意見：去除頭尾空白並檢查長度 */
    function cleanText(value, label, { required }) {
        const text = String(value ?? '').trim();
        if (required && !text) throw new DomainError('INVALID_INPUT', `請填寫${label}`);
        if (text.length > rules.reasonMaxLength) {
            throw new DomainError('INVALID_INPUT', `${label}不可超過 ${rules.reasonMaxLength} 個字（目前 ${text.length} 個字）`);
        }
        return text;
    }

    // -----------------------------------------------------------------------
    // 列資料的組裝
    // -----------------------------------------------------------------------

    function studentClassText(student) {
        return studentProfile(student).classGroup.name;
    }

    function quotaText(offering) {
        return `${enrolledCount(offering.id)}/${offering.capacity}`;
    }

    /** OfferingRow */
    function offeringRow(offering, student = viewerStudent()) {
        const course = courseOf(offering);
        const department = catalog.department(course.deptId);
        const room = catalog.room(offering.roomId);
        const enrolled = enrolledCount(offering.id);
        const waitlisted = waitingList(offering.id).length;
        const isFull = enrolled >= offering.capacity;
        const inAddDrop = state.phase === 'addDrop';

        let myStatus = 'none';
        let standing = { enrollment: null, waiting: null, pendingOverride: null };
        let ineligibleReason = '';
        if (student) {
            standing = standingOf(student.id, offering.id);
            if (standing.enrollment?.status === STATUS.ENROLLED) myStatus = 'enrolled';
            else if (standing.enrollment?.status === STATUS.WITHDRAWN) myStatus = 'withdrawn';
            else if (standing.pendingOverride) myStatus = 'overridePending';
            else if (standing.waiting) myStatus = 'waitlisted';
            ineligibleReason = restrictionProblem(student, offering) ?? prerequisiteProblem(student, course) ?? '';
        }
        const restricted = Boolean(ineligibleReason);
        const canEnroll = Boolean(student) && inAddDrop && myStatus === 'none' && !restricted;
        const canOverride = Boolean(student) && inAddDrop && (myStatus === 'none' || myStatus === 'waitlisted') && (isFull || restricted);
        const canCancelWaitlist = Boolean(student) && Boolean(standing.waiting);

        return {
            id: offering.id,
            code: offering.code,
            courseCode: course.id,
            courseName: course.name,
            credits: course.credits,
            courseType: course.type,
            deptId: department.id,
            deptName: department.name,
            instructorId: offering.instructorId,
            instructorName: personName(offering.instructorId),
            timeText: offeringTimeText(offering),
            roomName: room.name,
            accessibleText: room.accessible ? '是' : '否',
            capacity: offering.capacity,
            enrolled,
            remaining: Math.max(0, offering.capacity - enrolled),
            waitlisted,
            isFull,
            restrictionText: restrictionText(offering),
            quotaText: `${enrolled}/${offering.capacity}`,
            myStatus,
            myStatusText: MY_STATUS_TEXT[myStatus],
            myEnrollmentId: standing.enrollment?.id ?? null,
            myWaitlistId: standing.waiting?.id ?? null,
            myWaitlistPosition: standing.waiting ? waitlistPosition(standing.waiting) : null,
            myRequestId: standing.pendingOverride?.id ?? null,
            restricted,
            ineligibleReason,
            canEnroll,
            canOverride,
            canCancelWaitlist,
            hideEnroll: !canEnroll,
            hideOverride: !canOverride,
            hideCancelWaitlist: !canCancelWaitlist,
        };
    }

    function offeringDetail(offering) {
        const course = courseOf(offering);
        const room = catalog.room(offering.roomId);
        return {
            ...offeringRow(offering),
            serial: offering.serial,
            courseNameEn: course.nameEn,
            hoursPerWeek: course.hoursPerWeek,
            language: offering.language,
            division: offering.division,
            minEnroll: offering.minEnroll,
            statusText: offering.status,
            prerequisiteText: prerequisiteText(course.id),
            classText: offering.classGroupId ? catalog.classGroup(offering.classGroupId).name : '—',
            building: room.building,
            roomCapacity: room.capacity,
            syllabus: { ...offering.syllabus },
        };
    }

    /** EnrollmentRow */
    function enrollmentRow(enrollment) {
        const offering = catalog.offering(enrollment.offeringId);
        const course = courseOf(offering);
        const isEnrolled = enrollment.status === STATUS.ENROLLED;
        const pendingWithdrawal = isEnrolled ? pendingWithdrawalOf(enrollment.id) : null;
        const canDrop = isEnrolled && state.phase === 'addDrop' && !pendingWithdrawal;
        const canWithdraw = isEnrolled && state.phase === 'withdrawal' && !pendingWithdrawal;
        return {
            id: enrollment.id,
            offeringId: offering.id,
            code: offering.code,
            courseCode: course.id,
            courseName: course.name,
            credits: course.credits,
            courseType: course.type,
            instructorName: personName(offering.instructorId),
            timeText: offeringTimeText(offering),
            roomName: catalog.room(offering.roomId).name,
            methodText: enrollment.method,
            statusText: enrollment.status,
            noteText: pendingWithdrawal ? '停修審核中' : '',
            pendingWithdrawalRequestId: pendingWithdrawal?.id ?? null,
            changedAtText: formatDateTime(enrollment.changedAt),
            canDrop,
            canWithdraw,
            hideDrop: !canDrop,
            hideWithdraw: !canWithdraw,
        };
    }

    function currentStep(request) {
        if (request.status !== RSTATUS.PENDING) return null;
        return request.steps.find((step) => step.result === null) ?? null;
    }

    function stepState(request, step) {
        if (step.result === DECISION.APPROVE) return 'approved';
        if (step.result === DECISION.RETURN) return 'returned';
        if (request.status !== RSTATUS.PENDING) return 'cancelled';
        return currentStep(request)?.seq === step.seq ? 'current' : 'pending';
    }

    /** RequestRow */
    function requestRow(request) {
        const identity = currentIdentity();
        const student = catalog.student(request.studentId);
        const offering = catalog.offering(request.offeringId);
        const course = courseOf(offering);
        const step = currentStep(request);
        const lastReviewed = [...request.steps].reverse().find((item) => item.result !== null) ?? null;
        const canWithdrawRequest = identity.role === 'student' && identity.personId === request.studentId && request.status === RSTATUS.PENDING;
        return {
            id: request.id,
            type: request.type,
            typeText: REQUEST_TYPE_TEXT[request.type],
            studentId: student.id,
            studentName: student.name,
            studentClassText: studentClassText(student),
            offeringId: offering.id,
            enrollmentId: request.enrollmentId,
            code: offering.code,
            courseName: course.name,
            credits: course.credits,
            instructorName: personName(offering.instructorId),
            reason: request.reason,
            status: request.status,
            statusCode: REQUEST_STATUS_CODE[request.status],
            createdAtText: formatDateTime(request.createdAt),
            closedAtText: request.closedAt ? formatDateTime(request.closedAt) : '',
            currentStepText: step ? `${step.role}審核中` : '—',
            currentAssigneeName: step ? personName(step.assigneeId) : '',
            lastCommentText: lastReviewed?.comment ?? '',
            quotaText: quotaText(offering),
            approvedOverrides: state.requests.filter((item) => item.type === 'override' && item.offeringId === offering.id && item.status === RSTATUS.APPROVED).length,
            canWithdrawRequest,
            hideWithdrawRequest: !canWithdrawRequest,
        };
    }

    function requestDetail(request) {
        const course = courseOf(catalog.offering(request.offeringId));
        const total = creditTotal(request.studentId);
        const pending = request.status === RSTATUS.PENDING;
        return {
            ...requestRow(request),
            steps: request.steps.map((step) => {
                const stateCode = stepState(request, step);
                return {
                    seq: step.seq,
                    role: step.role,
                    title: `${step.role}審核`,
                    assigneeId: step.assigneeId,
                    assigneeName: personName(step.assigneeId),
                    result: step.result,
                    comment: step.comment,
                    at: step.at,
                    atText: step.at ? formatDateTime(step.at) : '',
                    state: stateCode,
                    stateText: STEP_STATE_TEXT[stateCode],
                };
            }),
            studentCreditTotal: total,
            creditAfterWithdrawal: request.type === 'withdrawal' && pending ? total - course.credits : total,
            creditAfterApproval: !pending ? total : request.type === 'withdrawal' ? total - course.credits : total + course.credits,
        };
    }

    function canViewRequest(identity, request) {
        if (identity.role === 'registrar') return true;
        if (identity.role === 'student') return identity.personId === request.studentId;
        if (identity.role === 'instructor') {
            return request.steps.some((step) => step.assigneeId === identity.personId)
                || catalog.offering(request.offeringId).instructorId === identity.personId;
        }
        return false;
    }

    /** 一門開課的每個連續時段各一筆（課表用） */
    function timetableItems(offering) {
        const course = courseOf(offering);
        return offering.slots.map((slot) => ({
            offeringId: offering.id,
            code: offering.code,
            courseName: course.name,
            roomName: catalog.room(offering.roomId).name,
            instructorName: personName(offering.instructorId),
            day: slot.day,
            dayText: dayChar(slot.day),
            periodStart: slot.periodStart,
            periodEnd: slot.periodEnd,
        }));
    }

    /** 課表的主人（學生或教師）與其開課清單 */
    function timetableOwner(actionText) {
        const identity = requireRole(['student', 'instructor'], actionText);
        if (identity.role === 'student') {
            const student = catalog.student(identity.personId);
            const offerings = activeEnrollments(student.id).map((item) => catalog.offering(item.offeringId));
            return { identity, student, instructor: null, offerings: offerings.sort(byCode) };
        }
        const instructor = catalog.instructor(identity.personId);
        const offerings = catalog.offerings.filter((item) => item.instructorId === instructor.id);
        return { identity, student: null, instructor, offerings: [...offerings].sort(byCode) };
    }

    const sortTimetable = (items) => items.sort((a, b) => a.day - b.day || a.periodStart - b.periodStart || a.code.localeCompare(b.code));

    // ---- 成績 --------------------------------------------------------------

    function scoreCells(score) {
        if (score === null || score === undefined) return { score: null, scoreText: '未送出', gradeText: '—', resultText: '—' };
        return { score, scoreText: String(score), gradeText: gradeLetter(score), resultText: score >= rules.passScore ? '及格' : '不及格' };
    }

    /** 本學期某生在某開課的成績；未送出為 null */
    function currentScore(studentId, offeringId) {
        return catalog.currentScores[offeringId]?.[studentId] ?? null;
    }

    function transcriptTerm(termLabel, rows) {
        let attempted = 0;
        let earned = 0;
        let weightedSum = 0;
        let gradedCredits = 0;
        for (const row of rows) {
            if (row.resultText === '停修') continue;
            attempted += row.credits;
            if (row.score === null) continue;
            gradedCredits += row.credits;
            weightedSum += row.score * row.credits;
            if (row.score >= rules.passScore) earned += row.credits;
        }
        return {
            term: { termLabel, rows, creditsAttempted: attempted, creditsEarned: earned, averageText: averageText(weightedSum, gradedCredits) },
            weightedSum,
            gradedCredits,
        };
    }

    function buildTranscript(student) {
        const { classGroup, department } = studentProfile(student);
        const sections = [];

        // 過去的學年期（seed 的歷年成績）
        for (const termInfo of catalog.terms.filter((item) => item.id !== catalog.term.id)) {
            const rows = catalog.transcripts
                .filter((record) => record.studentId === student.id && record.termId === termInfo.id)
                .map((record) => {
                    const course = catalog.course(record.courseId);
                    return { courseCode: course.id, courseName: course.name, courseType: course.type, credits: course.credits, ...scoreCells(record.score) };
                })
                .sort((a, b) => a.courseCode.localeCompare(b.courseCode));
            if (rows.length) sections.push(transcriptTerm(termInfo.label, rows));
        }

        // 本學期：已選（有成績或未送出）與停修
        const currentRows = state.enrollments
            .filter((item) => item.studentId === student.id && item.status !== STATUS.DROPPED)
            .map((item) => {
                const offering = catalog.offering(item.offeringId);
                const course = courseOf(offering);
                const base = { courseCode: course.id, courseName: course.name, courseType: course.type, credits: course.credits };
                if (item.status === STATUS.WITHDRAWN) return { ...base, score: null, scoreText: '—', gradeText: '—', resultText: '停修' };
                return { ...base, ...scoreCells(currentScore(student.id, offering.id)) };
            })
            .sort((a, b) => a.courseCode.localeCompare(b.courseCode));
        if (currentRows.length) sections.push(transcriptTerm(catalog.term.label, currentRows));

        return {
            student: {
                id: student.id,
                name: student.name,
                classText: classGroup.name,
                deptName: department.name,
                entryYear: student.admissionYear,
            },
            terms: sections.map((section) => section.term),
            totalCreditsEarned: sections.reduce((sum, section) => sum + section.term.creditsEarned, 0),
            overallAverageText: averageText(
                sections.reduce((sum, section) => sum + section.weightedSum, 0),
                sections.reduce((sum, section) => sum + section.gradedCredits, 0),
            ),
            generatedAtText: formatDateTime(now()),
        };
    }

    /** 整學期的上課場次：依學年期開始日、週數與開課時段推算（E-ATT-01），依日期排序 */
    function sessionsOf(offering) {
        const [year, month, day] = catalog.term.startDate.split('-').map(Number);
        const slots = [...offering.slots].sort((a, b) => a.day - b.day || a.periodStart - b.periodStart);
        const sessions = [];
        for (let week = 0; week < catalog.term.weeks; week += 1) {
            for (const slot of slots) {
                const date = new Date(year, month - 1, day + week * 7 + (slot.day - 1));
                sessions.push({
                    no: sessions.length + 1,
                    week: week + 1,
                    date: `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`,
                    dateText: `${pad2(date.getMonth() + 1)}/${pad2(date.getDate())}`,
                    weekdayText: dayChar(slot.day),
                    periodText: periodRangeText(slot.periodStart, slot.periodEnd),
                });
            }
        }
        return sessions;
    }

    function termRow() {
        const [year, month, day] = catalog.term.startDate.split('-').map(Number);
        const start = new Date(year, month - 1, day);
        const end = new Date(year, month - 1, day + catalog.term.weeks * 7 - 1);
        return {
            id: catalog.term.id,
            label: catalog.term.label,
            startDate: catalog.term.startDate,
            endDate: `${end.getFullYear()}-${pad2(end.getMonth() + 1)}-${pad2(end.getDate())}`,
            startDateText: formatDate(start),
            endDateText: formatDate(end),
            weeks: catalog.term.weeks,
        };
    }

    // -----------------------------------------------------------------------
    // 唯讀操作
    // -----------------------------------------------------------------------

    const queries = {
        isLoggedIn() {
            return state.session.loggedIn;
        },

        listIdentities() {
            return catalog.identities.map(identityRow);
        },

        getIdentity() {
            return identityRow(currentIdentity());
        },

        getTerm() {
            return termRow();
        },

        getPhase() {
            const phase = catalog.phase(state.phase);
            return { code: phase.code, label: phase.label, description: phase.description };
        },

        listPhases() {
            return catalog.phases.map((phase) => ({ code: phase.code, label: phase.label, description: phase.description, current: phase.code === state.phase }));
        },

        getRules() {
            return { creditMin: rules.creditMin, creditMax: rules.creditMax, passScore: rules.passScore, reasonMaxLength: rules.reasonMaxLength };
        },

        listDepartments() {
            return catalog.departments.map((dept) => ({ id: dept.id, name: dept.name }));
        },

        listPeriods() {
            return catalog.periods.map((period) => ({ ...period }));
        },

        listCourseTypes() {
            return [...COURSE_TYPES];
        },

        // ---- 開課 ----------------------------------------------------------

        searchOfferings(filters) {
            const { keyword, deptId, courseType, day, onlyAvailable } = filters ?? {};
            const text = String(keyword ?? '').trim().toLowerCase();
            const dayNo = Number(day);
            const student = viewerStudent();
            return catalog.offerings
                .filter((offering) => offering.status === '公告')
                .filter((offering) => {
                    const course = courseOf(offering);
                    if (text) {
                        const haystack = [course.name, course.nameEn, course.id, offering.code, personName(offering.instructorId)];
                        if (!haystack.some((value) => value.toLowerCase().includes(text))) return false;
                    }
                    if (deptId && course.deptId !== deptId) return false;
                    if (courseType && course.type !== courseType) return false;
                    if (dayNo >= 1 && dayNo <= 7 && !offering.slots.some((slot) => slot.day === dayNo)) return false;
                    if (onlyAvailable && enrolledCount(offering.id) >= offering.capacity) return false;
                    return true;
                })
                .sort(byCode)
                .map((offering) => offeringRow(offering, student));
        },

        getOffering(offeringId) {
            return offeringDetail(requireOffering(offeringId));
        },

        // ---- 學生 ----------------------------------------------------------

        getMyEnrollments() {
            const student = requireStudent('查詢個人選課清單');
            const rows = state.enrollments
                .filter((item) => item.studentId === student.id && item.status !== STATUS.DROPPED)
                .map(enrollmentRow)
                .sort(byCode);
            const confirmation = latestConfirmation(student.id);
            const needsReconfirm = Boolean(confirmation?.stale);
            return {
                rows,
                creditTotal: creditTotal(student.id),
                courseCount: activeEnrollments(student.id).length,
                confirmed: Boolean(confirmation),
                confirmedAtText: confirmation ? formatDateTime(confirmation.at) : '尚未確認',
                confirmedCreditTotal: confirmation ? confirmation.creditTotal : null,
                needsReconfirm,
                confirmStatusText: !confirmation ? '尚未確認' : needsReconfirm ? '選課有異動，請重新確認' : '已確認',
                creditMin: rules.creditMin,
                creditMax: rules.creditMax,
            };
        },

        getMyWaitlist() {
            const student = requireStudent('查詢候補紀錄');
            return state.waitlist
                .filter((item) => item.studentId === student.id && item.status === WSTATUS.WAITING)
                .map((item) => {
                    const offering = catalog.offering(item.offeringId);
                    const course = courseOf(offering);
                    return {
                        id: item.id,
                        offeringId: offering.id,
                        code: offering.code,
                        courseName: course.name,
                        credits: course.credits,
                        instructorName: personName(offering.instructorId),
                        timeText: offeringTimeText(offering),
                        position: waitlistPosition(item),
                        quotaText: quotaText(offering),
                        createdAtText: formatDateTime(item.createdAt),
                    };
                })
                .sort(byCode);
        },

        getMyRequests() {
            const student = requireStudent('查詢申請紀錄');
            return state.requests
                .filter((item) => item.studentId === student.id)
                .sort(newestFirst('createdAt'))
                .map(requestRow);
        },

        /** 學生：已選課程的上課時段；教師：授課時段 */
        getMyTimetable() {
            const owner = timetableOwner('查詢個人課表');
            return sortTimetable(owner.offerings.flatMap(timetableItems));
        },

        getTimetableReport() {
            const owner = timetableOwner('列印課表');
            const isStudent = Boolean(owner.student);
            const ownerText = isStudent
                ? `${owner.student.id} ${owner.student.name}｜${studentClassText(owner.student)}`
                : `${owner.instructor.id} ${owner.instructor.name}｜${catalog.department(owner.instructor.deptId).name}`;
            return {
                title: isStudent ? '學生個人課表' : '教師授課課表',
                termLabel: catalog.term.label,
                ownerText,
                creditTotal: isStudent
                    ? creditTotal(owner.student.id)
                    : owner.offerings.reduce((sum, offering) => sum + courseOf(offering).hoursPerWeek, 0),
                totalLabel: isStudent ? '學分小計' : '授課時數',
                items: sortTimetable(owner.offerings.flatMap(timetableItems)),
                rows: owner.offerings.map((offering) => {
                    const course = courseOf(offering);
                    return {
                        offeringId: offering.id,
                        code: offering.code,
                        courseName: course.name,
                        courseType: course.type,
                        credits: course.credits,
                        hoursPerWeek: course.hoursPerWeek,
                        instructorName: personName(offering.instructorId),
                        timeText: offeringTimeText(offering),
                        roomName: catalog.room(offering.roomId).name,
                    };
                }),
                generatedAtText: formatDateTime(now()),
            };
        },

        getMyTranscript() {
            return buildTranscript(requireStudent('查詢個人成績單'));
        },

        // ---- 申請與審核 ----------------------------------------------------

        getRequest(requestId) {
            requireLogin();
            const identity = currentIdentity();
            const request = requireRequest(requestId);
            if (!canViewRequest(identity, request)) {
                throw new DomainError('FORBIDDEN', `你不是申請 ${request.id} 的申請人或審核人，無法查看`);
            }
            return requestDetail(request);
        },

        listPendingReviews() {
            const identity = requireRole('instructor', '查詢待審核的申請');
            return pendingRequests()
                .filter((request) => currentStep(request)?.assigneeId === identity.personId)
                .sort(newestFirst('createdAt'))
                .map((request) => ({ ...requestRow(request), myStepRole: currentStep(request).role }));
        },

        /** 補充：目前教師審核過（核准或退回）的申請，新到舊 */
        listReviewedRequests() {
            const identity = requireRole('instructor', '查詢已審核的申請');
            return state.requests
                .filter((request) => request.steps.some((step) => step.assigneeId === identity.personId && step.result !== null))
                .sort(newestFirst('createdAt'))
                .map((request) => {
                    const mine = request.steps.filter((step) => step.assigneeId === identity.personId && step.result !== null);
                    const last = mine[mine.length - 1];
                    return { ...requestRow(request), myStepRole: last.role, myResult: last.result, myReviewedAtText: formatDateTime(last.at) };
                });
        },

        /** 補充：教務處查詢全部申請，新到舊 */
        listAllRequests() {
            requireRole('registrar', '查詢全部申請');
            return [...state.requests].sort(newestFirst('createdAt')).map(requestRow);
        },

        listMyOfferings() {
            const identity = requireRole('instructor', '查詢授課的開課');
            return catalog.offerings
                .filter((offering) => offering.instructorId === identity.personId)
                .sort(byCode)
                .map((offering) => ({
                    ...offeringRow(offering, null),
                    pendingOverrides: pendingRequests('override').filter((item) => item.offeringId === offering.id).length,
                    withdrawnCount: state.enrollments.filter((item) => item.offeringId === offering.id && item.status === STATUS.WITHDRAWN).length,
                }));
        },

        getRoster(offeringId) {
            const offering = requireOfferingStaff(offeringId, '查詢修課名單');
            const rows = state.enrollments
                .filter((item) => item.offeringId === offering.id && item.status !== STATUS.DROPPED)
                .sort((a, b) => a.studentId.localeCompare(b.studentId))
                .map((item, index) => {
                    const student = catalog.student(item.studentId);
                    return {
                        seq: index + 1,
                        enrollmentId: item.id,
                        studentId: student.id,
                        studentName: student.name,
                        classText: studentClassText(student),
                        methodText: item.method,
                        statusText: item.status,
                        withdrawn: item.status === STATUS.WITHDRAWN,
                        changedAtText: formatDateTime(item.changedAt),
                    };
                });
            return {
                offering: offeringRow(offering, null),
                rows,
                enrolledCount: rows.filter((row) => !row.withdrawn).length,
                withdrawnCount: rows.filter((row) => row.withdrawn).length,
            };
        },

        /** 點名單：整學期的上課場次與狀態為已選的學生 */
        getRollSheet(offeringId) {
            const offering = requireOfferingStaff(offeringId, '列印點名單');
            const rows = state.enrollments
                .filter((item) => item.offeringId === offering.id && item.status === STATUS.ENROLLED)
                .sort((a, b) => a.studentId.localeCompare(b.studentId))
                .map((item, index) => {
                    const student = catalog.student(item.studentId);
                    return { seq: index + 1, studentId: student.id, studentName: student.name, classText: studentClassText(student), statusText: item.status };
                });
            return {
                offering: offeringRow(offering, null),
                termLabel: catalog.term.label,
                sessions: sessionsOf(offering),
                rows,
                studentCount: rows.length,
                generatedAtText: formatDateTime(now()),
            };
        },

        /** 課程成績單：已選者的成績（未送出為「未送出」）；停修者列出並標示，不計入統計 */
        getGradeSheet(offeringId) {
            const offering = requireOfferingStaff(offeringId, '查詢課程成績單');
            let sum = 0;
            let passCount = 0;
            let failCount = 0;
            let pendingCount = 0;
            let withdrawnCount = 0;
            const rows = state.enrollments
                .filter((item) => item.offeringId === offering.id && item.status !== STATUS.DROPPED)
                .sort((a, b) => a.studentId.localeCompare(b.studentId))
                .map((item, index) => {
                    const student = catalog.student(item.studentId);
                    const base = { seq: index + 1, studentId: student.id, studentName: student.name, classText: studentClassText(student) };
                    if (item.status === STATUS.WITHDRAWN) {
                        withdrawnCount += 1;
                        return { ...base, score: null, scoreText: '—', gradeText: '—', resultText: '停修' };
                    }
                    const cells = scoreCells(currentScore(student.id, offering.id));
                    if (cells.score === null) pendingCount += 1;
                    else {
                        sum += cells.score;
                        if (cells.score >= rules.passScore) passCount += 1;
                        else failCount += 1;
                    }
                    return { ...base, ...cells };
                });
            return {
                offering: offeringRow(offering, null),
                termLabel: catalog.term.label,
                rows,
                averageText: averageText(sum, passCount + failCount),
                passCount,
                failCount,
                pendingCount,
                withdrawnCount,
                generatedAtText: formatDateTime(now()),
            };
        },

        /** 學生清單（教務處與教師）；canViewTranscript 表示目前身分可否看該生成績單 */
        listStudents() {
            const identity = requireRole(['registrar', 'instructor'], '查詢學生清單');
            return catalog.students.map((student) => {
                const { classGroup, department } = studentProfile(student);
                const canViewTranscript = identity.role === 'registrar' || classGroup.advisorId === identity.personId;
                return {
                    id: student.id,
                    name: student.name,
                    classText: classGroup.name,
                    deptName: department.name,
                    advisorName: personName(classGroup.advisorId),
                    canViewTranscript,
                    hideViewTranscript: !canViewTranscript,
                };
            });
        },

        /** 成績單：教務處，或該生的導師 */
        getTranscript(studentId) {
            const identity = requireRole(['registrar', 'instructor'], '查詢學生成績單');
            const student = catalog.student(studentId);
            if (!student) throw new DomainError('NOT_FOUND', `找不到學生（${studentId}）`);
            const { classGroup } = studentProfile(student);
            if (identity.role === 'instructor' && classGroup.advisorId !== identity.personId) {
                throw new DomainError('FORBIDDEN', `${student.name}（${classGroup.name}）的導師是${personName(classGroup.advisorId)}，只有導師或教務處可以查詢該生成績單`);
            }
            return buildTranscript(student);
        },

        // ---- 教務處 --------------------------------------------------------

        getStatistics() {
            requireRole('registrar', '查詢選課統計');
            const rows = [...catalog.offerings].sort(byCode).map((offering) => {
                const course = courseOf(offering);
                const enrolled = enrolledCount(offering.id);
                const isFull = enrolled >= offering.capacity;
                const belowMin = enrolled < offering.minEnroll;
                return {
                    id: offering.id,
                    code: offering.code,
                    courseName: course.name,
                    deptName: catalog.department(course.deptId).name,
                    instructorName: personName(offering.instructorId),
                    capacity: offering.capacity,
                    minEnroll: offering.minEnroll,
                    enrolled,
                    waitlisted: waitingList(offering.id).length,
                    pendingOverrides: pendingRequests('override').filter((item) => item.offeringId === offering.id).length,
                    isFull,
                    belowMin,
                    fullText: isFull ? '是' : '否',
                    belowMinText: belowMin ? '是' : '否',
                    statusText: isFull ? '額滿' : belowMin ? '未達開課人數' : '正常',
                };
            });
            return {
                summary: {
                    offeringCount: rows.length,
                    enrollmentCount: rows.reduce((sum, row) => sum + row.enrolled, 0),
                    waitlistCount: rows.reduce((sum, row) => sum + row.waitlisted, 0),
                    fullCount: rows.filter((row) => row.isFull).length,
                    belowMinCount: rows.filter((row) => row.belowMin).length,
                    pendingRequestCount: pendingRequests().length,
                },
                rows,
            };
        },

        // ---- 通知 ----------------------------------------------------------

        listNotifications() {
            const personId = currentIdentity().personId;
            if (!personId) return [];
            return state.notifications
                .filter((item) => item.personId === personId)
                .sort(newestFirst('at'))
                .map((item) => ({ id: item.id, title: item.title, message: item.message, timeText: formatDateTime(item.at), read: item.read }));
        },

        unreadCount() {
            const personId = currentIdentity().personId;
            if (!personId) return 0;
            return state.notifications.filter((item) => item.personId === personId && !item.read).length;
        },
    };

    // -----------------------------------------------------------------------
    // 會異動狀態的操作
    // -----------------------------------------------------------------------

    const commands = {
        // ---- 工作階段 ------------------------------------------------------

        /** E-SYS-01 登入：示範帳號密碼都是 admin；登入後預設身分為第一位學生 */
        login(username, password) {
            if (username !== DEMO_USERNAME || password !== DEMO_PASSWORD) {
                throw new DomainError('AUTH_FAILED', '帳號或密碼錯誤');
            }
            state.session = { loggedIn: true, identityId: catalog.defaultIdentityId };
            return identityRow(currentIdentity());
        },

        /** E-SYS-02 登出 */
        logout() {
            state.session = { loggedIn: false, identityId: null };
        },

        setIdentity(identityId) {
            requireLogin();
            const identity = catalog.identity(identityId);
            if (!identity) throw new DomainError('NOT_FOUND', `找不到示範身分（${identityId}）`);
            state.session.identityId = identity.id;
            return identityRow(identity);
        },

        /** E-ENR-03／12 開放、關閉選課階段（教務處手動切換） */
        setPhase(code) {
            requireRole('registrar', '切換選課階段');
            const phase = catalog.phase(code);
            if (!phase) throw new DomainError('INVALID_INPUT', `沒有這個選課階段（${code}）`);
            state.phase = phase.code;
            return { code: phase.code, label: phase.label, description: phase.description, message: `選課階段已切換為「${phase.label}」` };
        },

        /** 重置示範資料：清掉狀態並由 seed 重新初始化，保留登入與目前身分 */
        resetDemo() {
            state = store.reset(state.session);
        },

        // ---- 學生 ----------------------------------------------------------

        /** E-ENR-06 加選：名額已滿時轉為候補 */
        enroll(offeringId) {
            const student = requireStudent('加選課程');
            const offering = requireOffering(offeringId);
            const course = courseOf(offering);
            requirePhase('addDrop', '加選');

            const standing = standingOf(student.id, offering.id);
            if (standing.enrollment?.status === STATUS.ENROLLED) throw new DomainError('ALREADY_ENROLLED', `你已選〈${course.name}〉，不需重複加選`);
            if (standing.enrollment?.status === STATUS.WITHDRAWN) throw new DomainError('ALREADY_ENROLLED', `你已停修〈${course.name}〉，本學期不能再加選`);
            if (standing.waiting) {
                throw new DomainError('ALREADY_WAITLISTED', `你已在〈${course.name}〉的候補名單中（候補第 ${waitlistPosition(standing.waiting)} 位）`);
            }

            const restriction = restrictionProblem(student, offering);
            if (restriction) throw new DomainError('RESTRICTED', `不符限修條件：${restriction}`);
            const prerequisite = prerequisiteProblem(student, course);
            if (prerequisite) throw new DomainError('PREREQUISITE', `擋修：${prerequisite}`);
            const conflict = findConflict(student.id, offering);
            if (conflict) throw new DomainError('TIME_CONFLICT', conflictMessage(conflict));
            const total = creditTotal(student.id);
            if (total + course.credits > rules.creditMax) {
                throw new DomainError('CREDIT_MAX', `加選〈${course.name}〉（${course.credits} 學分）後共 ${total + course.credits} 學分，超過學分上限 ${rules.creditMax} 學分`);
            }

            if (enrolledCount(offering.id) < offering.capacity) {
                addEnrollment(student.id, offering.id, METHOD.ADD);
                return { result: 'enrolled', message: `已加選〈${course.name}〉，目前共 ${creditTotal(student.id)} 學分` };
            }
            const stamp = nowIso();
            const entry = { id: nextId('waitlist', 'W'), studentId: student.id, offeringId: offering.id, status: WSTATUS.WAITING, createdAt: stamp, changedAt: stamp };
            state.waitlist.push(entry);
            const position = waitlistPosition(entry);
            return {
                result: 'waitlisted',
                position,
                waitlistId: entry.id,
                message: `〈${course.name}〉名額已滿，已為你登記候補，目前為候補第 ${position} 位`,
            };
        },

        /** E-ENR-07 退選：退選後不得低於學分下限；名額釋出後觸發遞補 */
        drop(enrollmentId) {
            const student = requireStudent('退選課程');
            const enrollment = state.enrollments.find((item) => item.id === enrollmentId);
            if (!enrollment) throw new DomainError('NOT_FOUND', `找不到選課紀錄（${enrollmentId}）`);
            if (enrollment.studentId !== student.id) throw new DomainError('FORBIDDEN', '這不是你的選課紀錄，無法退選');
            const course = courseOf(catalog.offering(enrollment.offeringId));
            requirePhase('addDrop', '退選');
            if (enrollment.status !== STATUS.ENROLLED) throw new DomainError('INVALID_STATE', `〈${course.name}〉目前狀態為「${enrollment.status}」，無法退選`);
            if (pendingWithdrawalOf(enrollment.id)) throw new DomainError('INVALID_STATE', `〈${course.name}〉有審核中的停修申請，請先撤回申請再退選`);
            const after = creditTotal(student.id) - pendingWithdrawalCredits(student.id) - course.credits;
            if (after < rules.creditMin) {
                throw new DomainError('CREDIT_MIN', `退選〈${course.name}〉（${course.credits} 學分）後只剩 ${after} 學分，低於學分下限 ${rules.creditMin} 學分，無法退選`);
            }
            enrollment.status = STATUS.DROPPED;
            enrollment.changedAt = nowIso();
            markEnrollmentChanged(student.id);
            fillAllVacancies();
            return { message: `已退選〈${course.name}〉，目前共 ${creditTotal(student.id)} 學分` };
        },

        /** E-ENR-09 取消候補 */
        cancelWaitlist(waitlistId) {
            const student = requireStudent('取消候補');
            const entry = state.waitlist.find((item) => item.id === waitlistId);
            if (!entry) throw new DomainError('NOT_FOUND', `找不到候補紀錄（${waitlistId}）`);
            if (entry.studentId !== student.id) throw new DomainError('FORBIDDEN', '這不是你的候補紀錄，無法取消');
            const course = courseOf(catalog.offering(entry.offeringId));
            if (entry.status !== WSTATUS.WAITING) throw new DomainError('INVALID_STATE', `〈${course.name}〉的候補紀錄目前為「${entry.status}」，無法取消`);
            entry.status = WSTATUS.CANCELLED;
            entry.changedAt = nowIso();
            return { message: `已取消〈${course.name}〉的候補` };
        },

        /** E-ENR-10 申請加簽：額滿或有限制（限修、擋修不符）時才可申請；一關，由授課教師審核 */
        requestOverride(offeringId, reason) {
            const student = requireStudent('申請加簽');
            const offering = requireOffering(offeringId);
            const course = courseOf(offering);
            requirePhase('addDrop', '申請加簽');

            const standing = standingOf(student.id, offering.id);
            if (standing.enrollment?.status === STATUS.ENROLLED) throw new DomainError('ALREADY_ENROLLED', `你已選〈${course.name}〉，不需申請加簽`);
            if (standing.enrollment?.status === STATUS.WITHDRAWN) throw new DomainError('ALREADY_ENROLLED', `你已停修〈${course.name}〉，本學期不能再申請加簽`);
            if (standing.pendingOverride) {
                throw new DomainError('DUPLICATE_REQUEST', `你已有〈${course.name}〉審核中的加簽申請（${standing.pendingOverride.id}），請等候審核結果`);
            }
            const isFull = enrolledCount(offering.id) >= offering.capacity;
            const restricted = restrictionProblem(student, offering) ?? prerequisiteProblem(student, course);
            if (!isFull && !restricted) {
                throw new DomainError('OVERRIDE_NOT_NEEDED', `〈${course.name}〉尚有名額且你符合修課條件，請直接加選，不需申請加簽`);
            }
            // 加簽只處理額滿與限修／擋修；衝堂與學分上限無法以加簽放寬
            const conflict = findConflict(student.id, offering);
            if (conflict) throw new DomainError('TIME_CONFLICT', `${conflictMessage(conflict)}，無法申請加簽`);
            const total = creditTotal(student.id);
            if (total + course.credits > rules.creditMax) {
                throw new DomainError('CREDIT_MAX', `加簽〈${course.name}〉（${course.credits} 學分）後共 ${total + course.credits} 學分，超過學分上限 ${rules.creditMax} 學分，無法申請加簽`);
            }
            const text = cleanText(reason, '申請事由', { required: true });

            const request = {
                id: nextId('request', 'R'),
                type: 'override',
                studentId: student.id,
                offeringId: offering.id,
                enrollmentId: null,
                reason: text,
                status: RSTATUS.PENDING,
                createdAt: nowIso(),
                closedAt: null,
                steps: [{ seq: 1, role: STEP_ROLE.INSTRUCTOR, assigneeId: offering.instructorId, result: null, comment: '', at: null }],
            };
            state.requests.push(request);
            notify(offering.instructorId, '加簽申請待審核', `${student.name}（${studentClassText(student)}）申請加簽〈${course.name}〉（申請編號 ${request.id}），請審核。`);
            return { ...requestRow(request), message: `加簽申請已送出（${request.id}），待授課教師${personName(offering.instructorId)}審核` };
        },

        /** E-ENR-15 申請停修：三關依序為導師 → 授課教師 → 系所主管 */
        requestWithdrawal(enrollmentId, reason) {
            const student = requireStudent('申請停修');
            const enrollment = state.enrollments.find((item) => item.id === enrollmentId);
            if (!enrollment) throw new DomainError('NOT_FOUND', `找不到選課紀錄（${enrollmentId}）`);
            if (enrollment.studentId !== student.id) throw new DomainError('FORBIDDEN', '這不是你的選課紀錄，無法申請停修');
            const offering = catalog.offering(enrollment.offeringId);
            const course = courseOf(offering);
            requirePhase('withdrawal', '申請停修');
            if (enrollment.status !== STATUS.ENROLLED) throw new DomainError('INVALID_STATE', `〈${course.name}〉目前狀態為「${enrollment.status}」，無法申請停修`);
            const existing = pendingWithdrawalOf(enrollment.id);
            if (existing) throw new DomainError('DUPLICATE_REQUEST', `〈${course.name}〉已有審核中的停修申請（${existing.id}），請等候審核結果`);
            const pendingCredits = pendingWithdrawalCredits(student.id);
            const after = creditTotal(student.id) - pendingCredits - course.credits;
            if (after < rules.creditMin) {
                const note = pendingCredits > 0 ? `（已扣除其他審核中的停修申請 ${pendingCredits} 學分）` : '';
                throw new DomainError('CREDIT_MIN', `停修〈${course.name}〉（${course.credits} 學分）後只剩 ${after} 學分${note}，低於學分下限 ${rules.creditMin} 學分，無法申請停修`);
            }
            const text = cleanText(reason, '申請事由', { required: true });

            const { classGroup, department } = studentProfile(student);
            const step = (seq, role, assigneeId) => ({ seq, role, assigneeId, result: null, comment: '', at: null });
            const request = {
                id: nextId('request', 'R'),
                type: 'withdrawal',
                studentId: student.id,
                offeringId: offering.id,
                enrollmentId: enrollment.id,
                reason: text,
                status: RSTATUS.PENDING,
                createdAt: nowIso(),
                closedAt: null,
                steps: [
                    step(1, STEP_ROLE.ADVISOR, classGroup.advisorId),
                    step(2, STEP_ROLE.INSTRUCTOR, offering.instructorId),
                    step(3, STEP_ROLE.CHAIR, department.chairId),
                ],
            };
            state.requests.push(request);
            const first = request.steps[0];
            notify(first.assigneeId, '停修申請待審核', `${student.name}（${classGroup.name}）申請停修〈${course.name}〉（申請編號 ${request.id}），請以${first.role}身分審核。`);
            return { ...requestRow(request), message: `停修申請已送出（${request.id}），待${first.role}${personName(first.assigneeId)}審核` };
        },

        /** E-SYS-09 撤回尚未審核完成的申請 */
        withdrawRequest(requestId) {
            const student = requireStudent('撤回申請');
            const request = requireRequest(requestId);
            if (request.studentId !== student.id) throw new DomainError('FORBIDDEN', '這不是你的申請，無法撤回');
            if (request.status !== RSTATUS.PENDING) throw new DomainError('INVALID_STATE', `申請 ${request.id} 目前狀態為「${request.status}」，無法撤回`);
            const step = currentStep(request);
            const course = courseOf(catalog.offering(request.offeringId));
            closeRequest(request, RSTATUS.WITHDRAWN);
            notify(step.assigneeId, `${REQUEST_TYPE_TEXT[request.type]}申請已撤回`, `${student.name}已撤回〈${course.name}〉的${REQUEST_TYPE_TEXT[request.type]}申請（${request.id}），無須審核。`);
            return { ...requestRow(request), message: `已撤回申請 ${request.id}` };
        },

        /** E-ENR-14 確認選課清單 */
        confirmEnrollment() {
            const student = requireStudent('確認選課清單');
            const stamp = nowIso();
            const total = creditTotal(student.id);
            state.confirmations.push({
                id: nextId('confirmation', 'C'),
                studentId: student.id,
                at: stamp,
                creditTotal: total,
                courseCount: activeEnrollments(student.id).length,
                stale: false,
            });
            return { confirmedAt: stamp, confirmedAtText: formatDateTime(stamp), creditTotal: total, message: `已確認選課清單，共 ${total} 學分` };
        },

        // ---- 審核 ----------------------------------------------------------

        /** E-ENR-11 審核加簽、E-ENR-16 審核停修 */
        review(requestId, decision, comment) {
            const identity = requireRole('instructor', '審核申請');
            const request = requireRequest(requestId);
            if (request.status !== RSTATUS.PENDING) throw new DomainError('INVALID_STATE', `申請 ${request.id} 目前狀態為「${request.status}」，無法再審核`);
            const step = currentStep(request);
            if (step.assigneeId !== identity.personId) {
                throw new DomainError('FORBIDDEN', `申請 ${request.id} 目前由${step.role}${personName(step.assigneeId)}審核，你不是這一關的審核人`);
            }
            if (decision !== DECISION.APPROVE && decision !== DECISION.RETURN) {
                throw new DomainError('INVALID_INPUT', '審核結果必須是「核准」或「退回」');
            }
            const text = cleanText(comment, '審核意見', { required: decision === DECISION.RETURN });

            const student = catalog.student(request.studentId);
            const offering = catalog.offering(request.offeringId);
            const course = courseOf(offering);
            const typeText = REQUEST_TYPE_TEXT[request.type];
            const reviewer = personName(step.assigneeId);
            const sign = () => {
                step.result = decision;
                step.comment = text;
                step.at = nowIso();
            };
            let message;

            if (decision === DECISION.RETURN) {
                sign();
                closeRequest(request, RSTATUS.RETURNED);
                notify(student.id, `${typeText}申請遭退回`, `你申請${typeText}〈${course.name}〉（${request.id}）遭${step.role}${reviewer}退回。審核意見：${text}`);
                message = `已退回 ${student.name} 的${typeText}申請`;
            } else if (request.type === 'override') {
                // 核准加簽：產生選課紀錄（方式＝加簽），可超過人數上限
                const standing = standingOf(student.id, offering.id);
                if (standing.enrollment) throw new DomainError('INVALID_STATE', `${student.name}在〈${course.name}〉已有「${standing.enrollment.status}」的選課紀錄，無法核准加簽`);
                const conflict = findConflict(student.id, offering);
                if (conflict) {
                    throw new DomainError('INVALID_STATE', `${student.name}目前${conflictMessage(conflict)}，無法核准加簽；如不同意請改為退回`);
                }
                const total = creditTotal(student.id);
                if (total + course.credits > rules.creditMax) {
                    throw new DomainError('INVALID_STATE', `${student.name}加簽後共 ${total + course.credits} 學分，超過學分上限 ${rules.creditMax} 學分，無法核准加簽；如不同意請改為退回`);
                }
                sign();
                closeRequest(request, RSTATUS.APPROVED);
                if (standing.waiting) {
                    standing.waiting.status = WSTATUS.CANCELLED;
                    standing.waiting.changedAt = nowIso();
                }
                addEnrollment(student.id, offering.id, METHOD.OVERRIDE);
                notify(student.id, '加簽申請已核准', `授課教師${reviewer}已核准你加簽〈${course.name}〉（${request.id}），課程已加入你的選課清單。${text ? `審核意見：${text}` : ''}`);
                message = `已核准 ${student.name} 加簽〈${course.name}〉`;
            } else {
                const next = request.steps.find((item) => item.seq === step.seq + 1) ?? null;
                if (next) {
                    // 核准後送下一關（即使下一關是同一人，也要另外審核）
                    sign();
                    notify(next.assigneeId, '停修申請待審核', `${student.name}（${studentClassText(student)}）申請停修〈${course.name}〉（申請編號 ${request.id}），已通過${step.role}審核，請以${next.role}身分審核。`);
                    message = `已核准，申請送交${next.role}${personName(next.assigneeId)}審核`;
                } else {
                    // 最後一關核准：選課紀錄改為停修、通知學生與授課教師、釋出名額觸發遞補
                    const enrollment = state.enrollments.find((item) => item.id === request.enrollmentId);
                    if (!enrollment || enrollment.status !== STATUS.ENROLLED) {
                        throw new DomainError('INVALID_STATE', `〈${course.name}〉的選課紀錄目前不是「已選」，無法核准停修`);
                    }
                    sign();
                    closeRequest(request, RSTATUS.APPROVED);
                    enrollment.status = STATUS.WITHDRAWN;
                    enrollment.changedAt = nowIso();
                    markEnrollmentChanged(student.id);
                    notify(student.id, '停修申請已核准', `你申請停修〈${course.name}〉（${request.id}）已通過全部審核，課程已改為停修。`);
                    notify(offering.instructorId, '學生停修通知', `${student.name}（${studentClassText(student)}）已停修〈${course.name}〉（${request.id}）。`);
                    fillAllVacancies();
                    message = `已核准，${student.name} 的〈${course.name}〉已改為停修`;
                }
            }
            return { ...requestDetail(request), message };
        },

        // ---- 通知 ----------------------------------------------------------

        /** E-SYS-08 將通知標為已讀 */
        markNotificationRead(notificationId) {
            requireLogin();
            const personId = currentIdentity().personId;
            const item = state.notifications.find((entry) => entry.id === notificationId && entry.personId === personId);
            if (!item || !personId) throw new DomainError('NOT_FOUND', `找不到通知（${notificationId}）`);
            item.read = true;
            return { unread: queries.unreadCount() };
        },

        markAllNotificationsRead() {
            requireLogin();
            const personId = currentIdentity().personId;
            for (const item of state.notifications) {
                if (personId && item.personId === personId) item.read = true;
            }
            return { unread: 0 };
        },
    };

    // -----------------------------------------------------------------------
    // 對外介面
    // -----------------------------------------------------------------------

    const service = {
        /** 訂閱狀態異動；回傳取消訂閱的函式 */
        subscribe: (listener) => store.subscribe(listener),
    };
    for (const [name, fn] of Object.entries(queries)) {
        service[name] = (...args) => {
            state = store.load();
            return fn(...args);
        };
    }
    for (const [name, fn] of Object.entries(commands)) {
        service[name] = (...args) => {
            state = store.load();
            const result = fn(...args);
            store.save(state);
            store.emit();
            return result;
        };
    }
    // 首次使用時由 seed 初始化
    store.load();
    return service;
}
