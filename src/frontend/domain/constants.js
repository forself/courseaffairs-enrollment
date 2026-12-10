/** 領域列舉值。儲存與回傳都直接使用中文值（規格文件的用語），另附英文代碼供程式判斷。 */

/** 選課紀錄狀態 */
export const ENROLLMENT_STATUS = Object.freeze({ ENROLLED: '已選', DROPPED: '退選', WITHDRAWN: '停修' });
/** 選課方式 */
export const ENROLLMENT_METHOD = Object.freeze({ ASSIGNED: '分發', ADD: '加選', OVERRIDE: '加簽', MANUAL: '人工' });
/** 候補紀錄狀態 */
export const WAITLIST_STATUS = Object.freeze({ WAITING: '候補中', PROMOTED: '已遞補', CANCELLED: '已取消' });
/** 申請狀態 */
export const REQUEST_STATUS = Object.freeze({ PENDING: '審核中', APPROVED: '核准', RETURNED: '退回', WITHDRAWN: '已撤回' });
/** 申請狀態的英文代碼（RequestRow.statusCode） */
export const REQUEST_STATUS_CODE = Object.freeze({ 審核中: 'pending', 核准: 'approved', 退回: 'returned', 已撤回: 'withdrawn' });
/** 申請類別 */
export const REQUEST_TYPE_TEXT = Object.freeze({ override: '加簽', withdrawal: '停修' });
/** 審核結果 */
export const DECISION = Object.freeze({ APPROVE: '核准', RETURN: '退回' });
/** 審核角色 */
export const STEP_ROLE = Object.freeze({ ADVISOR: '導師', INSTRUCTOR: '授課教師', CHAIR: '系所主管' });
/** 必選修別 */
export const COURSE_TYPES = Object.freeze(['必修', '選修', '通識']);
/** 身分角色的中文名稱 */
export const ROLE_TEXT = Object.freeze({ guest: '訪客', student: '學生', instructor: '教師', registrar: '教務處' });
/** OfferingRow.myStatus 的中文 */
export const MY_STATUS_TEXT = Object.freeze({ none: '', enrolled: '已選', waitlisted: '候補中', overridePending: '加簽審核中', withdrawn: '已停修' });
/** 審核歷程關卡狀態（對應 ApprovalTimeline 元件）的中文 */
export const STEP_STATE_TEXT = Object.freeze({ pending: '待審核', current: '審核中', approved: '已核准', returned: '已退回', cancelled: '已取消' });
