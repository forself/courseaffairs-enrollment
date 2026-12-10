# 頁面開發指引（選課系統）

本專案的畫面**一律由 JSON 頁面定義經 Bricks4Agent 生成器產生**。分工固定為：

```
路由（src/frontend/core/Router.js）
  → 頁面定義（src/frontend/definitions/*.json）
  → 生成器（lib/page-generator：DynamicPageRenderer）
  → 元件（lib/ui_components）
```

頁面程式（`src/frontend/pages/*.js`）只做四件事：載入定義、呼叫領域服務、把資料推給生成器、處理可信事件。

## 鐵則

1. **不手刻控制項**。表單、列表、按鈕、下拉、對話框內容、統計卡、課表格線、審核歷程都要出自 JSON 定義。頁面程式不得 `new` B4A 元件來組畫面，也不得寫原生 `<input>/<button>/<table>`。允許的只有：`this.section()` 建版面容器、`core/kit.js` 提供的對話框與通知。
2. **不改 `lib/`、`scripts/`、`core/Router.js`、`core/Security.js`**。缺能力時回報，不要繞過。
3. **零第三方依賴**；不引用 CDN。
4. **樣式只用 `var(--cl-*)` token**，不寫死色碼；版面 CSS 寫在 `src/frontend/styles/` 自己的檔案（見下方「檔案擁有權」）。
5. **所有中文為繁體中文（台灣用語）**。
6. 業務規則都在領域服務（`src/frontend/domain/service.js`，API 見 `docs/domain-api.md`）。頁面不重做規則判斷，只呈現服務回傳的資料與錯誤訊息（`DomainError.message` 已是可顯示的中文）。
7. 引用路徑一律相對：頁面檔在 `src/frontend/pages/`，lib 為 `../../../lib/...`。禁止根絕對路徑 `/lib/...`。

## 已驗證可用的三種定義

### A. 宣告式列表（`page.view: "adminList"`）— 有搜尋條件、表格、列動作

範例：`definitions/offerings.list.json` + `pages/offerings.js`（請先讀這兩個檔）。

```jsonc
{
  "page": { "pageName": "…", "entity": "…", "view": "adminList" },
  "searchFields": [ { "name": "keyword", "label": "關鍵字", "type": "text", "formRow": 1, "formCol": 4 },
                    { "name": "deptId", "label": "開課單位", "type": "select", "options": [ { "value": "CS", "label": "資工系" } ] } ],
  "columns": [ { "key": "courseName", "title": "課程名稱" },
               { "key": "statusText", "title": "狀態", "format": "badge" },
               { "key": "id", "title": "id", "hidden": true },
               { "key": "hideDrop", "title": "hideDrop", "hidden": true } ],
  "table": { "titleTemplate": "標題（共 {count} 筆）", "selectableRows": "none", "search": false,
             "actionColumnTitle": "操作", "actionColumnWidth": "200px", "rowsPerPageOptions": [10, 20, 50],
             "textLabels": { "noMatch": "沒有資料" } },
  "actions": [ { "id": "drop", "label": "退選", "placement": "row", "order": 1,
                 "hiddenWhen": { "field": "hideDrop", "equals": true } } ]
}
```

實測得到的行為（照著做，不要猜）：

- **列動作與 `onAction(actionId, row)` 拿到的 `row` 只含 `columns` 有宣告的 key**。要用的識別碼與旗標（`id`、`hideXxx`…）必須宣告成 `"hidden": true` 的欄。
- `hiddenWhen` 只支援 `{ field, equals }` 與 `{ field, in: [...] }`，比對時兩邊都轉成字串。領域服務的列資料已提供 `hideXxx` 布林欄位。
- 沒有搜尋條件時可省略 `searchFields`（或給空陣列，實際行為請自行在瀏覽器確認）。搜尋條件超過 4 個時多的會收進「展開」。
- `"table.selectableRows": "none"` 一定要給，否則會出現勾選欄。
- `format: "badge"` 會把值畫成徽章；一般字串會自動跳脫。
- 動作 `placement` 另有 `"toolbar"`（表格上方按鈕，`onAction` 的 row 為 null）。
- 資料用 `renderer.getRenderer().setData(rows, rows.length)` 推入；搜尋時生成器呼叫 `onSearch(filters, page, pageSize)`。
- 下拉選項等執行期資料：`loadDefinition()` 回傳的是複本，可在交給生成器前補進 `options`。

### B. 表單（`{ page, fields }`）— 用在頁面內或對話框

範例：`definitions/override-request.form.json`、`definitions/login.form.json`。

- 欄位：`fieldName`、`label`、`fieldType`（text／password／number／textarea／select／radio／checkbox／toggle／date…）、`isRequired`、`isReadonly`、`formRow`、`formCol`（12 欄制）、`validation.maxLength`、`optionsSource: { "type": "static", "items": [ { value, label } ] }`。
- 對話框表單用 `openDefinitionModal({ title, definition, data, onSave })`：`data` 會填入初值；必填驗證不過時生成器不會呼叫 `onSave`；`onSave` 丟出例外會顯示錯誤通知且不關閉，正常結束則自動關閉。
- 明細用同一個函式加 `mode: 'detail'`（定義同樣是 `{ page, fields }`，唯讀顯示 label＋值）。

### C. 工具頁（`"type": "tool"`）— 以 JSON 組合任意已註冊元件

範例：`definitions/shell.json`、`definitions/page-header.json`、`definitions/login.tool.json`。

```jsonc
{
  "schema_version": 1, "name": "XxxPage", "type": "tool",
  "root": { "type": "group", "id": "root", "layout": { "mode": "stack", "gap": "md" }, "children": [
    { "type": "component", "id": "stats", "component": "StatGrid", "options": { "columns": 4 }, "bindings": { "stats": "stats" } },
    { "type": "component", "id": "confirm", "component": "BasicButton",
      "options": { "type": "custom", "variant": "secondary", "showIcon": false, "customLabel": "確認選課清單" },
      "events": { "onClick": "enrollments.confirm" } },
    { "type": "slot", "id": "table-host" }
  ] }
}
```

- `name` 必須 PascalCase 且以 `Page` 結尾；每個節點的 `id` 為小寫（`^[a-z][a-z0-9_-]*$`）且**同一份定義內不可重複**。
- 節點：`group`（`layout.mode`：stack／row／grid，`gap`：none／xs／sm／md／lg／xl，`columns` 1–12，`align`；`as`：div／main／nav／header／footer／section／article／aside；`class_names`）、`component`、`tabs`（`tabs: [{ id, title, content: <node> }]`，事件只有 `onTabChange`）、`slot`（空容器，可用 `renderer.getRenderer().getHost('<id>')` 取得後再用 `this.renderDefinition(host, …)` 掛另一份定義）。
- `options` 只能是純 JSON（不得有函式、HTML 字串）。事件只能宣告在 `events`，且僅限 `onClick`、`onChange`、`onInput`、`onSelect`、`onItemClick`、`onTabChange`，值是命令 id。
- 命令在頁面程式以 `commandRegistry: { 'xxx.yyy': (ctx, ...eventArgs) => {…} }` 提供；定義引用到未註冊的命令會在 `init()` 失敗。
- `bindings: { "<option 名>": "<state 路徑>" }`：初始值取自 `state`（**每個被綁定的路徑都必須在初始 `state` 中存在**），之後用 `renderer.getRenderer().setState(path, value)` 更新。元件有 `set<Option>()` 時就地更新，沒有時該元件會被重建（例如 StatGrid、DescriptionList、BasicButton 的 customLabel）。
- 工具頁的 `DataTable` 只能顯示純資料欄（無法宣告列動作）；**需要列動作就用 A 類列表定義**，並用 `slot` 或多個 `this.section()` 把兩份定義排在同一頁。
- `group` 的版面類別（`dynamic-tool--row` 等）由 `styles/main.css` 提供，已就緒。

## core/kit.js

- `PageBase`：頁面基底。`async render()` 內用：
  - `this.section(className?)` → 版面容器（`'page-section--card'` 會有卡片外框）。
  - `await this.renderDefinition(host, nameOrDefinition, options)` → `DynamicPageRenderer`（頁面已銷毀時回傳 `null`，要檢查）。會隨頁面自動銷毀。
  - `this.run(async () => {…})` → 包住事件處理，領域錯誤自動顯示成通知。
  - `this.watch(() => this.reload())` → 領域狀態異動時重新載入（**每頁都要掛**，切換示範身分、他人審核、遞補都靠它更新；因此動作成功後不必手動 reload）。
  - `this.service`、`this.router`、`this.meta`（含 `role`）、`this.params`。
- `loadDefinition(name)`、`openDefinitionModal({...})`、`confirmAction({ title, message, confirmText })` → `Promise<boolean>`、`Notification.success/warning/error/info(message)`、`notifyError(error)`。
- 每頁第一段請用共用頁首：`await this.renderDefinition(this.section(), 'page-header', { state: { title, description } })`。

頁面檔 `export default class XxxPage extends PageBase`。路由表在 `app.js`（已全部登錄，**不要改 app.js**）；同一個頁面檔被多個角色共用時以 `this.meta.role` 區分。

## 常用元件速查（工具頁 `component` 可用的名稱與 options；細節以原始碼建構子為準）

| 元件 | options（JSON） | 可綁定更新 |
|---|---|---|
| `Heading` | `text`, `level`(1–6), `align` | `text` |
| `Text` | `text`, `variant`(body／caption／label／muted), `tag`(span／p／div) | `text` |
| `Alert` | `variant`(info／success／warning／danger), `message`, `closable` | `message` |
| `Tag` | `text`, `variant`(default／primary／success／warning／danger／info), `size` | `text`, `variant` |
| `BasicButton` | `type:"custom"`, `customLabel`, `variant`(primary／secondary／text／plain), `showIcon:false`, `disabled`, `size`；事件 `onClick`。注意 `type:"custom"`＋`variant:"primary"` 底色會很深，主要動作建議 `type:"confirm"`＋`customLabel` | `disabled`（setDisabled） |
| `Dropdown` | `variant`(basic／searchable), `items:[{value,label}]`, `value`, `placeholder`, `width`, `clearable`；事件 `onChange(ctx, value, item)`。選到空白選項會給 `null` | `items`, `value` |
| `StatGrid` | `stats:[{label,value}]`, `columns` | `stats`（重建） |
| `DescriptionList` | `items:[{label,value}]` | `items`（重建） |
| `DataTable` | Audit 格式 `columns:[{key,title,width,sortable,hidden}]`, `data:[{…}]`, `title`, `pagination`, `pageSize`, `emptyText`, `selectableRows:"none"`, `search` | `data`（setData） |
| `TimeGrid` | `columns:[{key,label}]`, `slots:[{key,label,start:"HH:mm",end:"HH:mm"}]`（時段不可重疊）, `items:[{id,column,start,end,title,subtitle,variant}]`（`end` 是**不含**的邊界 slot key；省略只佔一節）, `readonly:true`, `height`；事件 `onItemClick` | `items`, `slots`, `columns` |
| `ApprovalTimeline` | `steps:[{id,title,actor,time,status,comment}]`，status：pending／current／approved／rejected／returned／skipped／cancelled | `steps` |
| `EmptyState` | `icon`, `title`, `description` | — |
| `Divider` | `text`, `margin` | — |
| `PrintLayout` | 讀 `lib/ui_components/layout/PrintLayout/README.md` | — |

其他元件（`Checkbox`、`TextInput`、`TextArea`、`Radio`、`Progress`、`TabContainer`…）請先讀該元件原始碼的建構子預設值。元件能否被工具頁以名稱建立，以 `lib/ui_components/binding/LazyComponentFactory.js` 與 `ComponentFactory.js` 的註冊表為準。

## 在瀏覽器驗證

- 開發伺服器已由主代理啟動：`http://localhost:8123/src/frontend/index.html`。**不要自己啟動或停止伺服器。**
- 多個代理同時測試：各自用 `mcp__Claude_Browser__tabs_create` 開**自己的分頁**，之後每個瀏覽器工具呼叫都帶自己的 `tabId`；不要操作、關閉別人的分頁。網址加上自己的資料命名空間，彼此資料互不影響：`http://localhost:8123/src/frontend/index.html?ns=<你的名稱>#/login`。
- 登入為示範帳號（帳號、密碼皆為 `admin`，屬本機測試值）。登入後用左側目錄切換角色功能、用右上角下拉切換示範身分。
- 伺服器是純靜態、瀏覽器會快取 JS／JSON／CSS：改檔後先在頁面執行
  `await Promise.all(['<改過的相對路徑>', …].map(u => fetch(u, { cache: 'reload' }))); location.reload()` 再檢查。
- 驗證以 `read_page`、`get_page_text`、`read_console_messages`、`javascript_tool`（只用來檢查，不用來改畫面）為主；console 不得有錯誤。
- 沒有瀏覽器工具時，至少用 `node --check <檔案>` 檢查語法、用 `node -e` 以 `lib/page-generator/ToolPageDefinition.js` 的 `validateToolPageDefinition` 驗證每份工具頁定義，並在回報中明講未做瀏覽器驗證。

## 補充

- **對話框多段內容**：`openDefinitionModal({ title, sections: [ { definition: 'xxx.tool', rendererOptions: { state } }, { definition: 'yyy.form', data, onSave } ] })` 會把多份定義由上而下排在同一個對話框（例如上半是申請內容與審核歷程的工具頁、下半是審核表單）。未指定 `mode` 時工具頁定義為 `tool`、其餘為 `form`；明細請明寫 `mode: 'detail'`。
- **各區塊的 CSS 檔**已在 `index.html` 連結好：`styles/student.css`、`styles/instructor.css`、`styles/registrar.css`、`styles/reports.css`。只改自己那一份，不要改 `main.css` 與 `index.html`。
- 開課資料與課程大綱的明細定義 `offering.detail` 可直接重用：`const { syllabus, ...offering } = this.service.getOffering(id); openDefinitionModal({ title, definition: 'offering.detail', mode: 'detail', data: { ...offering, ...syllabus } })`。

## 實作後補充的實測行為

- **工具頁的 state 與綁定值不能含 `undefined`**（生成器會丟 TypeError）；推入前先轉成字串或給預設值。
- DataTable 同時綁 `columns` 與 `data` 時，放在同一個 state 物件一次 `setState`，只會重建一次。
- TimeGrid 換欄或節次前要先清空 `items`，否則會出警告。
- `ApprovalTimeline` 會把可解析的時間改成語系格式；要維持全站的 `YYYY/MM/DD HH:mm`，把時間寫成無法解析的字串（例如「2026/12/10 19:15 審核」）。
- 列表的 `format: "badge"` 只對少數固定字串上色，其餘一律灰色；狀態請同時以文字清楚表達。
- 生成器表單的送出鈕文字固定為「儲存」，定義無法改；需要自訂按鈕文字的畫面（例如登入）改用工具頁定義。
- `PageBase.watch()` 已內建身分檢查：登出或切換成另一種角色時不會觸發重新載入。`PageBase.release(part)` 可提前銷毀單一 renderer。換頁時所有 `openDefinitionModal` 開的對話框會自動關閉。
- 領域層測試：`node --test "tests/domain/*.test.mjs"`（Node 24 不接受直接給目錄）。