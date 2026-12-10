/**
 * 領域錯誤。所有業務規則的失敗一律丟 DomainError：
 *   - code：機器可判讀的錯誤碼（見 ERROR_CODES）
 *   - message：可直接顯示給使用者的繁體中文說明
 */
export const ERROR_CODES = Object.freeze({
    AUTH_FAILED: 'AUTH_FAILED',
    NOT_LOGGED_IN: 'NOT_LOGGED_IN',
    FORBIDDEN: 'FORBIDDEN',
    NOT_FOUND: 'NOT_FOUND',
    PHASE_CLOSED: 'PHASE_CLOSED',
    ALREADY_ENROLLED: 'ALREADY_ENROLLED',
    ALREADY_WAITLISTED: 'ALREADY_WAITLISTED',
    RESTRICTED: 'RESTRICTED',
    PREREQUISITE: 'PREREQUISITE',
    TIME_CONFLICT: 'TIME_CONFLICT',
    CREDIT_MAX: 'CREDIT_MAX',
    CREDIT_MIN: 'CREDIT_MIN',
    OVERRIDE_NOT_NEEDED: 'OVERRIDE_NOT_NEEDED',
    DUPLICATE_REQUEST: 'DUPLICATE_REQUEST',
    INVALID_STATE: 'INVALID_STATE',
    INVALID_INPUT: 'INVALID_INPUT',
});

export class DomainError extends Error {
    /**
     * @param {keyof typeof ERROR_CODES} code
     * @param {string} message 可直接顯示的繁體中文訊息
     */
    constructor(code, message) {
        super(message);
        this.name = 'DomainError';
        this.code = code;
    }
}
