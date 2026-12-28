# 選課系統（課務系統示範）

依《課務系統：事件表、使用案例圖、活動圖與類別圖》（需求分析報告 0.8 版，2026-12-08）的「選課」模組製作的前端示範。
課程、開課、學生、教師、成績等資料全部是**假資料**，存在瀏覽器 localStorage，沒有後端。

## 啟動與登入

```powershell
node scripts/dev.mjs
```

開啟 `http://127.0.0.1:8123/src/frontend/index.html`。

- 登入帳號與密碼目前都寫死為 `admin`（在 `src/frontend/domain/` 的登入檢查，之後接單一登入時替換）。
- 登入後，**左側目錄依角色分組列出功能**（學生、教師、教務處、訪客），點哪個功能就自動切換成該角色的示範身分。
- 右上角下拉可以在同一角色內換人（例如換另一位學生或教師）。
- 「重置示範資料」會把選課、候補、申請與通知還原成初始假資料。
- 網址加 `?ns=<名稱>` 可使用另一份獨立的假資料（測試用）。

## 功能與文件事件對照

| 角色 | 目錄項目 | 對應事件 |
|---|---|---|
| 共通 | 登入、登出 | E-SYS-01、E-SYS-02 |
| 共通 | 通知（右上角） | E-SYS-08 |
| 學生／訪客 | 開課查詢與加選 | E-ENR-01 查詢開課、E-ENR-02 課程大綱、E-ENR-06 加選（額滿轉候補）、E-ENR-09 取消候補、E-ENR-10 申請加簽 |
| 學生 | 我的選課 | E-ENR-07 退選、E-ENR-08 遞補（系統）、E-ENR-09 取消候補、E-ENR-14 確認選課清單、E-ENR-15 申請停修、E-ENR-17 個人選課清單 |
| 學生 | 加簽與停修申請 | E-ENR-17 申請紀錄、E-SYS-09 撤回申請 |
| 學生 | 我的課表 | E-SCH-12 課表查詢（個人）、E-ENR-17 |
| 學生 | 我的成績單 | 成績單報表 |
| 教師 | 待審核申請 | E-ENR-11 審核加簽（授課教師一關）、E-ENR-16 審核停修（導師 → 授課教師 → 系所主管） |
| 教師 | 修課名單 | E-ENR-18 |
| 教師 | 授課課表、點名單、課程成績單 | E-SCH-12、E-ATT-01（系統依開課時段產生上課場次）、成績報表 |
| 教務處 | 選課階段 | E-ENR-03 開放、E-ENR-12 關閉（原文件為時間觸發，示範改為手動切換） |
| 教務處 | 選課統計 | E-ENR-20 選課統計、E-ENR-13 未達開課人數 |
| 教務處 | 點名單、學生成績單 | 報表 |

課表、成績單、點名單、課程成績單都有「列印」按鈕；列印時只印報表本體（點名單橫向 A4，其餘直向）。

### 不在本次範圍

預選與分發（E-ENR-04/05）、人工調整選課（E-ENR-19）、選課特殊申請（E-ENR-21/22）、學分異常提醒（E-ENR-23）、隨班附讀（E-ENR-24/25）、寒暑修需求（E-ENR-26/27）、校際選課、成績登錄與更正、點名登錄。

## 架構

```
路由  src/frontend/core/Router.js（Bricks4Agent 官方 SPA 核心的副本）
  → 頁面定義  src/frontend/definitions/*.json
  → 生成器    lib/page-generator（DynamicPageRenderer）
  → 元件      lib/ui_components
```

- **畫面全部由 JSON 頁面定義經 Bricks4Agent 生成器產生**：外殼與摘要區是工具頁定義（`"type": "tool"`），列表是宣告式列表定義（`page.view: "adminList"`，含搜尋條件、欄位、列動作與顯示條件），表單與明細是 `{ page, fields }` 定義。
- `src/frontend/pages/*.js` 只負責載入定義、呼叫領域服務、把資料推給生成器、處理事件；`src/frontend/core/kit.js` 是共用的頁面基底與對話框工具。
- `src/frontend/domain/`：選課規則（階段、限修、擋修、衝堂、學分上下限、候補遞補、加簽與停修審核、通知、報表資料），純 JavaScript、不碰畫面。`src/frontend/data/seed.js` 是假資料。
- 頁面開發規則與已實測的生成器行為見 [page-dev-guide.md](page-dev-guide.md)；領域服務 API、示範身分與各情境可用的資料見 [domain-api.md](domain-api.md)。

Bricks4Agent 來源：<https://github.com/forself/Bricks4Agent>（`main`，commit `3489f4fd`）。本專案的 `lib\` 是釘版複本（`b4a.lock.json`，tree `a094618f`），**不入版控**。

### 取得本專案後還原 `lib\`

把 Bricks4Agent clone 到本專案的同一層（或用環境變數 `B4A_ROOT` 指向它），再依 `b4a.lock.json` 釘住的版本還原：

```powershell
git clone https://github.com/forself/Bricks4Agent.git ..\Bricks4Agent
node scripts/sync-lib.mjs
```

## 測試

```powershell
node --test "tests/domain/*.test.mjs"
```

領域層 86 個測試（登入、加選的各種拒絕條件、候補與遞補、加簽、停修三關、階段、權限、統計、報表、持久化、規則邊界）。畫面以瀏覽器逐頁實測，沒有自動化的畫面測試。

## 已知限制

- 沒有後端：權限與規則檢查都在瀏覽器端的領域服務，只適合示範，不能當成安全邊界。
- 生成器表單的送出鈕文字固定為「儲存」（加簽、停修、審核表單都是）；登入頁因此改用工具頁定義。
- 列表的狀態徽章顏色由生成器決定，「已選／停修／額滿」等目前都是同一種灰色。
- 點名單的上課場次不扣除國定假日。
- 尚未執行 `node scripts/publish.mjs`（發佈快照與封閉性驗證）。
