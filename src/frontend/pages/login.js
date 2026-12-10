/**
 * 登入頁（E-SYS-01）。畫面由 login.tool.json 產生；帳號密碼的驗證在領域服務（目前為寫死的示範帳號）。
 */
import { PageBase } from '../core/kit.js';

export default class LoginPage extends PageBase {
    async render() {
        const card = this.section('login-card');
        const values = { username: '', password: '' };
        const page = await this.renderDefinition(card, 'login.tool', {
            state: { message: '' },
            commandRegistry: {
                'login.username-change': (_ctx, value) => { values.username = String(value ?? ''); },
                'login.password-change': (_ctx, value) => { values.password = String(value ?? ''); },
                'login.submit': () => {
                    try {
                        this.service.login(values.username.trim(), values.password);
                    } catch (error) {
                        page.getRenderer().setState('message', error.message);
                        // 有錯誤訊息時才顯示錯誤提示框（版面用途）。
                        card.classList.add('login-card--error');
                        return;
                    }
                    this.router.navigate('/student/offerings');
                },
            },
        });
    }
}
