# 選課模組領域層 API 參考

給 UI 開發者看的參考文件。領域層是純 JavaScript（ES modules、零第三方依賴、不碰 DOM），所有業務規則都在這裡；UI 只負責呼叫方法、顯示回傳的資料與錯誤訊息。

- 入口：`src/frontend/domain/service.js`
- 假資料：`src/frontend/data/seed.js`
- 測試：`tests/domain/*.test.mjs`（86 個測試，見[測試](#測試)）

目錄：[快速開始](#快速開始)｜[共通約定](#共通約定)｜[錯誤碼](#錯誤碼)｜[工作階段與身分](#工作階段與身分)｜[參考資料](#參考資料)｜[開課](#開課)｜[學生操作](#學生操作)｜[申請與審核](#申請與審核)｜[教師](#教師)｜[教務處](#教務處)｜[報表](#報表課表點名單成績單)｜[通知](#通知)｜[其他](#其他)｜[與原始契約的差異與補充](#與原始契約的差異與補充)｜[示範資料](#示範資料)｜[測試](#測試)

---

## 快速開始

```js
import { createService, DomainError } from './domain/service.js';

const service = createService({ storage: window.localStorage, namespace: 'default' });

service.login('admin', 'admin');            // 登入後預設身分為第一位學生（王小明）
const rows = service.searchOfferings({ keyword: '資料' });

try {
    const result = service.enroll(rows[0].id);
    showMessage(result.message);            // 「已加選〈…〉，目前共 19 學分」
} catch (error) {
    if (error instanceof DomainError) showError(error.message);   // message 可直接顯示
    else throw error;
}

const unsubscribe = service.subscribe(() => rerender());           // 任何狀態異動後呼叫
```

### `createService({ storage, namespace = 'default', now = () => new Date() })`

| 參數 | 說明 |
|---|---|
| `storage` | 具 `getItem / setItem / removeItem` 的物件。瀏覽器傳 `window.localStorage`；測試用 `createMemoryStorage()`（由 `service.js` 匯出）。未提供時丟 `TypeError`。 |
| `namespace` | 全部狀態存在單一鍵 `courseaffairs:<namespace>`（JSON）。不同 namespace 互不影響。 |
| `now` | 回傳目前時間（`Date`）的函式，測試時可固定。 |

`service.js` 另外匯出 `DomainError`、`ERROR_CODES`、`createMemoryStorage`。

---

## 共通約定

- **回傳值**都是可 JSON 序列化的純物件，欄位是扁平的顯示用字串加識別碼。
- **失敗**一律 `throw new DomainError(code, message)`：`error.code` 見[錯誤碼](#錯誤碼)；`error.message` 是可直接顯示給使用者的繁體中文，會講清楚原因（例如「與已選課程〈資料結構〉（星期二第3–4節）衝堂」）。
- **權限**：每個操作都依目前身分檢查。未登入丟 `NOT_LOGGED_IN`；已登入但角色不符丟 `FORBIDDEN`。下文各方法的「權限」欄寫明可用的角色。
- **時間顯示**統一為 `YYYY/MM/DD HH:mm`（執行環境的當地時間）。欄位名以 `…Text` 結尾的都是顯示用字串。
- **`hideXxx`** 一律等於 `!canXxx`（給 JSON 定義用來隱藏列動作）。
- **列舉值直接用中文**：選課狀態 `已選｜退選｜停修`、選課方式 `分發｜加選｜加簽｜人工`、申請狀態 `審核中｜核准｜退回｜已撤回`、審核結果 `核准｜退回`、必選修別 `必修｜選修｜通識`。需要用程式判斷時另有英文代碼欄位（`myStatus`、`statusCode`、`state`）。
- **會異動狀態的方法**成功後會寫回 storage 並通知訂閱者；失敗時不寫入、不通知。大多數異動方法的回傳值帶有 `message`（可直接顯示的成功訊息）。
- **識別碼**：學生 id 就是學號（如 `B11405001`）；教師 `T001`…；開課 `O01`…`O24`；選課紀錄 `E-0001`、候補 `W-0001`、申請 `R-0001`、通知 `N-0001`。
- 每個對外方法都會先由 storage 重新讀取狀態，所以同一個 storage 上建立多個 service 實例也不會互相覆蓋，訂閱者也共用。

---

## 錯誤碼

| code | 意義 |
|---|---|
| `AUTH_FAILED` | 帳號或密碼錯誤 |
| `NOT_LOGGED_IN` | 尚未登入就呼叫需要登入的操作 |
| `FORBIDDEN` | 身分不符（角色不對、不是本人的紀錄、不是這一關的審核人、不是授課教師或導師） |
| `NOT_FOUND` | 找不到開課、選課紀錄、候補紀錄、申請、通知、學生或示範身分 |
| `PHASE_CLOSED` | 目前選課階段不允許這個操作 |
| `ALREADY_ENROLLED` | 已選（或已停修）這門開課 |
| `ALREADY_WAITLISTED` | 已在這門開課的候補名單中 |
| `RESTRICTED` | 不符限修條件（系所、年級） |
| `PREREQUISITE` | 擋修（先修課程未修過，或條件為及格但未及格） |
| `TIME_CONFLICT` | 與已選課程衝堂 |
| `CREDIT_MAX` | 超過學分上限（25） |
| `CREDIT_MIN` | 退選或停修後會低於學分下限（12） |
| `OVERRIDE_NOT_NEEDED` | 有名額且符合條件，不需加簽 |
| `DUPLICATE_REQUEST` | 已有審核中的同一開課加簽申請／同一選課紀錄的停修申請 |
| `INVALID_STATE` | 紀錄或申請目前的狀態不允許這個操作（已退選的再退選、已結案的申請再審核或撤回、核准時學生已衝堂…） |
| `INVALID_INPUT` | 輸入不合法（事由空白或超過 200 字、退回未填意見、審核結果不是「核准／退回」、不存在的階段代碼） |

---

## 工作階段與身分

| 方法 | 權限 | 回傳 | 會丟的錯誤 |
|---|---|---|---|
| `login(username, password)` | 任何人 | Identity（登入後的身分：第一位學生） | `AUTH_FAILED` |
| `logout()` | 任何人 | `undefined` | — |
| `isLoggedIn()` | 任何人 | `boolean` | — |
| `listIdentities()` | 任何人 | `Identity[]` | — |
| `getIdentity()` | 任何人 | Identity；未登入時回傳訪客 | — |
| `setIdentity(id)` | 已登入 | Identity | `NOT_LOGGED_IN`、`NOT_FOUND` |

- 帳號密碼寫死都是 `admin`（比對完全相同的字串，不自動去空白）。
- 登入狀態與目前身分存在狀態裡，重新整理頁面後仍在。

**Identity**

```js
{ id: 'student-1', role: 'student', roleText: '學生', label: '學生｜王小明（資工二甲）', personId: 'B11405001', name: '王小明' }
```

`role` ∈ `guest｜student｜instructor｜registrar`。導師與系所主管是教師的職務，不是獨立角色；停修審核關卡依人員指派（班級的導師、開課的授課教師、學生所屬系所的主管）。全部身分見[示範資料](#示範身分)。

---

## 參考資料

全部不需登入。

| 方法 | 回傳 |
|---|---|
| `getTerm()` | `{ id: '115-1', label: '115 學年度第 1 學期', startDate: '2026-09-14', endDate: '2027-01-17', startDateText: '2026/09/14', endDateText: '2027/01/17', weeks: 18 }` |
| `getPhase()` | `{ code, label, description }` |
| `listPhases()` | `[{ code, label, description, current }]`（`current` 表示是否為目前階段） |
| `setPhase(code)` | 權限：教務處。回傳 `{ code, label, description, message }`。錯誤：`NOT_LOGGED_IN`、`FORBIDDEN`、`INVALID_INPUT`（不存在的代碼） |
| `getRules()` | `{ creditMin: 12, creditMax: 25, passScore: 60, reasonMaxLength: 200 }` |
| `listDepartments()` | `[{ id, name }]`：`CSIE` 資訊工程學系、`IM` 資訊管理學系、`EE` 電機工程學系、`GE` 通識教育中心 |
| `listPeriods()` | `[{ no, start: 'HH:mm', end: 'HH:mm' }]`，10 節：08:10–09:00、09:10–10:00、10:10–11:00、11:10–12:00、13:10–14:00、14:10–15:00、15:10–16:00、16:10–17:00、17:10–18:00、18:30–19:20 |
| `listCourseTypes()` | `['必修', '選修', '通識']`（補充） |

**選課階段**

| code | label | 可做的事 |
|---|---|---|
| `closed` | 未開放 | 只能查詢 |
| `addDrop` | 加退選 | 加選、退選、候補、申請加簽（初始階段） |
| `withdrawal` | 停修期間 | 申請停修 |
| `ended` | 已結束 | 只能查詢 |

審核、撤回申請、取消候補、確認選課、查詢與報表不受階段限制。

---

## 開課

### `searchOfferings({ keyword, deptId, courseType, day, onlyAvailable } = {})` → `OfferingRow[]`

權限：任何人（未登入、訪客皆可）。只列狀態為「公告」的開課，依選課代碼排序。不丟錯。

| 條件 | 說明 |
|---|---|
| `keyword` | 比對課名（中、英文）、科目代碼、選課代碼、教師姓名；不分大小寫、去頭尾空白 |
| `deptId` | 開課系所（`listDepartments()` 的 id） |
| `courseType` | `必修｜選修｜通識` |
| `day` | 星期 1–7（1＝星期一）；數字或數字字串皆可 |
| `onlyAvailable` | `true` 時只列還有名額的 |

空字串、`null`、`undefined` 的條件視為未設定；整個參數傳 `null` 也可以。

### OfferingRow

```js
{
  id: 'O23',                    // 開課 id（呼叫 enroll / requestOverride / getOffering 用）
  code: '1903',                 // 選課代碼
  courseCode: 'GE1003',         // 科目代碼
  courseName: '電影與文化',
  credits: 2,
  courseType: '通識',           // 必修｜選修｜通識
  deptId: 'GE', deptName: '通識教育中心',
  instructorId: 'T008', instructorName: '鄭美玲',
  timeText: '三 8–9',           // 例：「二 3–4、四 3」
  roomName: '綜合教學大樓 405',
  accessibleText: '否',         // 教室是否無障礙：「是」／「否」
  capacity: 3, enrolled: 3, remaining: 0, waitlisted: 0,
  isFull: true,
  restrictionText: '—',         // 例：「限資訊工程學系、限三年級以上」；無限制為「—」
  quotaText: '3/3',             // 已選／上限（加簽可超過，例如「5/4」）
  myStatus: 'none',             // none｜enrolled｜waitlisted｜overridePending｜withdrawn
  myStatusText: '',             // ''｜已選｜候補中｜加簽審核中｜已停修
  myEnrollmentId: null,         // 我的選課紀錄 id（已選或停修時）
  myWaitlistId: null,           // 我的候補紀錄 id（候補中時；cancelWaitlist 用）
  myWaitlistPosition: null,     // 我的候補序
  myRequestId: null,            // 我審核中的加簽申請 id
  restricted: false,            // 我是否不符限修或擋修
  ineligibleReason: '',         // 不符的原因（可直接顯示）
  canEnroll: true,  canOverride: true,  canCancelWaitlist: false,
  hideEnroll: false, hideOverride: false, hideCancelWaitlist: true,
}
```

- `my…`、`restricted`、`ineligibleReason` 與 `can…` 只在目前身分是學生時有意義；其他身分一律 `myStatus: 'none'`、`can…: false`、`hide…: true`。
- `myStatus` 的優先順序：`enrolled` → `withdrawn`（停修）→ `overridePending` → `waitlisted` → `none`。退選後回到 `none`。
- **`canEnroll`**：學生、階段為加退選、`myStatus` 為 `none`、且沒有限制（限修與擋修都符合）。額滿不影響 `canEnroll`（加選會變候補）。
- **`canOverride`**：學生、階段為加退選、`myStatus` 為 `none` 或 `waitlisted`、且（額滿 或 有限制）。

  | 情況 | canEnroll | canOverride |
  |---|---|---|
  | 有名額且無限制 | true | false |
  | 額滿但無限制 | true（加選會變候補） | true |
  | 有限制（限修／擋修不符） | false | true |

- **`canCancelWaitlist`**：學生在這門開課有候補中的紀錄（不受階段限制）。
- 衝堂與學分上限不反映在 `canEnroll`，呼叫 `enroll` 時才會丟 `TIME_CONFLICT`／`CREDIT_MAX`。

### `getOffering(id)` → OfferingDetail

權限：任何人。錯誤：`NOT_FOUND`。回傳 OfferingRow 的全部欄位，再加：

```js
{
  serial: '1151-0001',          // 開課序號
  courseNameEn: 'Data Structures',
  hoursPerWeek: 3,
  language: '中文',             // 授課語言
  division: '日間部',           // 部別
  minEnroll: 3,                 // 人數下限
  statusText: '公告',
  prerequisiteText: '程式設計（及格）',   // 先修條件；沒有為「—」
  classText: '資工二甲',        // 開課班級；沒有為「—」
  building: '工程一館', roomCapacity: 60,
  syllabus: {
    objective: '…',             // 教學目標
    weekly: '第 1 週：…\n第 2 週：…',   // 每週進度，18 行的多行字串
    grading: '平時作業 30%、…',  // 評分方式
    textbooks: '教科書：…\n參考書目：…',  // 教科書與參考書目（可能多行）
  },
}
```

---

## 學生操作

以下方法的權限都是**學生**：未登入丟 `NOT_LOGGED_IN`，其他角色丟 `FORBIDDEN`（下表不再重複列這兩個）。

### `enroll(offeringId)` → `{ result, position?, waitlistId?, message }`（E-ENR-06 加選）

依序檢查，第一個不符的丟錯：

1. 開課存在 — `NOT_FOUND`
2. 階段為加退選 — `PHASE_CLOSED`
3. 未重複選 — 已選或已停修丟 `ALREADY_ENROLLED`；已候補丟 `ALREADY_WAITLISTED`
4. 限修條件（系所、年級）— `RESTRICTED`
5. 擋修（先修課程）— `PREREQUISITE`
6. 衝堂（與已選課程時段重疊）— `TIME_CONFLICT`
7. 學分上限 — `CREDIT_MAX`

通過後：

- 有名額 → 產生選課紀錄（方式＝加選），回傳 `{ result: 'enrolled', message }`
- 名額已滿 → 產生候補紀錄，回傳 `{ result: 'waitlisted', position: 1, waitlistId: 'W-0003', message }`

### `drop(enrollmentId)` → `{ message }`（E-ENR-07 退選）

選課紀錄改為「退選」（不刪除），名額釋出後自動遞補（E-ENR-08）。

錯誤：`NOT_FOUND`、`FORBIDDEN`（不是自己的紀錄）、`PHASE_CLOSED`（非加退選）、`INVALID_STATE`（紀錄不是「已選」，或有審核中的停修申請）、`CREDIT_MIN`（退選後低於 12 學分）。

### 遞補規則（E-ENR-08，自動執行，沒有對外方法）

名額釋出（退選、停修核准）時，對每門還有候補的開課：只要已選人數低於上限，就依候補序找第一位**仍符合條件**（不衝堂、不超過學分上限）的學生，產生選課紀錄（方式＝加選）、候補紀錄改為「已遞補」，並通知該生（通知標題「候補遞補成功」）。條件不符的候補者略過並保留候補，候補序不變；之後他的條件恢復、而且有人退選或停修觸發下一次遞補時，仍會被遞補。

### `cancelWaitlist(waitlistId)` → `{ message }`（E-ENR-09 取消候補）

錯誤：`NOT_FOUND`、`FORBIDDEN`（不是自己的）、`INVALID_STATE`（不是候補中）。不受階段限制。

### `requestOverride(offeringId, reason)` → RequestRow ＋ `message`（E-ENR-10 申請加簽）

加選本身不需審核；額滿或有限制（限修／擋修不符）時才可申請。產生一關（授課教師）的申請並通知授課教師。

依序檢查：`NOT_FOUND` → `PHASE_CLOSED`（非加退選）→ `ALREADY_ENROLLED`（已選或已停修）→ `DUPLICATE_REQUEST`（同一開課已有審核中的加簽申請）→ `OVERRIDE_NOT_NEEDED`（有名額且符合條件）→ `TIME_CONFLICT`／`CREDIT_MAX`（衝堂與學分上限不能用加簽放寬，見[差異](#與原始契約的差異與補充)）→ `INVALID_INPUT`（事由空白或超過 200 字；事由會去頭尾空白）。

候補中也可以申請加簽。

### `requestWithdrawal(enrollmentId, reason)` → RequestRow ＋ `message`（E-ENR-15 申請停修）

產生三關的申請（導師 → 授課教師 → 系所主管）並通知第一關。

依序檢查：`NOT_FOUND` → `FORBIDDEN`（不是自己的紀錄）→ `PHASE_CLOSED`（非停修期間）→ `INVALID_STATE`（紀錄不是「已選」）→ `DUPLICATE_REQUEST`（同一選課紀錄已有審核中的停修申請）→ `CREDIT_MIN`（停修後低於 12 學分；其他審核中的停修申請的學分也會先扣掉）→ `INVALID_INPUT`（事由）。

### `withdrawRequest(requestId)` → RequestRow ＋ `message`（E-SYS-09 撤回申請）

撤回審核中的申請（加簽或停修），並通知目前這一關的審核人。錯誤：`NOT_FOUND`、`FORBIDDEN`（不是自己的申請）、`INVALID_STATE`（已結案）。

### `confirmEnrollment()` → `{ confirmedAt, confirmedAtText, creditTotal, message }`（E-ENR-14 確認選課清單）

產生選課確認紀錄（時間、當時學分小計）。`confirmedAt` 為 ISO 字串。之後選課有異動（加選、退選、遞補選上、加簽核准、停修核准）時 `getMyEnrollments().needsReconfirm` 變成 `true`；登記候補不算異動。

### `getMyEnrollments()`（E-ENR-17）

```js
{
  rows: EnrollmentRow[],        // 已選與停修（退選不列），依選課代碼排序
  creditTotal: 16,              // 學分小計（只算已選）
  courseCount: 6,               // 已選門數
  confirmed: false,             // 是否確認過
  confirmedAtText: '尚未確認',  // 最近一次確認時間；沒確認過為「尚未確認」
  confirmedCreditTotal: null,   // 最近一次確認時的學分小計
  needsReconfirm: false,        // 確認後選課有異動
  confirmStatusText: '尚未確認', // 尚未確認｜已確認｜選課有異動，請重新確認
  creditMin: 12, creditMax: 25,
}
```

**EnrollmentRow**

```js
{
  id: 'E-0001',                 // 選課紀錄 id（drop / requestWithdrawal 用）
  offeringId: 'O01', code: '1101', courseCode: 'CS2001', courseName: '資料結構',
  credits: 3, courseType: '必修', instructorName: '張文華',
  timeText: '二 3–4、四 3', roomName: '工程一館 201',
  methodText: '分發',           // 分發｜加選｜加簽｜人工
  statusText: '已選',           // 已選｜停修
  noteText: '',                 // 有審核中的停修申請時為「停修審核中」
  pendingWithdrawalRequestId: null,
  changedAtText: '2026/09/09 10:00',   // 異動時間
  canDrop: true,                // 已選、階段為加退選、沒有審核中的停修申請
  canWithdraw: false,           // 已選、階段為停修期間、沒有審核中的停修申請
  hideDrop: false, hideWithdraw: true,
}
```

`canDrop`／`canWithdraw` 不考慮學分下限，呼叫時才會丟 `CREDIT_MIN`。

### `getMyWaitlist()` → 候補中的紀錄

```js
[{ id: 'W-0001', offeringId: 'O04', code: '1104', courseName: '物件導向程式設計', credits: 3, instructorName: '張文華',
   timeText: '四 6–8', position: 1, quotaText: '4/4', createdAtText: '2026/09/14 09:12' }]
```

### `getMyRequests()` → `RequestRow[]`（新到舊；加簽與停修都列）

### `getMyTimetable()`

權限：**學生或教師**（見[報表](#報表課表點名單成績單)）。學生回傳狀態為已選的課的上課時段，一門課每個連續時段一筆，依星期、節次排序：

```js
[{ offeringId: 'O02', code: '1102', courseName: '離散數學', roomName: '工程一館 305', instructorName: '陳怡君',
   day: 1, dayText: '一', periodStart: 2, periodEnd: 4 }]
```

### `getMyTranscript()`

見[報表](#報表課表點名單成績單)。

---

## 申請與審核

### RequestRow

```js
{
  id: 'R-0001',
  type: 'override',             // override｜withdrawal
  typeText: '加簽',             // 加簽｜停修
  studentId: 'B11406001', studentName: '蔡宗翰', studentClassText: '資管二甲',
  offeringId: 'O04', enrollmentId: null,   // 停修申請才有 enrollmentId
  code: '1104', courseName: '物件導向程式設計', credits: 3, instructorName: '張文華',
  reason: '…',
  status: '審核中',             // 審核中｜核准｜退回｜已撤回
  statusCode: 'pending',        // pending｜approved｜returned｜withdrawn
  createdAtText: '2026/09/15 14:20',
  closedAtText: '',             // 結案時間；審核中為 ''
  currentStepText: '授課教師審核中',   // 結案後為「—」
  currentAssigneeName: '張文華',      // 目前這一關的審核人；結案後為 ''
  lastCommentText: '',          // 最近一關的審核意見（例如退回的意見）
  quotaText: '4/4',             // 該開課的已選／上限
  approvedOverrides: 0,         // 該開課已核准的加簽數
  canWithdrawRequest: true,     // 目前身分是申請人本人且申請審核中
  hideWithdrawRequest: false,
}
```

### `getRequest(id)` → RequestRow 再加審核歷程

權限：申請人本人、審核歷程中任一關的審核人、該開課的授課教師、教務處。錯誤：`NOT_LOGGED_IN`、`NOT_FOUND`、`FORBIDDEN`。

```js
{
  ...RequestRow,
  steps: [{
    seq: 1,
    role: '導師',               // 導師｜授課教師｜系所主管
    title: '導師審核',
    assigneeId: 'T002', assigneeName: '陳怡君',
    result: null,               // null｜核准｜退回
    comment: '',
    at: null,                   // ISO 字串或 null
    atText: '',                 // YYYY/MM/DD HH:mm 或 ''
    state: 'current',           // pending｜current｜approved｜returned｜cancelled
    stateText: '審核中',        // 待審核｜審核中｜已核准｜已退回｜已取消
  }],
  studentCreditTotal: 16,       // 學生目前的學分小計
  creditAfterWithdrawal: 13,    // 審核中的停修申請：核准後的學分；其他情況等於 studentCreditTotal
  creditAfterApproval: 13,      // 審核中的申請核准後的學分（加簽＝加、停修＝減）；結案後等於 studentCreditTotal
}
```

`state` 可直接餵給 ApprovalTimeline 元件的 `status`：尚未輪到＝`pending`、正在這關＝`current`、已核准＝`approved`、已退回＝`returned`、申請已結案（撤回或被退回）而沒審到的關卡＝`cancelled`。

### `listPendingReviews()` → `RequestRow[]`（每筆多帶 `myStepRole`）

權限：教師。列出輪到目前教師審的申請（新到舊）；`myStepRole` 為他這一關的審核角色（`導師｜授課教師｜系所主管`）。還沒輪到的關卡不會列出。錯誤：`NOT_LOGGED_IN`、`FORBIDDEN`。

### `review(requestId, decision, comment)` → RequestDetail ＋ `message`（E-ENR-11、E-ENR-16）

權限：教師，而且必須是該申請**目前這一關**的審核人。`decision` ∈ `核准｜退回`；退回時 `comment` 必填；意見最多 200 字。

依序檢查：`NOT_LOGGED_IN`／`FORBIDDEN`（不是教師）→ `NOT_FOUND` → `INVALID_STATE`（申請已結案）→ `FORBIDDEN`（不是這一關的審核人）→ `INVALID_INPUT`（decision 不合法、退回未填意見、意見過長）。

| 情況 | 結果 |
|---|---|
| 加簽・核准 | 產生選課紀錄（方式＝加簽，**可超過人數上限**）、申請改為核准、通知學生；學生若在同一開課候補中，候補紀錄改為已取消。核准當下若學生已與其他已選課程衝堂或會超過學分上限，丟 `INVALID_STATE`（教師可改為退回）。 |
| 加簽・退回 | 申請改為退回，把意見通知學生 |
| 停修・核准（第一、二關） | 這一關記為核准，通知下一關的審核人。**下一關即使是同一人也要另外再審一次**（`listPendingReviews()` 會再列出，`myStepRole` 不同） |
| 停修・核准（第三關） | 選課紀錄改為停修、申請改為核准、通知學生與授課教師、釋出名額並觸發遞補 |
| 停修・退回（任一關） | 申請改為退回，把意見通知學生；後面的關卡 `state` 為 `cancelled` |

回傳值同 `getRequest`，另加 `message`。審核不受選課階段限制。

### `listReviewedRequests()` → `RequestRow[]`（補充）

權限：教師。目前教師審核過（核准或退回）的申請，新到舊；每筆多帶 `myStepRole`、`myResult`（`核准｜退回`）、`myReviewedAtText`（他最後審的那一關）。

### `listAllRequests()` → `RequestRow[]`（補充）

權限：教務處。全部申請，新到舊。

---

## 教師

### `listMyOfferings()` → `OfferingRow[]`

權限：教師。目前教師授課的開課，依選課代碼排序；每筆多帶 `pendingOverrides`（審核中的加簽申請數）與 `withdrawnCount`（停修人數）。錯誤：`NOT_LOGGED_IN`、`FORBIDDEN`。

### `getRoster(offeringId)`（E-ENR-18 修課名單）

權限：授課教師本人或教務處。錯誤：`NOT_LOGGED_IN`、`FORBIDDEN`（角色不符，或教師不是這門課的授課教師）、`NOT_FOUND`。

```js
{
  offering: OfferingRow,
  rows: [{ seq: 1, enrollmentId: 'E-0001', studentId: 'B11405001', studentName: '王小明', classText: '資工二甲',
           methodText: '分發', statusText: '已選', withdrawn: false, changedAtText: '2026/09/09 10:00' }],
  enrolledCount: 4,             // 已選人數
  withdrawnCount: 0,            // 停修人數
}
```

`rows` 列已選與停修者（停修者 `statusText: '停修'`、`withdrawn: true`），退選者不列；依學號排序。

---

## 教務處

### `getStatistics()`（E-ENR-20 選課統計）

權限：教務處。錯誤：`NOT_LOGGED_IN`、`FORBIDDEN`。

```js
{
  summary: { offeringCount: 24, enrollmentCount: 82, waitlistCount: 2, fullCount: 2, belowMinCount: 4, pendingRequestCount: 1 },
  rows: [{
    id: 'O04', code: '1104', courseName: '物件導向程式設計', deptName: '資訊工程學系', instructorName: '張文華',
    capacity: 4, minEnroll: 3, enrolled: 4, waitlisted: 2, pendingOverrides: 1,
    isFull: true, belowMin: false,
    fullText: '是', belowMinText: '否',      // 是｜否
    statusText: '額滿',                     // 額滿｜未達開課人數｜正常（額滿優先）
  }],
}
```

`enrollmentCount` 是全部開課「已選」人次；`pendingRequestCount` 含加簽與停修的審核中申請。`rows` 依選課代碼排序。

教務處另可使用：`setPhase`、`getRoster`、`getRollSheet`、`getGradeSheet`、`listStudents`、`getTranscript`、`listAllRequests`、`getRequest`。

---

## 報表：課表、點名單、成績單

所有報表都帶 `generatedAtText`（產生時間，`YYYY/MM/DD HH:mm`）。權限不符一律 `FORBIDDEN`（未登入為 `NOT_LOGGED_IN`）。

### 課表

**`getMyTimetable()`** — 權限：學生或教師。學生＝已選課程的時段；教師＝他授課的開課的時段。回傳形狀見[學生操作](#getmytimetable)。

**`getTimetableReport()`** — 權限：學生或教師。

```js
{
  title: '學生個人課表',        // 教師為「教師授課課表」
  termLabel: '115 學年度第 1 學期',
  ownerText: 'B11405001 王小明｜資工二甲',   // 教師：「T003 張文華｜資訊工程學系」
  creditTotal: 16,              // 學生：學分小計；教師：每週授課總時數
  totalLabel: '學分小計',       // 教師為「授課時數」
  items: [{ offeringId, code, courseName, roomName, instructorName, day, dayText, periodStart, periodEnd }],   // 同 getMyTimetable()
  rows: [{ offeringId, code, courseName, courseType, credits, hoursPerWeek, instructorName, timeText, roomName }],   // 每門課一筆，依選課代碼
  generatedAtText: '2026/12/10 15:05',
}
```

### 點名單

**`getRollSheet(offeringId)`** — 權限：授課教師本人或教務處。錯誤：`FORBIDDEN`、`NOT_FOUND`。

上課場次由學年期的開始日（2026-09-14，星期一）、週數（18 週）與開課時段自動推算（對應 E-ATT-01）；不扣除國定假日。

```js
{
  offering: OfferingRow,
  termLabel: '115 學年度第 1 學期',
  sessions: [                   // 整學期全部場次，依日期排序；每週每個時段一場
    { no: 1, week: 1, date: '2026-09-15', dateText: '09/15', weekdayText: '二', periodText: '3–4' },
    { no: 2, week: 1, date: '2026-09-17', dateText: '09/17', weekdayText: '四', periodText: '3' },
    // … 〈資料結構〉（二 3–4、四 3）共 36 場，最後一場 01/14
  ],
  rows: [{ seq: 1, studentId: 'B11405001', studentName: '王小明', classText: '資工二甲', statusText: '已選' }],   // 只列已選，依學號
  studentCount: 4,
  generatedAtText: '2026/12/10 15:05',
}
```

### 成績單

成績是假資料（seed），沒有登錄成績的功能。百分制 0–100，60 分及格。等第：90↑ A+、85–89 A、80–84 A-、77–79 B+、73–76 B、70–72 B-、67–69 C+、63–66 C、60–62 C-、59↓ F。

**`getMyTranscript()`** — 權限：學生。
**`getTranscript(studentId)`** — 權限：教務處，或該生的導師（教師不是該生導師時丟 `FORBIDDEN`，即使是授課教師或系主任）。錯誤：`FORBIDDEN`、`NOT_FOUND`。

```js
{
  student: { id: 'B11405001', name: '王小明', classText: '資工二甲', deptName: '資訊工程學系', entryYear: 114 },
  terms: [                      // 由舊到新：114 學年度第 2 學期、115 學年度第 1 學期
    {
      termLabel: '114 學年度第 2 學期',
      rows: [{ courseCode: 'CS1001', courseName: '計算機概論', courseType: '必修', credits: 3,
               score: 88,           // 數字；未送出或停修為 null
               scoreText: '88',     // 數字字串｜未送出｜—（停修）
               gradeText: 'A',      // 等第｜—
               resultText: '及格' }],   // 及格｜不及格｜—（未送出）｜停修
      creditsAttempted: 11,     // 修習學分：不含停修（含未送出）
      creditsEarned: 11,        // 已得學分：及格的課
      averageText: '82.82',     // 學分加權平均，小數 2 位；沒有已送出的成績時為「—」
    },
  ],
  totalCreditsEarned: 19,
  overallAverageText: '81.68',  // 全部學期已送出成績的學分加權平均
  generatedAtText: '2026/12/10 15:05',
}
```

- 本學期列出目前「已選」與「停修」的課（退選不列），依科目代碼排序。成績未送出的課 `scoreText: '未送出'`，不計入平均與已得學分，但計入修習學分。
- 停修的課 `resultText: '停修'`、`scoreText: '—'`，不計學分也不計平均。
- 示範過程中新選上的課一律是「未送出」。
- 上學期的成績同時是擋修判斷用的「已修過課程」：有成績＝修過，60 分以上＝及格，兩者是同一份資料。

**`listStudents()`** — 權限：教務處與教師。回傳全部 14 位學生：

```js
[{ id: 'B11405001', name: '王小明', classText: '資工二甲', deptName: '資訊工程學系', advisorName: '陳怡君',
   canViewTranscript: true, hideViewTranscript: false }]
```

`canViewTranscript`：目前身分能不能用 `getTranscript` 查這位學生（教務處全部可以；教師只有自己的導生）。

**`getGradeSheet(offeringId)`** — 權限：授課教師本人或教務處。錯誤：`FORBIDDEN`、`NOT_FOUND`。

```js
{
  offering: OfferingRow,
  termLabel: '115 學年度第 1 學期',
  rows: [{ seq: 1, studentId: 'B11405001', studentName: '王小明', classText: '資工二甲',
           score: 81, scoreText: '81', gradeText: 'A-', resultText: '及格' }],   // 依學號
  averageText: '73.80',         // 已送出成績的算術平均，小數 2 位；都未送出時為「—」
  passCount: 4, failCount: 1,
  pendingCount: 0,              // 未送出的人數
  withdrawnCount: 0,            // 停修人數
  generatedAtText: '2026/12/10 15:05',
}
```

`rows` 列已選與停修者；停修者 `scoreText: '—'`、`gradeText: '—'`、`resultText: '停修'`，不計入平均與各項人數（另計在 `withdrawnCount`）。

---

## 通知

依目前身分的 `personId`；訪客與未登入者沒有通知（`listNotifications()` 回傳 `[]`、`unreadCount()` 回傳 `0`，不丟錯）。

| 方法 | 回傳 | 會丟的錯誤 |
|---|---|---|
| `listNotifications()` | `[{ id, title, message, timeText, read }]`（新到舊） | — |
| `unreadCount()` | `number` | — |
| `markNotificationRead(id)` | `{ unread }`（標完後的未讀數） | `NOT_LOGGED_IN`、`NOT_FOUND`（不存在或不是自己的） |
| `markAllNotificationsRead()` | `{ unread: 0 }` | `NOT_LOGGED_IN` |

系統產生的通知：

| 標題 | 收件人 | 時機 |
|---|---|---|
| 候補遞補成功 | 學生 | 候補遞補選上 |
| 加簽申請待審核 | 授課教師 | 學生申請加簽 |
| 加簽申請已核准／加簽申請遭退回 | 學生 | 教師審核加簽 |
| 加簽申請已自動撤回 | 授課教師 | 學生在加簽審核中已選上該課（例如候補遞補） |
| 停修申請待審核 | 該關審核人 | 學生申請停修、或前一關核准 |
| 停修申請已核准／停修申請遭退回 | 學生 | 三關全過／任一關退回（退回含意見） |
| 學生停修通知 | 授課教師 | 停修三關全過 |
| 加簽申請已撤回／停修申請已撤回 | 當時那一關的審核人 | 學生撤回申請 |

---

## 其他

| 方法 | 說明 |
|---|---|
| `resetDemo()` | 清掉該 namespace 的狀態、由 seed 重新初始化；**保留登入狀態與目前身分**。任何人都可呼叫。 |
| `subscribe(listener)` | 回傳取消訂閱的函式。任何狀態異動成功後（含登入登出、切換身分與階段、標示通知已讀、重置）同步呼叫 `listener()`；查詢與失敗的操作不呼叫。同一個（storage, namespace）上的所有 service 實例共用訂閱者。 |

---

## 與原始契約的差異與補充

### 不同的地方

1. **測試指令**：Node v24 的 `node --test tests/domain/`（傳目錄）會把目錄當成單一檔案執行而失敗（`Cannot find module …\tests\domain`）。請改用 `node --test "tests/domain/*.test.mjs"`，或 `cd tests/domain` 後執行 `node --test`。
2. **資料規模**：課程 28 門（契約寫約 22 門），其中 4 門（計算機概論、管理學、微積分、英文閱讀與寫作）本學期沒有開課，只出現在上學期的成績單裡；教師 9 位（多一位體育教師）。開課 24 筆、學生 14 位、班級 4 個、系所 4 個不變。
3. **班級都是二、三年級**（資工二甲、資工三甲、資管二甲、電機二甲）：因為追加需求要求每位學生都有上一個學年期的成績，所以沒有一年級新生。
4. **開課人數下限**：學生只有 14 位，所以多數開課的人數下限設為 3（〈電子商務〉為 5），讓「未達開課人數」只發生在少數開課上。
5. **`getMyTimetable()`** 依追加需求改為學生與教師都可用。

### 補充的規則

6. **加簽不能放寬衝堂與學分上限**：`requestOverride` 多檢查 `TIME_CONFLICT`、`CREDIT_MAX`；`review` 核准加簽時若學生當下已衝堂或會超過學分上限，丟 `INVALID_STATE`（教師可改為退回）。加簽只處理額滿、限修、擋修。
7. **學分下限會先扣掉審核中的停修申請**：同時送出多筆停修申請、或在有審核中停修申請時退選其他課，都會把審核中申請的學分先扣掉再比對下限，避免全部核准後低於 12 學分。
8. **有審核中停修申請的選課紀錄不能退選**（`INVALID_STATE`，請先撤回申請）。
9. **已停修的開課不能再加選或申請加簽**（`ALREADY_ENROLLED`）。退選後則可以再加選（產生新的選課紀錄）。
10. **加簽審核中已選上該課時，申請自動撤回**（例如先候補、再申請加簽、後來遞補成功），並通知授課教師。
11. **加簽核准時，學生在同一開課的候補紀錄改為已取消**。
12. **遞補在每次名額釋出時對所有有候補的開課都嘗試一次**，所以先前因條件不符被略過的候補者，條件恢復後只要再有任何退選或停修就會被遞補。
13. **申請結案（撤回或被退回）後沒審到的關卡 `state` 一律為 `cancelled`**（契約只定義了撤回的情況）。
14. **審核、撤回申請、取消候補、確認選課不受選課階段限制**；遞補在停修期間也會發生（停修核准釋出名額）。
15. **`myStatus` 優先順序**：`enrolled` → `withdrawn` → `overridePending` → `waitlisted` → `none`。候補中又申請加簽時顯示「加簽審核中」，但 `canCancelWaitlist` 仍為 `true`。
16. **`canDrop`／`canWithdraw`／`canEnroll` 不預先判斷學分上下限與衝堂**，呼叫時才丟錯（訊息會說明原因）。
17. **`listPendingReviews()` 也是新到舊**。
18. **成績單的 `creditsAttempted`（修習學分）含未送出成績的課、不含停修**；`getGradeSheet` 的平均是算術平均，成績單的平均是學分加權。
19. **`getGradeSheet` 與 `getRoster` 都列出停修者並另外標示**；`getRollSheet` 只列已選。
20. **點名單場次不扣除國定假日**。

### 補充的欄位與方法

- 方法：`listCourseTypes()`、`listReviewedRequests()`、`listAllRequests()`；`service.js` 另匯出 `createMemoryStorage`、`ERROR_CODES`。
- Identity：`roleText`、`name`。
- `getTerm()`：`startDate`、`endDate`、`startDateText`、`endDateText`、`weeks`；`getPhase()`／`listPhases()`：`description`、`current`；`getRules()`：`passScore`、`reasonMaxLength`。
- OfferingRow：`instructorId`、`isFull`、`myEnrollmentId`、`myWaitlistId`、`myWaitlistPosition`、`myRequestId`、`restricted`、`ineligibleReason`；OfferingDetail：`serial`、`statusText`、`building`、`roomCapacity`。
- EnrollmentRow：`courseCode`、`noteText`、`pendingWithdrawalRequestId`；`getMyEnrollments()`：`confirmed`、`confirmedCreditTotal`、`confirmStatusText`。
- 候補列：`quotaText`；課表列：`code`、`dayText`。
- RequestRow：`enrollmentId`、`credits`、`statusCode`、`closedAtText`、`currentAssigneeName`、`lastCommentText`；審核歷程的關卡：`title`、`assigneeId`、`at`、`stateText`；RequestDetail：`creditAfterApproval`。
- 修課名單列：`seq`、`enrollmentId`、`withdrawn`；`getRoster()`：`enrolledCount`、`withdrawnCount`；`listMyOfferings()`：`pendingOverrides`、`withdrawnCount`。
- 統計列：`isFull`、`belowMin`。
- 報表：課表報表列 `offeringId`、`hoursPerWeek`；點名單場次 `week`、`date`；成績列 `score`；`getGradeSheet()` 的 `withdrawnCount`；`listStudents()` 的 `advisorName`、`canViewTranscript`、`hideViewTranscript`。
- 異動方法的回傳值都帶 `message`；`enroll` 候補時多帶 `waitlistId`；`confirmEnrollment` 多帶 `confirmedAtText`；`login`／`setIdentity` 回傳 Identity；`markNotificationRead`／`markAllNotificationsRead` 回傳 `{ unread }`。

---

## 示範資料

學年期：115 學年度第 1 學期（2026/09/14 起，18 週）。初始階段：加退選。學分下限 12、上限 25。事由與意見最多 200 字。

### 示範身分

登入（`admin`／`admin`）後預設為 `student-1`。

| id | 角色 | label | personId | 用途 |
|---|---|---|---|---|
| `guest` | guest | 訪客 | `null` | 只能查詢開課 |
| `student-1` | student | 學生｜王小明（資工二甲） | `B11405001` | 主要示範學生，已選 16 學分 |
| `student-2` | student | 學生｜李佳穎（資工二甲） | `B11405002` | 〈物件導向程式設計〉候補第 1 位；已選 18 學分（含額滿的〈電影與文化〉） |
| `student-3` | student | 學生｜蔡宗翰（資管二甲） | `B11406001` | 有一筆審核中的加簽申請 `R-0001`；已選 16 學分 |
| `instructor-1` | instructor | 教師｜陳怡君（資工二甲導師） | `T002` | 王小明的導師（停修第一關） |
| `instructor-2` | instructor | 教師｜張文華（資工三甲導師） | `T003` | 〈資料結構〉〈物件導向程式設計〉授課教師；有待審的加簽申請 `R-0001` |
| `instructor-3` | instructor | 教師｜林志明（資工系主任） | `T001` | 王小明所屬系所的主管（停修第三關） |
| `registrar` | registrar | 教務處｜周淑惠（課務組） | `A001` | 切換階段、統計、報表 |

### 開課一覽

「已選」為初始人數。成績欄「已送出」表示該開課本學期成績已有假資料。

| id | 代碼 | 課程 | 學分 | 別 | 教師 | 時間 | 教室（無障礙） | 已選/上限 | 下限 | 限修 | 先修 | 成績 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| O01 | 1101 | 資料結構 | 3 | 必修 | 張文華 | 二 3–4、四 3 | 工程一館 201（是） | 4/45 | 3 | 限資訊工程學系 | 程式設計（及格） | 未送出 |
| O02 | 1102 | 離散數學 | 3 | 必修 | 陳怡君 | 一 2–4 | 工程一館 305（是） | 5/45 | 3 | — | — | 已送出 |
| O03 | 1103 | 線性代數 | 3 | 必修 | 林志明 | 三 2–4 | 工程一館 201（是） | 5/50 | 3 | — | — | 已送出 |
| O04 | 1104 | 物件導向程式設計 | 3 | 選修 | 張文華 | 四 6–8 | 資訊大樓 B01 電腦教室（否） | **4/4** | 3 | — | 程式設計（修過） | 未送出 |
| O05 | 1105 | 計算機組織 | 3 | 必修 | 陳怡君 | 一 6–8 | 工程一館 201（是） | 3/50 | 3 | — | — | 已送出 |
| O06 | 1106 | 程式設計 | 3 | 必修 | 張文華 | 二 6–8 | 資訊大樓 102 電腦教室（是） | 4/45 | 3 | — | — | 未送出 |
| O07 | 1107 | 演算法 | 3 | 必修 | 林志明 | 一 6–8 | 工程一館 305（是） | 3/45 | 3 | — | 資料結構（及格） | 已送出 |
| O08 | 1108 | 作業系統 | 3 | 必修 | 陳怡君 | 五 2–4 | 工程一館 305（是） | 3/45 | 3 | 限三年級以上 | 資料結構（修過） | 未送出 |
| O09 | 1109 | 資料庫系統 | 3 | 選修 | 林志明 | 二 2–4 | 資訊大樓 102 電腦教室（是） | 5/40 | 3 | — | — | 已送出 |
| O10 | 1110 | 計算機網路 | 3 | 選修 | 林志明 | 四 7–9 | 工程一館 305（是） | 3/45 | 3 | — | — | 未送出 |
| O11 | 1111 | 機器學習導論 | 3 | 選修 | 張文華 | 三 6–8 | 資訊大樓 102 電腦教室（是） | 2/40 | 3 | 限資訊工程學系、限三年級以上 | 線性代數（修過） | 未送出 |
| O12 | 1112 | 網頁程式設計 | 2 | 選修 | 陳怡君 | 三 6–7 | 資訊大樓 B01 電腦教室（否） | 3/5 | 3 | — | 程式設計（修過） | 未送出 |
| O13 | 1201 | 管理資訊系統 | 3 | 必修 | 黃國豪 | 二 6–8 | 管理學院 204（是） | 3/50 | 3 | — | — | 已送出 |
| O14 | 1202 | 系統分析與設計 | 3 | 必修 | 吳淑芬 | 四 2–4 | 管理學院 204（是） | 3/40 | 3 | 限資訊管理學系 | — | 未送出 |
| O15 | 1203 | 統計學 | 3 | 必修 | 吳淑芬 | 三 2–4 | 管理學院 204（是） | 3/50 | 3 | — | — | 已送出 |
| O16 | 1204 | 電子商務（英文授課） | 3 | 選修 | 黃國豪 | 五 6–8 | 管理學院 310（否） | 2/40 | 5 | — | — | 未送出 |
| O17 | 1301 | 電路學 | 3 | 必修 | 蔡明哲 | 一 2–4 | 電機館 110（否） | 1/50 | 3 | — | — | 未送出 |
| O18 | 1302 | 工程數學 | 3 | 必修 | 劉建宏 | 三 6–8 | 電機館 215（是） | 3/45 | 3 | — | 微積分（修過） | 已送出 |
| O19 | 1303 | 電子學 | 3 | 必修 | 蔡明哲 | 四 2–4 | 電機館 110（否） | 2/45 | 3 | — | 電路學（及格） | 未送出 |
| O20 | 1304 | 數位邏輯設計 | 3 | 必修 | 劉建宏 | 五 2–4 | 電機館 215（是） | 3/45 | 3 | 限電機工程學系 | — | 已送出 |
| O21 | 1901 | 文學與人生 | 2 | 通識 | 鄭美玲 | 五 3–4 | 綜合教學大樓 301（是） | 5/60 | 3 | — | — | 已送出 |
| O22 | 1902 | 環境與永續發展 | 2 | 通識 | 鄭美玲 | 四 1–2 | 綜合教學大樓 301（是） | 4/60 | 3 | — | — | 未送出 |
| O23 | 1903 | 電影與文化 | 2 | 通識 | 鄭美玲 | 三 8–9 | 綜合教學大樓 405（否） | **3/3** | 3 | — | — | 未送出 |
| O24 | 1904 | 體育：羽球 | 1 | 通識 | 許志豪 | 一 8–9 | 體育館 羽球場（是） | 6/30 | 3 | — | — | 已送出 |

初始統計：開課 24、選課 82 人次、候補 2、額滿 2（O04、O23）、未達開課人數 4（O11、O16、O17、O19）、審核中申請 1。

### 王小明（`student-1`）的初始狀態

已選 6 門共 16 學分：

| 選課紀錄 | 開課 | 課程 | 學分 | 授課教師 | 方式 | 停修三關 |
|---|---|---|---|---|---|---|
| `E-0001` | O01 | 資料結構（必修） | 3 | 張文華 | 分發 | 陳怡君 → 張文華 → 林志明（三關不同人） |
| `E-0002` | O02 | 離散數學（必修） | 3 | 陳怡君 | 分發 | 陳怡君 → 陳怡君 → 林志明（導師兼授課教師） |
| `E-0003` | O03 | 線性代數（必修） | 3 | 林志明 | 分發 | 陳怡君 → 林志明 → 林志明（授課教師兼系主任） |
| `E-0004` | O04 | 物件導向程式設計（選修，額滿） | 3 | 張文華 | 分發 | 陳怡君 → 張文華 → 林志明 |
| `E-0005` | O21 | 文學與人生（通識） | 2 | 鄭美玲 | 分發 | 第二關鄭美玲不是示範身分，無法走完 |
| `E-0006` | O22 | 環境與永續發展（通識） | 2 | 鄭美玲 | 加選 | 同上 |

課表：一 2–4 離散數學、二 3–4 資料結構、三 2–4 線性代數、四 1–2 環境與永續發展、四 3 資料結構、四 6–8 物件導向程式設計、五 3–4 文學與人生。

通知 2 則（1 則未讀）。成績：離散數學 81、線性代數 74、文學與人生 88，其餘未送出；上學期平均 82.82。

### 各情境可用的資料

以下都以 `student-1`（王小明）在初始狀態操作為準，除非另外註明。

| 情境 | 操作 | 結果 |
|---|---|---|
| 加選成功 | `enroll` O05 計算機組織、O06 程式設計、O12 網頁程式設計、O13 管理資訊系統、O16 電子商務、O18 工程數學、O24 體育：羽球 | `result: 'enrolled'` |
| 衝堂 | `enroll` O09 資料庫系統（二 2–4） | `TIME_CONFLICT`「與已選課程〈資料結構〉（星期二第3–4節）衝堂」 |
| 衝堂 | O15 統計學（與線性代數）、O17 電路學（與離散數學）、O10 計算機網路（與物件導向程式設計） | `TIME_CONFLICT` |
| 擋修 | `enroll` O07 演算法（須資料結構及格）、O19 電子學（須電路學及格） | `PREREQUISITE` |
| 限修（系所） | `enroll` O14 系統分析與設計（限資管系）、O20 數位邏輯設計（限電機系） | `RESTRICTED` |
| 限修（年級） | `enroll` O08 作業系統、O11 機器學習導論（限三年級以上） | `RESTRICTED` |
| 限修（系所） | `student-3`（資管系）`enroll` O01 資料結構（限資工系） | `RESTRICTED` |
| 學分上限 | 依序 `enroll` O13、O18、O16（16 → 25 學分），再 `enroll` O24 | 第四次 `CREDIT_MAX`（26 > 25） |
| 重複選 | `enroll` O01 | `ALREADY_ENROLLED` |
| 重複候補 | `student-2` `enroll` O04 | `ALREADY_WAITLISTED` |
| 額滿轉候補 | `enroll` O23 電影與文化（3/3） | `result: 'waitlisted'`、`position: 1` |
| 退選成功 | `drop('E-0004')`（16 → 13 學分） | 成功 |
| 學分下限 | 退掉 O04 後再 `drop('E-0005')`（13 → 11） | `CREDIT_MIN` |
| 退選後自動遞補 | 王小明 `drop('E-0004')` | 李佳穎（`student-2`）遞補選上 O04 並收到通知；許雅筑仍在候補 |
| 遞補略過不符者（衝堂） | `student-2` 先 `enroll` O10 計算機網路（四 7–9），王小明再 `drop('E-0004')` | 李佳穎被略過、保留候補第 1 位；候補第 2 位的許雅筑（資管二甲，非示範身分）遞補，可用教務處 `getRoster('O04')` 確認 |
| 遞補略過不符者（學分上限） | 王小明 `enroll` O23（候補 1）→ `student-3` `enroll` O23（候補 2）→ 王小明 `enroll` O05、O13、O16（25 學分）→ `student-2` 退選 O23 | 王小明被略過、蔡宗翰遞補 |
| 候補者退選讓出名額 | 王小明 `enroll` O23（候補 1）→ `student-2` 退選 O23（`getMyEnrollments()` 找 O23 那筆） | 王小明遞補選上 |
| 取消候補 | `student-2` `cancelWaitlist('W-0001')` | 候補取消，許雅筑成為第 1 位 |
| 不需加簽 | `requestOverride` O05 | `OVERRIDE_NOT_NEEDED` |
| 申請加簽（擋修） | `requestOverride('O07', 事由)` → 授課教師林志明（`instructor-3`）審 | 產生 `R-0002` |
| 申請加簽（額滿） | `requestOverride('O23', 事由)` | 授課教師鄭美玲不是示範身分，只能示範申請與撤回 |
| 重複申請加簽 | `student-3` `requestOverride('O04', 事由)` | `DUPLICATE_REQUEST`（已有 `R-0001`） |
| 加簽不可放寬衝堂 | `requestOverride('O14', 事由)`（與環境與永續發展衝堂） | `TIME_CONFLICT` |
| 核准加簽、超過上限 | `instructor-2` `review('R-0001', '核准', '')` | 蔡宗翰選上 O04（方式＝加簽），`quotaText` 變成「5/4」 |
| 退回加簽 | `instructor-2` `review('R-0001', '退回', 意見)` | 蔡宗翰收到含意見的通知 |
| 撤回申請 | `student-3` `withdrawRequest('R-0001')` | 申請改為已撤回 |
| 停修三關全過 | 教務處 `setPhase('withdrawal')` → 王小明 `requestWithdrawal('E-0001', 事由)` → `instructor-1`、`instructor-2`、`instructor-3` 依序 `review(id, '核准', '')` | 資料結構改為停修，學分 16 → 13；王小明與張文華收到通知 |
| 第二關退回 | 同上，第二關 `review(id, '退回', 意見)` | 申請退回，第三關為 `cancelled` |
| 同一人身兼兩關 | `requestWithdrawal('E-0002', 事由)`：`instructor-1` 要審兩次（導師、授課教師）；`requestWithdrawal('E-0003', 事由)`：`instructor-3` 要審兩次（授課教師、系所主管） | 每次核准後 `listPendingReviews()` 會再列出，`myStepRole` 不同 |
| 停修後遞補 | `requestWithdrawal('E-0004', 事由)` 三關全過 | O04 釋出名額，李佳穎遞補 |
| 停修學分下限 | 停修期間同時申請 `E-0001`（3 學分）與 `E-0005`（2 學分） | 第二筆 `CREDIT_MIN`（16 − 3 − 2 = 11） |
| 階段關閉 | 教務處 `setPhase('closed')` 後 `enroll`／`drop`／`requestOverride`；加退選階段 `requestWithdrawal` | `PHASE_CLOSED` |
| 確認選課 | `confirmEnrollment()` 後 `enroll('O05')` | `needsReconfirm: true` |
| 統計 | 教務處 `getStatistics()` | 額滿 O04、O23；未達開課人數 O11（2/3）、O16（2/5）、O17（1/3）、O19（2/3） |
| 修課名單 | `instructor-2` `getRoster('O01')`（4 人）；`getRoster('O02')` | 後者 `FORBIDDEN`（不是授課教師） |
| 課表報表 | `student-1`、`instructor-2`（授課 12 小時）`getTimetableReport()` | 教務處、訪客 `FORBIDDEN` |
| 點名單 | `instructor-2` `getRollSheet('O01')`（36 場、4 人）；`instructor-1` `getRollSheet('O02')`（18 場、5 人） | 教務處任何開課都可 |
| 成績單 | `student-1` `getMyTranscript()`；`instructor-1` `getTranscript('B11405002')`；教務處任何學生 | `instructor-1` 查 `B11406001`、`instructor-2` 查 `B11405001` 為 `FORBIDDEN` |
| 課程成績單 | `instructor-1` `getGradeSheet('O02')`（平均 73.80、及格 4、不及格 1）；`instructor-2` `getGradeSheet('O01')`（4 人未送出） | — |

### 各教師授課的開課

| 教師 | 職務 | 開課 |
|---|---|---|
| T001 林志明（`instructor-3`） | 資工系主任 | O03 線性代數、O07 演算法、O09 資料庫系統、O10 計算機網路 |
| T002 陳怡君（`instructor-1`） | 資工二甲導師 | O02 離散數學、O05 計算機組織、O08 作業系統、O12 網頁程式設計 |
| T003 張文華（`instructor-2`） | 資工三甲導師 | O01 資料結構、O04 物件導向程式設計、O06 程式設計、O11 機器學習導論 |
| T004 黃國豪 | 資管系主任 | O13 管理資訊系統、O16 電子商務 |
| T005 吳淑芬 | 資管二甲導師 | O14 系統分析與設計、O15 統計學 |
| T006 蔡明哲 | 電機系主任 | O17 電路學、O19 電子學 |
| T007 劉建宏 | 電機二甲導師 | O18 工程數學、O20 數位邏輯設計 |
| T008 鄭美玲 | 通識中心主任 | O21 文學與人生、O22 環境與永續發展、O23 電影與文化 |
| T009 許志豪 | — | O24 體育：羽球 |

### 學生與上學期成績

上學期（114 學年度第 2 學期）成績同時是擋修判斷的依據。**粗體**為不及格。

| 學號 | 姓名 | 班級 | 上學期成績 | 本學期初始選課 |
|---|---|---|---|---|
| B11405001 | 王小明 | 資工二甲 | 計算機概論 88、程式設計 85、微積分 76、英文閱讀與寫作 82 | O01 O02 O03 O04 O21 O22（16 學分） |
| B11405002 | 李佳穎 | 資工二甲 | 93、91、84、90 | O01 O02 O03 O05 O12 O21 O23（18）；候補 O04 第 1 位 |
| B11405003 | 陳柏翰 | 資工二甲 | 74、68、**58**、71 | O01 O02 O03 O04 O05 O12 O22（19） |
| B11405004 | 林雅婷 | 資工二甲 | 81、77、88、86 | O01 O02 O03 O04 O05 O22 O23（19） |
| B11405005 | 張家豪 | 資工二甲 | 66、**52**（程式設計）、61、73 | O02 O03 O04 O06 O21 O24（15）；程式設計修過未及格，重修中，不能修資料結構 |
| B11305001 | 黃詩涵 | 資工三甲 | 資料結構 90、離散數學 86、線性代數 83、英文閱讀與寫作 88 | O07 O08 O09 O10 O11（15） |
| B11305002 | 吳承恩 | 資工三甲 | 72、64、69、75 | O07 O08 O09 O10 O23（14） |
| B11305003 | 劉宜蓁 | 資工三甲 | 84、79、91、80 | O07 O08 O09 O10 O11 O22（17） |
| B11406001 | 蔡宗翰 | 資管二甲 | 程式設計 80、管理學 85、微積分 70、英文閱讀與寫作 78 | O09 O12 O13 O14 O15 O21（16）；加簽 O04 審核中 |
| B11406002 | 許雅筑 | 資管二甲 | 75、90、82、92 | O09 O13 O14 O15 O16 O24（16）；候補 O04 第 2 位 |
| B11406003 | 鄭宇軒 | 資管二甲 | **48**（程式設計）、72、63、67 | O13 O14 O15 O16 O21 O24（15） |
| B11403001 | 謝欣妤 | 電機二甲 | 電路學 87、微積分 92、計算機概論 80、英文閱讀與寫作 85 | O06 O18 O19 O20 O24（13） |
| B11403002 | 洪偉哲 | 電機二甲 | 70、66、74、62 | O06 O18 O19 O20 O24（13） |
| B11403003 | 周品妤 | 電機二甲 | **52**（電路學）、60、71、77 | O06 O17 O18 O20 O24（13）；重修電路學 |

先修關係：資料結構 ← 程式設計（及格）；物件導向程式設計、網頁程式設計 ← 程式設計（修過）；演算法 ← 資料結構（及格）；作業系統 ← 資料結構（修過）；機器學習導論 ← 線性代數（修過）；電子學 ← 電路學（及格）；工程數學 ← 微積分（修過）。

---

## 測試

```powershell
node --test "tests/domain/*.test.mjs"
```

（Node v24 不接受 `node --test tests/domain/` 這種目錄寫法，見[差異](#與原始契約的差異與補充)第 1 點。）

| 檔案 | 涵蓋 |
|---|---|
| `session.test.mjs` | 登入成功與失敗、登出、示範身分、參考資料、階段切換、身分權限（`FORBIDDEN`）、`subscribe` |
| `seed.test.mjs` | 假資料的一致性：參照完整、教室與教師不撞期、初始選課不衝堂且符合規則、示範情境所需的初始狀態、成績資料 |
| `offerings.test.mjs` | 查詢條件、OfferingRow 欄位與 `can…／hide…` 旗標、課程大綱 |
| `enroll.test.mjs` | 加選成功、衝堂、擋修、限修、學分上限、重複選、額滿轉候補、退選與學分下限、自動遞補（含略過衝堂者與超過學分上限者）、取消候補、階段關閉、個人課表 |
| `boundary.test.mjs` | 規則邊界（依文件寫成）：遞補後剛好 25／26 學分、只共用一節與節次相鄰、先修課 60／59 分 |
| `override.test.mjs` | 加簽申請的各種拒絕條件、申請成功、核准後超過上限、退回通知、審核權限、撤回、候補中申請加簽、自動撤回、核准時衝堂 |
| `withdrawal.test.mjs` | 停修三關全過、第一／二關退回、撤回、同一人身兼兩關、拒絕條件、學分下限、停修後遞補 |
| `misc.test.mjs` | 確認選課與 `needsReconfirm`、統計數字、修課名單、通知未讀數、狀態持久化、多實例、資料毀損、`resetDemo` |
| `reports.test.mjs` | 課表報表（學生、教師）、點名單場次推算、等第對照、成績單（加權平均、未送出、停修、權限）、`listStudents`、課程成績單 |

測試用記憶體 storage（`createMemoryStorage()`）與固定的 `now`。
