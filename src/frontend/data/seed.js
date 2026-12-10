/**
 * 選課模組的假資料（全部虛構）。
 *
 * 分成兩部分：
 *   1. 參考資料（學年期、節次、系所、教師、班級、學生、課程、先修關係、教室、開課、成績）——唯讀，不寫入 storage。
 *   2. createInitialState()——會異動的狀態（登入、選課階段、選課紀錄、候補、申請、選課確認、通知），
 *      由領域服務寫入 storage 的 `courseaffairs:<namespace>`。
 *
 * 示範情境的安排見 docs/domain-api.md「示範資料」一節；tests/domain/seed.test.mjs 會檢查這份資料自身的一致性
 * （沒有衝堂、沒有超過學分上限、已選者都符合限修與擋修條件……）。
 */

export const SEED_VERSION = 3;

// ---------------------------------------------------------------------------
// 學年期、規則、階段、節次
// ---------------------------------------------------------------------------

/** 本學年期。startDate 為第 1 週的星期一；點名單依 startDate、weeks 與開課時段推算上課場次。 */
export const term = { id: '115-1', year: 115, semester: 1, label: '115 學年度第 1 學期', startDate: '2026-09-14', weeks: 18 };

/** 成績單會出現的學年期（由舊到新）。 */
export const terms = [
    { id: '114-2', year: 114, semester: 2, label: '114 學年度第 2 學期' },
    { id: term.id, year: term.year, semester: term.semester, label: term.label },
];

export const rules = { creditMin: 12, creditMax: 25, passScore: 60, reasonMaxLength: 200 };

export const initialPhase = 'addDrop';

export const phases = [
    { code: 'closed', label: '未開放', description: '選課尚未開放，只能查詢開課資料。' },
    { code: 'addDrop', label: '加退選', description: '學生可加選、退選、登記候補與申請加簽。' },
    { code: 'withdrawal', label: '停修期間', description: '加退選已截止，學生可申請停修。' },
    { code: 'ended', label: '已結束', description: '本學期選課作業已結束。' },
];

/** 節次：每節 50 分鐘；第 4、5 節之間為午休。 */
export const periods = [
    { no: 1, start: '08:10', end: '09:00' },
    { no: 2, start: '09:10', end: '10:00' },
    { no: 3, start: '10:10', end: '11:00' },
    { no: 4, start: '11:10', end: '12:00' },
    { no: 5, start: '13:10', end: '14:00' },
    { no: 6, start: '14:10', end: '15:00' },
    { no: 7, start: '15:10', end: '16:00' },
    { no: 8, start: '16:10', end: '17:00' },
    { no: 9, start: '17:10', end: '18:00' },
    { no: 10, start: '18:30', end: '19:20' },
];

// ---------------------------------------------------------------------------
// 系所、教師、行政人員、班級、學生
// ---------------------------------------------------------------------------

export const departments = [
    { id: 'CSIE', name: '資訊工程學系', shortName: '資工系', chairId: 'T001' },
    { id: 'IM', name: '資訊管理學系', shortName: '資管系', chairId: 'T004' },
    { id: 'EE', name: '電機工程學系', shortName: '電機系', chairId: 'T006' },
    { id: 'GE', name: '通識教育中心', shortName: '通識中心', chairId: 'T008' },
];

export const instructors = [
    { id: 'T001', name: '林志明', deptId: 'CSIE', title: '教授' },
    { id: 'T002', name: '陳怡君', deptId: 'CSIE', title: '副教授' },
    { id: 'T003', name: '張文華', deptId: 'CSIE', title: '助理教授' },
    { id: 'T004', name: '黃國豪', deptId: 'IM', title: '教授' },
    { id: 'T005', name: '吳淑芬', deptId: 'IM', title: '副教授' },
    { id: 'T006', name: '蔡明哲', deptId: 'EE', title: '教授' },
    { id: 'T007', name: '劉建宏', deptId: 'EE', title: '助理教授' },
    { id: 'T008', name: '鄭美玲', deptId: 'GE', title: '副教授' },
    { id: 'T009', name: '許志豪', deptId: 'GE', title: '講師' },
];

export const staff = [{ id: 'A001', name: '周淑惠', unit: '教務處課務組', unitShort: '課務組', title: '專員' }];

/** 班級：admissionYear 為入學年度，年級＝學年度 − 入學年度 ＋ 1。 */
export const classGroups = [
    { id: 'CSIE2A', name: '資工二甲', deptId: 'CSIE', admissionYear: 114, advisorId: 'T002' },
    { id: 'CSIE3A', name: '資工三甲', deptId: 'CSIE', admissionYear: 113, advisorId: 'T003' },
    { id: 'IM2A', name: '資管二甲', deptId: 'IM', admissionYear: 114, advisorId: 'T005' },
    { id: 'EE2A', name: '電機二甲', deptId: 'EE', admissionYear: 114, advisorId: 'T007' },
];

/** 學生：id 就是學號。 */
export const students = [
    { id: 'B11405001', name: '王小明', admissionYear: 114, classGroupId: 'CSIE2A' },
    { id: 'B11405002', name: '李佳穎', admissionYear: 114, classGroupId: 'CSIE2A' },
    { id: 'B11405003', name: '陳柏翰', admissionYear: 114, classGroupId: 'CSIE2A' },
    { id: 'B11405004', name: '林雅婷', admissionYear: 114, classGroupId: 'CSIE2A' },
    { id: 'B11405005', name: '張家豪', admissionYear: 114, classGroupId: 'CSIE2A' },
    { id: 'B11305001', name: '黃詩涵', admissionYear: 113, classGroupId: 'CSIE3A' },
    { id: 'B11305002', name: '吳承恩', admissionYear: 113, classGroupId: 'CSIE3A' },
    { id: 'B11305003', name: '劉宜蓁', admissionYear: 113, classGroupId: 'CSIE3A' },
    { id: 'B11406001', name: '蔡宗翰', admissionYear: 114, classGroupId: 'IM2A' },
    { id: 'B11406002', name: '許雅筑', admissionYear: 114, classGroupId: 'IM2A' },
    { id: 'B11406003', name: '鄭宇軒', admissionYear: 114, classGroupId: 'IM2A' },
    { id: 'B11403001', name: '謝欣妤', admissionYear: 114, classGroupId: 'EE2A' },
    { id: 'B11403002', name: '洪偉哲', admissionYear: 114, classGroupId: 'EE2A' },
    { id: 'B11403003', name: '周品妤', admissionYear: 114, classGroupId: 'EE2A' },
];

/**
 * 示範身分（登入後可切換）。登入後預設為 student-1。
 * 三位教師依停修審核關卡排列：導師 → 授課教師 → 系所主管。
 */
export const identities = [
    { id: 'guest', role: 'guest', personId: null },
    { id: 'student-1', role: 'student', personId: 'B11405001' }, // 王小明：主要示範學生
    { id: 'student-2', role: 'student', personId: 'B11405002' }, // 李佳穎：〈物件導向程式設計〉候補第 1 位
    { id: 'student-3', role: 'student', personId: 'B11406001' }, // 蔡宗翰：有一筆審核中的加簽申請
    { id: 'instructor-1', role: 'instructor', personId: 'T002' }, // 陳怡君：資工二甲導師
    { id: 'instructor-2', role: 'instructor', personId: 'T003' }, // 張文華：授課教師（有待審的加簽申請）
    { id: 'instructor-3', role: 'instructor', personId: 'T001' }, // 林志明：資工系主任
    { id: 'registrar', role: 'registrar', personId: 'A001' }, // 周淑惠：教務處課務組
];

export const defaultIdentityId = 'student-1';

// ---------------------------------------------------------------------------
// 課程與先修關係
// ---------------------------------------------------------------------------

/** 課程：id 就是科目代碼。type：必修／選修／通識。 */
export const courses = [
    { id: 'CS1001', name: '計算機概論', nameEn: 'Introduction to Computer Science', credits: 3, hoursPerWeek: 3, type: '必修', deptId: 'CSIE' },
    { id: 'CS1002', name: '程式設計', nameEn: 'Computer Programming', credits: 3, hoursPerWeek: 3, type: '必修', deptId: 'CSIE' },
    { id: 'CS2001', name: '資料結構', nameEn: 'Data Structures', credits: 3, hoursPerWeek: 3, type: '必修', deptId: 'CSIE' },
    { id: 'CS2002', name: '離散數學', nameEn: 'Discrete Mathematics', credits: 3, hoursPerWeek: 3, type: '必修', deptId: 'CSIE' },
    { id: 'CS2003', name: '線性代數', nameEn: 'Linear Algebra', credits: 3, hoursPerWeek: 3, type: '必修', deptId: 'CSIE' },
    { id: 'CS2004', name: '物件導向程式設計', nameEn: 'Object-Oriented Programming', credits: 3, hoursPerWeek: 3, type: '選修', deptId: 'CSIE' },
    { id: 'CS2005', name: '網頁程式設計', nameEn: 'Web Programming', credits: 2, hoursPerWeek: 2, type: '選修', deptId: 'CSIE' },
    { id: 'CS2006', name: '計算機組織', nameEn: 'Computer Organization', credits: 3, hoursPerWeek: 3, type: '必修', deptId: 'CSIE' },
    { id: 'CS3001', name: '演算法', nameEn: 'Algorithms', credits: 3, hoursPerWeek: 3, type: '必修', deptId: 'CSIE' },
    { id: 'CS3002', name: '作業系統', nameEn: 'Operating Systems', credits: 3, hoursPerWeek: 3, type: '必修', deptId: 'CSIE' },
    { id: 'CS3003', name: '資料庫系統', nameEn: 'Database Systems', credits: 3, hoursPerWeek: 3, type: '選修', deptId: 'CSIE' },
    { id: 'CS3004', name: '計算機網路', nameEn: 'Computer Networks', credits: 3, hoursPerWeek: 3, type: '選修', deptId: 'CSIE' },
    { id: 'CS3005', name: '機器學習導論', nameEn: 'Introduction to Machine Learning', credits: 3, hoursPerWeek: 3, type: '選修', deptId: 'CSIE' },
    { id: 'IM1001', name: '管理學', nameEn: 'Principles of Management', credits: 3, hoursPerWeek: 3, type: '必修', deptId: 'IM' },
    { id: 'IM2001', name: '管理資訊系統', nameEn: 'Management Information Systems', credits: 3, hoursPerWeek: 3, type: '必修', deptId: 'IM' },
    { id: 'IM2002', name: '系統分析與設計', nameEn: 'Systems Analysis and Design', credits: 3, hoursPerWeek: 3, type: '必修', deptId: 'IM' },
    { id: 'IM2003', name: '統計學', nameEn: 'Statistics', credits: 3, hoursPerWeek: 3, type: '必修', deptId: 'IM' },
    { id: 'IM3001', name: '電子商務', nameEn: 'Electronic Commerce', credits: 3, hoursPerWeek: 3, type: '選修', deptId: 'IM' },
    { id: 'EE1001', name: '電路學', nameEn: 'Electric Circuits', credits: 3, hoursPerWeek: 3, type: '必修', deptId: 'EE' },
    { id: 'EE1002', name: '微積分', nameEn: 'Calculus', credits: 3, hoursPerWeek: 3, type: '必修', deptId: 'EE' },
    { id: 'EE2001', name: '電子學', nameEn: 'Electronics', credits: 3, hoursPerWeek: 3, type: '必修', deptId: 'EE' },
    { id: 'EE2002', name: '工程數學', nameEn: 'Engineering Mathematics', credits: 3, hoursPerWeek: 3, type: '必修', deptId: 'EE' },
    { id: 'EE2003', name: '數位邏輯設計', nameEn: 'Digital Logic Design', credits: 3, hoursPerWeek: 3, type: '必修', deptId: 'EE' },
    { id: 'GE1001', name: '文學與人生', nameEn: 'Literature and Life', credits: 2, hoursPerWeek: 2, type: '通識', deptId: 'GE' },
    { id: 'GE1002', name: '環境與永續發展', nameEn: 'Environment and Sustainable Development', credits: 2, hoursPerWeek: 2, type: '通識', deptId: 'GE' },
    { id: 'GE1003', name: '電影與文化', nameEn: 'Film and Culture', credits: 2, hoursPerWeek: 2, type: '通識', deptId: 'GE' },
    { id: 'GE1004', name: '體育：羽球', nameEn: 'Physical Education: Badminton', credits: 1, hoursPerWeek: 2, type: '通識', deptId: 'GE' },
    { id: 'GE1005', name: '英文閱讀與寫作', nameEn: 'English Reading and Writing', credits: 2, hoursPerWeek: 2, type: '通識', deptId: 'GE' },
];

/** 先修關係：修 courseId 之前須先修 requiredCourseId；condition＝「修過」（有成績即可）或「及格」。 */
export const prerequisites = [
    { courseId: 'CS2001', requiredCourseId: 'CS1002', condition: '及格' },
    { courseId: 'CS2004', requiredCourseId: 'CS1002', condition: '修過' },
    { courseId: 'CS2005', requiredCourseId: 'CS1002', condition: '修過' },
    { courseId: 'CS3001', requiredCourseId: 'CS2001', condition: '及格' },
    { courseId: 'CS3002', requiredCourseId: 'CS2001', condition: '修過' },
    { courseId: 'CS3005', requiredCourseId: 'CS2003', condition: '修過' },
    { courseId: 'EE2001', requiredCourseId: 'EE1001', condition: '及格' },
    { courseId: 'EE2002', requiredCourseId: 'EE1002', condition: '修過' },
];

// ---------------------------------------------------------------------------
// 教室
// ---------------------------------------------------------------------------

export const rooms = [
    { id: 'E1-201', building: '工程一館', name: '工程一館 201', capacity: 60, accessible: true },
    { id: 'E1-305', building: '工程一館', name: '工程一館 305', capacity: 50, accessible: true },
    { id: 'CS-102', building: '資訊大樓', name: '資訊大樓 102 電腦教室', capacity: 45, accessible: true },
    { id: 'CS-B01', building: '資訊大樓', name: '資訊大樓 B01 電腦教室', capacity: 30, accessible: false },
    { id: 'M-204', building: '管理學院', name: '管理學院 204', capacity: 50, accessible: true },
    { id: 'M-310', building: '管理學院', name: '管理學院 310', capacity: 40, accessible: false },
    { id: 'EE-110', building: '電機館', name: '電機館 110', capacity: 50, accessible: false },
    { id: 'EE-215', building: '電機館', name: '電機館 215', capacity: 45, accessible: true },
    { id: 'G-301', building: '綜合教學大樓', name: '綜合教學大樓 301', capacity: 80, accessible: true },
    { id: 'G-405', building: '綜合教學大樓', name: '綜合教學大樓 405', capacity: 40, accessible: false },
    { id: 'GYM-1', building: '體育館', name: '體育館 羽球場', capacity: 30, accessible: true },
];

// ---------------------------------------------------------------------------
// 開課與課程大綱
// ---------------------------------------------------------------------------

/** 組出 18 週的每週進度（第 9 週期中、第 18 週期末；topics 為其餘 16 週的主題）。 */
function syllabus({ objective, topics, midterm = '期中考試', final = '期末考試', grading, textbooks }) {
    if (topics.length !== 16) throw new Error(`課程大綱需要 16 週的主題，實際為 ${topics.length} 週`);
    const weeks = [...topics.slice(0, 8), midterm, ...topics.slice(8), final];
    return {
        objective,
        weekly: weeks.map((topic, index) => `第 ${index + 1} 週：${topic}`).join('\n'),
        grading,
        textbooks,
    };
}

const slot = (day, periodStart, periodEnd = periodStart) => ({ day, periodStart, periodEnd });

/**
 * 開課。id 為內部識別碼；serial 為開課序號；code 為選課代碼。
 * restriction：{ deptIds?: string[], minGrade?: number }；null 表示無限修條件。
 * gradeSubmitted：本學期成績是否已送出（成績單與課程成績單用的假資料）。
 */
export const offerings = [
    {
        id: 'O01', serial: '1151-0001', code: '1101', courseId: 'CS2001', instructorId: 'T003', classGroupId: 'CSIE2A',
        division: '日間部', capacity: 45, minEnroll: 3, restriction: { deptIds: ['CSIE'] }, language: '中文', status: '公告',
        roomId: 'E1-201', slots: [slot(2, 3, 4), slot(4, 3)], gradeSubmitted: false,
        syllabus: syllabus({
            objective: '認識常用資料結構的設計原理與實作方式，能分析時間與空間複雜度，並依問題特性選擇合適的資料結構。',
            topics: ['課程介紹與複雜度分析', '陣列與字串', '鏈結串列', '堆疊及其應用', '佇列與雙向佇列', '遞迴與分治', '樹與二元樹走訪', '二元搜尋樹',
                '堆積與優先佇列', '平衡樹：AVL 樹', '雜湊表', '圖的表示法與走訪', '最短路徑', '最小生成樹', '排序演算法比較', '綜合複習與程式實作檢討'],
            grading: '平時作業 30%、期中考 30%、期末考 30%、出席與課堂參與 10%',
            textbooks: '教科書：Horowitz, Sahni & Anderson-Freed, Fundamentals of Data Structures in C, 2nd ed.\n參考書目：Weiss, Data Structures and Algorithm Analysis in C, 2nd ed.',
        }),
    },
    {
        id: 'O02', serial: '1151-0002', code: '1102', courseId: 'CS2002', instructorId: 'T002', classGroupId: 'CSIE2A',
        division: '日間部', capacity: 45, minEnroll: 3, restriction: null, language: '中文', status: '公告',
        roomId: 'E1-305', slots: [slot(1, 2, 4)], gradeSubmitted: true,
        syllabus: syllabus({
            objective: '建立資訊科學所需的數學基礎，培養邏輯推理與證明能力，並能運用集合、關係、圖論與計數方法描述及解決計算問題。',
            topics: ['命題邏輯', '述詞邏輯與量詞', '證明方法', '集合與函數', '數學歸納法', '遞迴定義與結構歸納', '計數原理與排列組合', '鴿籠原理與二項式定理',
                '遞迴關係式', '生成函數', '關係與其性質', '等價關係與偏序', '圖論基本概念', '樹與生成樹', '布林代數', '綜合複習'],
            grading: '作業 20%、小考 20%、期中考 30%、期末考 30%',
            textbooks: '教科書：Rosen, Discrete Mathematics and Its Applications, 8th ed.',
        }),
    },
    {
        id: 'O03', serial: '1151-0003', code: '1103', courseId: 'CS2003', instructorId: 'T001', classGroupId: 'CSIE2A',
        division: '日間部', capacity: 50, minEnroll: 3, restriction: null, language: '中文', status: '公告',
        roomId: 'E1-201', slots: [slot(3, 2, 4)], gradeSubmitted: true,
        syllabus: syllabus({
            objective: '理解向量空間與線性轉換的核心概念，熟悉矩陣運算、特徵值與正交性，並認識其在資料科學與工程上的應用。',
            topics: ['線性方程組與高斯消去法', '矩陣運算與反矩陣', '行列式', '向量空間與子空間', '線性獨立、基底與維度', '秩與零空間', '線性轉換', '座標變換',
                '內積與正交', 'Gram–Schmidt 正交化與 QR 分解', '最小平方法', '特徵值與特徵向量', '對角化', '對稱矩陣與二次型', '奇異值分解', '應用專題與複習'],
            grading: '作業 25%、期中考 35%、期末考 35%、課堂參與 5%',
            textbooks: '教科書：Strang, Introduction to Linear Algebra, 5th ed.\n參考書目：Lay, Linear Algebra and Its Applications, 6th ed.',
        }),
    },
    {
        id: 'O04', serial: '1151-0004', code: '1104', courseId: 'CS2004', instructorId: 'T003', classGroupId: null,
        division: '日間部', capacity: 4, minEnroll: 3, restriction: null, language: '中文', status: '公告',
        roomId: 'CS-B01', slots: [slot(4, 6, 8)], gradeSubmitted: false,
        syllabus: syllabus({
            objective: '以 Java 語言學習物件導向的分析與設計方法，能運用封裝、繼承、多型與常見設計模式撰寫結構良好的程式。本課程採小班實作教學，名額有限。',
            topics: ['課程介紹與開發環境', '類別與物件', '封裝與存取控制', '建構子與物件生命週期', '繼承', '多型與抽象類別', '介面', '例外處理',
                '泛型', '集合框架', 'Lambda 與串流', 'UML 類別圖', '設計原則：SOLID', '設計模式：工廠與策略', '設計模式：觀察者與裝飾者', '期末專題實作指導'],
            midterm: '期中上機考',
            final: '期末專題發表',
            grading: '實作練習 30%、期中上機考 25%、期末專題 35%、課堂參與 10%',
            textbooks: '教科書：Horstmann, Core Java, Volume I: Fundamentals, 12th ed.\n參考書目：Freeman & Robson, Head First Design Patterns, 2nd ed.',
        }),
    },
    {
        id: 'O05', serial: '1151-0005', code: '1105', courseId: 'CS2006', instructorId: 'T002', classGroupId: 'CSIE2A',
        division: '日間部', capacity: 50, minEnroll: 3, restriction: null, language: '中文', status: '公告',
        roomId: 'E1-201', slots: [slot(1, 6, 8)], gradeSubmitted: true,
        syllabus: syllabus({
            objective: '了解計算機的硬體組成與運作原理，包含指令集、處理器資料路徑、管線化與記憶體階層，建立軟硬體整合的系統觀。',
            topics: ['計算機抽象化與效能評估', '指令集架構', '組合語言程式', '程序呼叫與堆疊', '整數算術運算', '浮點數表示法與運算', '單週期處理器資料路徑', '控制單元設計',
                '管線化處理器', '資料危障與前饋', '控制危障與分支預測', '快取記憶體', '虛擬記憶體', '儲存裝置與輸出入', '平行處理器簡介', '綜合複習'],
            grading: '作業 25%、小考 15%、期中考 30%、期末考 30%',
            textbooks: '教科書：Patterson & Hennessy, Computer Organization and Design: The Hardware/Software Interface, RISC-V Edition, 2nd ed.',
        }),
    },
    {
        id: 'O06', serial: '1151-0006', code: '1106', courseId: 'CS1002', instructorId: 'T003', classGroupId: null,
        division: '日間部', capacity: 45, minEnroll: 3, restriction: null, language: '中文', status: '公告',
        roomId: 'CS-102', slots: [slot(2, 6, 8)], gradeSubmitted: false,
        syllabus: syllabus({
            objective: '學習以 C 語言撰寫程式解決問題，熟悉基本語法、流程控制、函式、陣列與指標，並養成良好的程式撰寫與除錯習慣。',
            topics: ['課程介紹與開發環境', '變數、資料型態與運算子', '輸入與輸出', '選擇結構', '迴圈結構', '函式', '陣列', '字串處理',
                '指標基礎', '指標與陣列', '動態記憶體配置', '結構與聯合', '檔案處理', '遞迴', '模組化程式設計與除錯技巧', '綜合練習'],
            midterm: '期中上機考',
            final: '期末上機考',
            grading: '每週上機練習 30%、作業 20%、期中上機考 25%、期末上機考 25%',
            textbooks: '教科書：Deitel & Deitel, C How to Program, 9th ed.\n參考書目：Kernighan & Ritchie, The C Programming Language, 2nd ed.',
        }),
    },
    {
        id: 'O07', serial: '1151-0007', code: '1107', courseId: 'CS3001', instructorId: 'T001', classGroupId: 'CSIE3A',
        division: '日間部', capacity: 45, minEnroll: 3, restriction: null, language: '中文', status: '公告',
        roomId: 'E1-305', slots: [slot(1, 6, 8)], gradeSubmitted: true,
        syllabus: syllabus({
            objective: '學習演算法的設計策略與分析技巧，能證明演算法的正確性、分析其效率，並了解計算複雜度的基本理論。',
            topics: ['漸近分析與遞迴式', '分治法', '排序下界與線性時間排序', '選擇問題與中位數', '動態規劃（一）', '動態規劃（二）', '貪婪演算法', '攤銷分析',
                '圖的走訪與拓撲排序', '最小生成樹', '單源最短路徑', '全點對最短路徑', '最大流', '字串比對', 'NP 完備性', '近似演算法'],
            grading: '作業 30%、期中考 30%、期末考 30%、程式解題練習 10%',
            textbooks: '教科書：Cormen, Leiserson, Rivest & Stein, Introduction to Algorithms, 4th ed.',
        }),
    },
    {
        id: 'O08', serial: '1151-0008', code: '1108', courseId: 'CS3002', instructorId: 'T002', classGroupId: 'CSIE3A',
        division: '日間部', capacity: 45, minEnroll: 3, restriction: { minGrade: 3 }, language: '中文', status: '公告',
        roomId: 'E1-305', slots: [slot(5, 2, 4)], gradeSubmitted: false,
        syllabus: syllabus({
            objective: '了解作業系統的設計原理，包含行程管理、記憶體管理、檔案系統與輸出入管理，並透過實作作業體驗系統程式設計。',
            topics: ['作業系統概觀', '系統呼叫與核心結構', '行程', '執行緒', 'CPU 排程', '行程同步', '死結', '同步問題實作',
                '主記憶體管理', '虛擬記憶體', '大量儲存結構', '檔案系統介面', '檔案系統實作', '輸出入系統', '保護與安全', '虛擬化與容器'],
            grading: '程式作業 30%、小考 10%、期中考 30%、期末考 30%',
            textbooks: '教科書：Silberschatz, Galvin & Gagne, Operating System Concepts, 10th ed.',
        }),
    },
    {
        id: 'O09', serial: '1151-0009', code: '1109', courseId: 'CS3003', instructorId: 'T001', classGroupId: null,
        division: '日間部', capacity: 40, minEnroll: 3, restriction: null, language: '中文', status: '公告',
        roomId: 'CS-102', slots: [slot(2, 2, 4)], gradeSubmitted: true,
        syllabus: syllabus({
            objective: '學習關聯式資料庫的理論與實務，能進行資料塑模、正規化與 SQL 查詢，並了解交易處理與索引的原理。',
            topics: ['資料庫系統概觀', '實體關係模型', '關聯式模型', '關聯代數', 'SQL 基礎查詢', 'SQL 進階查詢', '資料定義與完整性限制', '正規化',
                '索引與 B+ 樹', '查詢處理', '查詢最佳化', '交易與並行控制', '復原機制', 'NoSQL 資料庫概觀', '資料庫應用程式開發', '期末專題指導'],
            final: '期末專題發表',
            grading: '作業 25%、期中考 30%、期末專題 35%、課堂參與 10%',
            textbooks: '教科書：Silberschatz, Korth & Sudarshan, Database System Concepts, 7th ed.',
        }),
    },
    {
        id: 'O10', serial: '1151-0010', code: '1110', courseId: 'CS3004', instructorId: 'T001', classGroupId: null,
        division: '日間部', capacity: 45, minEnroll: 3, restriction: null, language: '中文', status: '公告',
        roomId: 'E1-305', slots: [slot(4, 7, 9)], gradeSubmitted: false,
        syllabus: syllabus({
            objective: '由上而下認識網際網路的分層架構與主要協定，了解資料如何在網路中傳輸，並具備基本的網路程式設計與封包分析能力。',
            topics: ['網路概觀與分層架構', '應用層：HTTP 與 Web', '應用層：DNS 與電子郵件', 'Socket 程式設計', '傳輸層：UDP 與可靠傳輸', '傳輸層：TCP', '壅塞控制', '封包分析實作',
                '網路層：IP 與位址規劃', '路由演算法', '路由協定', '軟體定義網路', '資料鏈結層與乙太網路', '無線與行動網路', '網路安全', '綜合複習'],
            grading: '作業與實驗 30%、期中考 30%、期末考 30%、出席 10%',
            textbooks: '教科書：Kurose & Ross, Computer Networking: A Top-Down Approach, 8th ed.',
        }),
    },
    {
        id: 'O11', serial: '1151-0011', code: '1111', courseId: 'CS3005', instructorId: 'T003', classGroupId: null,
        division: '日間部', capacity: 40, minEnroll: 3, restriction: { deptIds: ['CSIE'], minGrade: 3 }, language: '中文', status: '公告',
        roomId: 'CS-102', slots: [slot(3, 6, 8)], gradeSubmitted: false,
        syllabus: syllabus({
            objective: '認識機器學習的基本概念與常用模型，能以 Python 實作並評估監督式與非監督式學習方法，完成一項資料分析專題。',
            topics: ['機器學習概觀', '線性迴歸', '邏輯迴歸', '模型評估與交叉驗證', '正則化', '決策樹與隨機森林', '支援向量機', '最近鄰居法與貝氏分類',
                '分群', '降維與主成分分析', '類神經網路基礎', '反向傳播', '卷積神經網路簡介', '模型調校實務', '機器學習的倫理議題', '期末專題指導'],
            final: '期末專題發表',
            grading: '作業 30%、期中考 25%、期末專題 35%、課堂參與 10%',
            textbooks: '教科書：Géron, Hands-On Machine Learning with Scikit-Learn, Keras, and TensorFlow, 3rd ed.\n參考書目：Bishop, Pattern Recognition and Machine Learning.',
        }),
    },
    {
        id: 'O12', serial: '1151-0012', code: '1112', courseId: 'CS2005', instructorId: 'T002', classGroupId: null,
        division: '日間部', capacity: 5, minEnroll: 3, restriction: null, language: '中文', status: '公告',
        roomId: 'CS-B01', slots: [slot(3, 6, 7)], gradeSubmitted: false,
        syllabus: syllabus({
            objective: '學習以 HTML、CSS 與 JavaScript 建置互動式網頁，了解前端與後端的分工，並能獨立完成一個小型網站。本課程採小班實作教學。',
            topics: ['全球資訊網與 HTTP', 'HTML 語意標記', 'CSS 選擇器與盒模型', '版面配置：Flexbox 與 Grid', '響應式設計', 'JavaScript 基礎', 'DOM 操作與事件', '表單與驗證',
                '非同步程式設計與 Fetch', '模組化與開發工具', '網頁無障礙', '瀏覽器儲存機制', '後端 API 串接', '網站安全基礎', '網站部署', '期末作品指導'],
            midterm: '期中作品檢核',
            final: '期末作品發表',
            grading: '每週實作 40%、期中作品 20%、期末作品 30%、同儕互評 10%',
            textbooks: '自編講義。\n參考資料：MDN Web Docs。',
        }),
    },
    {
        id: 'O13', serial: '1151-0013', code: '1201', courseId: 'IM2001', instructorId: 'T004', classGroupId: 'IM2A',
        division: '日間部', capacity: 50, minEnroll: 3, restriction: null, language: '中文', status: '公告',
        roomId: 'M-204', slots: [slot(2, 6, 8)], gradeSubmitted: true,
        syllabus: syllabus({
            objective: '了解資訊系統在組織中扮演的角色，認識企業常見的資訊系統類型，並能從管理角度評估資訊科技的導入與效益。',
            topics: ['資訊系統與組織', '資訊科技與競爭策略', '資訊倫理與隱私', '資訊科技基礎建設', '資料庫與商業智慧', '電信、網路與無線科技', '資訊安全管理', '企業資源規劃系統',
                '供應鏈管理系統', '顧客關係管理系統', '電子商務', '知識管理與人工智慧', '決策支援系統', '系統開發與專案管理', '全球化資訊系統', '個案報告指導'],
            final: '期末個案發表',
            grading: '個案討論 25%、期中考 25%、期末個案報告 35%、課堂參與 15%',
            textbooks: '教科書：Laudon & Laudon, Management Information Systems: Managing the Digital Firm, 17th ed.',
        }),
    },
    {
        id: 'O14', serial: '1151-0014', code: '1202', courseId: 'IM2002', instructorId: 'T005', classGroupId: 'IM2A',
        division: '日間部', capacity: 40, minEnroll: 3, restriction: { deptIds: ['IM'] }, language: '中文', status: '公告',
        roomId: 'M-204', slots: [slot(4, 2, 4)], gradeSubmitted: false,
        syllabus: syllabus({
            objective: '學習資訊系統開發的生命週期與分析設計方法，能運用 UML 進行需求分析與系統塑模，並以小組完成一份系統分析文件。',
            topics: ['系統開發生命週期', '專案啟動與可行性分析', '需求蒐集技術', '使用案例塑模', '活動圖與流程塑模', '類別圖與領域模型', '循序圖', '狀態圖',
                '系統架構設計', '資料庫設計', '使用者介面設計', '敏捷開發方法', '測試策略', '系統導入與維護', '分析文件撰寫', '小組專題指導'],
            final: '期末專題發表',
            grading: '個人作業 20%、期中考 25%、小組專題 45%、課堂參與 10%',
            textbooks: '教科書：Dennis, Wixom & Tegarden, Systems Analysis and Design: An Object-Oriented Approach with UML, 6th ed.',
        }),
    },
    {
        id: 'O15', serial: '1151-0015', code: '1203', courseId: 'IM2003', instructorId: 'T005', classGroupId: 'IM2A',
        division: '日間部', capacity: 50, minEnroll: 3, restriction: null, language: '中文', status: '公告',
        roomId: 'M-204', slots: [slot(3, 2, 4)], gradeSubmitted: true,
        syllabus: syllabus({
            objective: '建立敘述統計與推論統計的基本觀念，能運用統計方法整理資料、進行估計與檢定，並正確解讀分析結果。',
            topics: ['統計學概觀與資料類型', '敘述統計與圖表', '機率基本概念', '離散型機率分配', '連續型機率分配', '抽樣與抽樣分配', '點估計與區間估計', '假設檢定基本概念',
                '單一母體檢定', '兩母體比較', '變異數分析', '卡方檢定', '簡單線性迴歸', '複迴歸', '無母數方法', '統計軟體實作與複習'],
            grading: '作業 20%、小考 15%、期中考 30%、期末考 35%',
            textbooks: '教科書：Anderson, Sweeney & Williams, Statistics for Business and Economics, 14th ed.',
        }),
    },
    {
        id: 'O16', serial: '1151-0016', code: '1204', courseId: 'IM3001', instructorId: 'T004', classGroupId: null,
        division: '日間部', capacity: 40, minEnroll: 5, restriction: null, language: '英文', status: '公告',
        roomId: 'M-310', slots: [slot(5, 6, 8)], gradeSubmitted: false,
        syllabus: syllabus({
            objective: '了解電子商務的商業模式、技術基礎與行銷策略，並透過個案分析探討數位平台的經營議題。本課程以英文授課。',
            topics: ['電子商務概觀', '商業模式與營收模式', '電子商務基礎建設', '網站與行動應用建置', '電子商務安全與支付系統', '網路行銷概念', '社群、行動與在地行銷', '電子商務的倫理與法律議題',
                '線上零售與服務', '線上內容與媒體', '社群網路與平台經濟', 'B2B 電子商務', '跨境電商', '數據分析與個人化', '新興科技與未來趨勢', '小組提案指導'],
            final: '期末小組提案',
            grading: '個案分析 30%、期中考 25%、期末小組提案 35%、課堂參與 10%',
            textbooks: '教科書：Laudon & Traver, E-commerce: Business, Technology, Society, 17th ed.',
        }),
    },
    {
        id: 'O17', serial: '1151-0017', code: '1301', courseId: 'EE1001', instructorId: 'T006', classGroupId: null,
        division: '日間部', capacity: 50, minEnroll: 3, restriction: null, language: '中文', status: '公告',
        roomId: 'EE-110', slots: [slot(1, 2, 4)], gradeSubmitted: false,
        syllabus: syllabus({
            objective: '學習電路的基本定律與分析方法，能分析直流、暫態與交流穩態電路，奠定電子與電機專業課程的基礎。',
            topics: ['電路變數與元件', '歐姆定律與克希荷夫定律', '節點分析法', '網目分析法', '重疊定理與電源轉換', '戴維寧與諾頓等效電路', '運算放大器', '電容與電感',
                '一階電路暫態響應', '二階電路暫態響應', '弦波與相量', '交流穩態分析', '交流功率', '三相電路', '頻率響應與諧振', '綜合複習'],
            grading: '作業 20%、小考 20%、期中考 30%、期末考 30%',
            textbooks: '教科書：Alexander & Sadiku, Fundamentals of Electric Circuits, 7th ed.',
        }),
    },
    {
        id: 'O18', serial: '1151-0018', code: '1302', courseId: 'EE2002', instructorId: 'T007', classGroupId: 'EE2A',
        division: '日間部', capacity: 45, minEnroll: 3, restriction: null, language: '中文', status: '公告',
        roomId: 'EE-215', slots: [slot(3, 6, 8)], gradeSubmitted: true,
        syllabus: syllabus({
            objective: '學習工程上常用的數學工具，包含常微分方程、拉普拉斯轉換與傅立葉分析，並能用以描述與求解工程問題。',
            topics: ['一階常微分方程', '可分離與線性方程', '二階線性常微分方程', '未定係數法與參數變異法', '高階線性方程', '冪級數解法', '拉普拉斯轉換', '拉普拉斯反轉換與應用',
                '聯立微分方程', '向量微分', '向量積分定理', '傅立葉級數', '傅立葉積分與轉換', '偏微分方程簡介', '波動方程與熱傳方程', '綜合複習'],
            grading: '作業 15%、小考 25%、期中考 30%、期末考 30%',
            textbooks: '教科書：Kreyszig, Advanced Engineering Mathematics, 10th ed.',
        }),
    },
    {
        id: 'O19', serial: '1151-0019', code: '1303', courseId: 'EE2001', instructorId: 'T006', classGroupId: 'EE2A',
        division: '日間部', capacity: 45, minEnroll: 3, restriction: null, language: '中文', status: '公告',
        roomId: 'EE-110', slots: [slot(4, 2, 4)], gradeSubmitted: false,
        syllabus: syllabus({
            objective: '認識半導體元件的物理特性與電路模型，學習二極體與電晶體放大器的分析及設計方法。',
            topics: ['半導體物理簡介', 'PN 接面與二極體', '二極體電路應用', '雙極性接面電晶體', 'BJT 偏壓電路', 'BJT 小訊號模型', 'BJT 放大器組態', '金氧半場效電晶體',
                'MOSFET 偏壓電路', 'MOSFET 小訊號模型', 'MOSFET 放大器組態', '頻率響應', '多級放大器', '差動放大器', '運算放大器電路', '綜合複習'],
            grading: '作業 20%、小考 20%、期中考 30%、期末考 30%',
            textbooks: '教科書：Sedra & Smith, Microelectronic Circuits, 8th ed.',
        }),
    },
    {
        id: 'O20', serial: '1151-0020', code: '1304', courseId: 'EE2003', instructorId: 'T007', classGroupId: 'EE2A',
        division: '日間部', capacity: 45, minEnroll: 3, restriction: { deptIds: ['EE'] }, language: '中文', status: '公告',
        roomId: 'EE-215', slots: [slot(5, 2, 4)], gradeSubmitted: true,
        syllabus: syllabus({
            objective: '學習數位系統的基本原理，能運用布林代數與卡諾圖化簡邏輯函數，並設計組合邏輯與循序邏輯電路。',
            topics: ['數字系統與編碼', '布林代數與邏輯閘', '卡諾圖化簡', '組合邏輯設計', '加法器與比較器', '解碼器與多工器', '可程式邏輯元件', '硬體描述語言簡介',
                '閂鎖器與正反器', '循序邏輯分析', '有限狀態機設計', '暫存器', '計數器', '記憶體元件', '時序分析', '綜合設計練習'],
            grading: '作業 20%、實習 20%、期中考 30%、期末考 30%',
            textbooks: '教科書：Mano & Ciletti, Digital Design, 6th ed.',
        }),
    },
    {
        id: 'O21', serial: '1151-0021', code: '1901', courseId: 'GE1001', instructorId: 'T008', classGroupId: null,
        division: '日間部', capacity: 60, minEnroll: 3, restriction: null, language: '中文', status: '公告',
        roomId: 'G-301', slots: [slot(5, 3, 4)], gradeSubmitted: true,
        syllabus: syllabus({
            objective: '透過經典與當代文學作品的閱讀與討論，引導學生思考自我、情感、家庭與社會等生命課題，提升閱讀、表達與同理的能力。',
            topics: ['課程導論：為什麼讀文學', '成長與自我追尋', '親情書寫', '愛情的多重樣貌', '友誼與孤獨', '飲食與記憶', '旅行與地方感', '自然書寫',
                '職場與勞動', '疾病與照護', '老年與死亡', '戰爭與遷徙', '性別與身體', '臺灣當代小說選讀', '現代詩選讀', '創作分享與回饋'],
            midterm: '期中報告繳交與討論',
            final: '期末創作發表',
            grading: '課堂討論 20%、閱讀札記 30%、期中報告 20%、期末創作 30%',
            textbooks: '自編選文講義。\n參考書目：楊牧《一首詩的完成》、白先勇《臺北人》。',
        }),
    },
    {
        id: 'O22', serial: '1151-0022', code: '1902', courseId: 'GE1002', instructorId: 'T008', classGroupId: null,
        division: '日間部', capacity: 60, minEnroll: 3, restriction: null, language: '中文', status: '公告',
        roomId: 'G-301', slots: [slot(4, 1, 2)], gradeSubmitted: false,
        syllabus: syllabus({
            objective: '認識全球與臺灣面臨的環境議題，理解永續發展目標（SDGs）的內涵，培養以跨領域觀點思考並採取行動的能力。',
            topics: ['永續發展的概念與歷程', '聯合國永續發展目標', '氣候變遷的科學基礎', '淨零排放與能源轉型', '水資源管理', '空氣污染與健康', '廢棄物與循環經濟', '生物多樣性',
                '糧食與永續農業', '永續城市與交通', '海洋保育', '環境正義', '企業永續與 ESG', '環境政策與公民參與', '校園永續行動規劃', '小組行動方案指導'],
            final: '期末小組行動方案發表',
            grading: '課堂參與 15%、議題短評 25%、期中考 25%、小組行動方案 35%',
            textbooks: '自編講義。\n參考書目：Sachs《永續發展新紀元》。',
        }),
    },
    {
        id: 'O23', serial: '1151-0023', code: '1903', courseId: 'GE1003', instructorId: 'T008', classGroupId: null,
        division: '日間部', capacity: 3, minEnroll: 3, restriction: null, language: '中文', status: '公告',
        roomId: 'G-405', slots: [slot(3, 8, 9)], gradeSubmitted: false,
        syllabus: syllabus({
            objective: '藉由不同地區與類型的電影作品，學習影像語言的基本分析方法，並探討電影如何反映及形塑社會文化。本課程採小班討論，名額有限。',
            topics: ['課程導論與電影語言', '鏡頭、場面調度與剪接', '聲音與配樂', '類型電影', '臺灣新電影', '香港電影', '日本電影', '韓國電影',
                '好萊塢與全球化', '歐洲作者電影', '紀錄片的真實與建構', '動畫電影', '電影中的性別', '電影中的城市', '影展與產業', '影評寫作指導'],
            midterm: '期中影評繳交與討論',
            final: '期末分組報告',
            grading: '課堂討論 25%、影評兩篇 40%、期末分組報告 35%',
            textbooks: '自編講義。\n參考書目：Bordwell & Thompson, Film Art: An Introduction, 12th ed.',
        }),
    },
    {
        id: 'O24', serial: '1151-0024', code: '1904', courseId: 'GE1004', instructorId: 'T009', classGroupId: null,
        division: '日間部', capacity: 30, minEnroll: 3, restriction: null, language: '中文', status: '公告',
        roomId: 'GYM-1', slots: [slot(1, 8, 9)], gradeSubmitted: true,
        syllabus: syllabus({
            objective: '學習羽球運動的基本技術、規則與戰術，養成規律運動的習慣，並培養運動安全觀念與團隊合作精神。',
            topics: ['課程介紹與運動安全', '握拍與基本步法', '正手發球', '反手發球', '高遠球', '切球與吊球', '殺球', '網前小球',
                '平抽球', '單打規則與戰術', '雙打規則與輪轉', '雙打戰術演練', '體適能檢測', '分組循環賽（一）', '分組循環賽（二）', '分組循環賽（三）'],
            midterm: '期中技能測驗',
            final: '期末技能測驗與學習回顧',
            grading: '出席與學習態度 40%、技能測驗 40%、體適能與比賽表現 20%',
            textbooks: '自編講義。\n參考資料：中華民國羽球協會《羽球規則》。',
        }),
    },
];

// ---------------------------------------------------------------------------
// 成績（假資料）
// ---------------------------------------------------------------------------

/**
 * 上一個學年期（114 學年度第 2 學期）的修課成績（百分制，60 分及格）。
 * 這份紀錄同時是擋修判斷用的「已修過課程」：有紀錄＝修過；分數 ≥ 60＝及格。
 */
function pastGrades(termId, courseIds, table) {
    return Object.entries(table).flatMap(([studentId, scores]) =>
        scores.map((score, index) => ({ studentId, termId, courseId: courseIds[index], score })));
}

export const transcripts = [
    // 資工二甲：計算機概論、程式設計、微積分、英文閱讀與寫作
    ...pastGrades('114-2', ['CS1001', 'CS1002', 'EE1002', 'GE1005'], {
        B11405001: [88, 85, 76, 82],
        B11405002: [93, 91, 84, 90],
        B11405003: [74, 68, 58, 71], // 微積分不及格
        B11405004: [81, 77, 88, 86],
        B11405005: [66, 52, 61, 73], // 程式設計不及格（修過但未及格）
    }),
    // 資工三甲：資料結構、離散數學、線性代數、英文閱讀與寫作
    ...pastGrades('114-2', ['CS2001', 'CS2002', 'CS2003', 'GE1005'], {
        B11305001: [90, 86, 83, 88],
        B11305002: [72, 64, 69, 75],
        B11305003: [84, 79, 91, 80],
    }),
    // 資管二甲：程式設計、管理學、微積分、英文閱讀與寫作
    ...pastGrades('114-2', ['CS1002', 'IM1001', 'EE1002', 'GE1005'], {
        B11406001: [80, 85, 70, 78],
        B11406002: [75, 90, 82, 92],
        B11406003: [48, 72, 63, 67], // 程式設計不及格
    }),
    // 電機二甲：電路學、微積分、計算機概論、英文閱讀與寫作
    ...pastGrades('114-2', ['EE1001', 'EE1002', 'CS1001', 'GE1005'], {
        B11403001: [87, 92, 80, 85],
        B11403002: [70, 66, 74, 62],
        B11403003: [52, 60, 71, 77], // 電路學不及格
    }),
];

/**
 * 本學期已送出的成績：{ 開課 id: { 學號: 分數 } }。
 * 只有 gradeSubmitted 為 true 的開課有成績；其餘（以及示範過程中新選上的學生）一律視為「未送出」。
 */
export const currentScores = {
    O02: { B11405001: 81, B11405002: 92, B11405003: 63, B11405004: 78, B11405005: 55 },
    O03: { B11405001: 74, B11405002: 88, B11405003: 70, B11405004: 85, B11405005: 60 },
    O05: { B11405002: 90, B11405003: 66, B11405004: 79 },
    O07: { B11305001: 87, B11305002: 58, B11305003: 76 },
    O09: { B11305001: 91, B11305002: 73, B11305003: 80, B11406001: 77, B11406002: 84 },
    O13: { B11406001: 82, B11406002: 93, B11406003: 68 },
    O15: { B11406001: 71, B11406002: 86, B11406003: 57 },
    O18: { B11403001: 89, B11403002: 62, B11403003: 67 },
    O20: { B11403001: 94, B11403002: 75, B11403003: 70 },
    O21: { B11405001: 88, B11405002: 95, B11405005: 72, B11406001: 80, B11406003: 78 },
    O24: { B11405005: 85, B11406002: 90, B11406003: 82, B11403001: 88, B11403002: 79, B11403003: 92 },
};

// ---------------------------------------------------------------------------
// 初始狀態（會異動、寫入 storage）
// ---------------------------------------------------------------------------

/** 初選分發結果公告時間；加退選自 2026/09/14（開學日）開始。 */
const ASSIGNED_AT = '2026-09-09T10:00:00';

/** 初始選課：學號 → [開課 id, 選課方式?, 時間?]；未註明者為「分發」。 */
const enrollmentPlan = [
    ['B11405001', [['O01'], ['O02'], ['O03'], ['O04'], ['O21'], ['O22', '加選', '2026-09-14T09:05:00']]],
    ['B11405002', [['O01'], ['O02'], ['O03'], ['O05'], ['O21'], ['O23'], ['O12', '加選', '2026-09-14T09:10:00']]],
    ['B11405003', [['O01'], ['O02'], ['O03'], ['O04'], ['O05'], ['O22'], ['O12', '加選', '2026-09-14T10:32:00']]],
    ['B11405004', [['O01'], ['O02'], ['O03'], ['O04'], ['O05'], ['O22'], ['O23']]],
    ['B11405005', [['O02'], ['O03'], ['O04'], ['O21'], ['O24'], ['O06', '加選', '2026-09-14T11:20:00']]],
    ['B11305001', [['O07'], ['O08'], ['O09'], ['O10'], ['O11']]],
    ['B11305002', [['O07'], ['O08'], ['O09'], ['O10'], ['O23']]],
    ['B11305003', [['O07'], ['O08'], ['O09'], ['O11'], ['O22'], ['O10', '加選', '2026-09-14T13:15:00']]],
    ['B11406001', [['O13'], ['O14'], ['O15'], ['O21'], ['O09', '加選', '2026-09-14T09:40:00'], ['O12', '加選', '2026-09-14T09:42:00']]],
    ['B11406002', [['O13'], ['O14'], ['O15'], ['O16'], ['O24'], ['O09', '加選', '2026-09-14T14:05:00']]],
    ['B11406003', [['O13'], ['O14'], ['O15'], ['O16'], ['O21'], ['O24']]],
    ['B11403001', [['O18'], ['O19'], ['O20'], ['O24'], ['O06', '加選', '2026-09-15T09:30:00']]],
    ['B11403002', [['O18'], ['O19'], ['O20'], ['O24'], ['O06', '加選', '2026-09-15T09:31:00']]],
    ['B11403003', [['O17'], ['O18'], ['O20'], ['O24'], ['O06', '加選', '2026-09-15T10:02:00']]],
];

/** 沒有時區的日期時間字串視為當地時間，統一轉成 ISO（UTC）儲存。 */
const iso = (local) => new Date(local).toISOString();
const seqId = (prefix, n) => `${prefix}-${String(n).padStart(4, '0')}`;

export function createInitialState() {
    const enrollments = [];
    for (const [studentId, items] of enrollmentPlan) {
        for (const [offeringId, method = '分發', at = ASSIGNED_AT] of items) {
            const stamp = iso(at);
            enrollments.push({
                id: seqId('E', enrollments.length + 1),
                studentId,
                offeringId,
                method,
                status: '已選',
                createdAt: stamp,
                changedAt: stamp,
            });
        }
    }

    // 〈物件導向程式設計〉（O04，上限 4 人）已額滿，兩位候補。
    const waitlist = [
        { id: 'W-0001', studentId: 'B11405002', offeringId: 'O04', status: '候補中', createdAt: iso('2026-09-14T09:12:00'), changedAt: iso('2026-09-14T09:12:00') },
        { id: 'W-0002', studentId: 'B11406002', offeringId: 'O04', status: '候補中', createdAt: iso('2026-09-14T14:08:00'), changedAt: iso('2026-09-14T14:08:00') },
    ];

    // 一筆審核中的加簽申請：蔡宗翰（資管二甲）向張文華老師申請加簽〈物件導向程式設計〉。
    const requests = [
        {
            id: 'R-0001',
            type: 'override',
            studentId: 'B11406001',
            offeringId: 'O04',
            enrollmentId: null,
            reason: '本學期專題需要以 Java 開發系統，想先修習物件導向程式設計打好基礎，但課程已額滿，懇請老師同意加簽。',
            status: '審核中',
            createdAt: iso('2026-09-15T14:20:00'),
            closedAt: null,
            steps: [{ seq: 1, role: '授課教師', assigneeId: 'T003', result: null, comment: '', at: null }],
        },
    ];

    const notificationSeed = [
        ['B11405001', '初選分發結果已公布', '你有 5 門課程分發成功，請於加退選期間確認選課清單。', '2026-09-09T10:00:00', true],
        ['T002', '加退選開始', '115 學年度第 1 學期加退選已開始，若有學生申請加簽或停修，系統會另行通知。', '2026-09-14T08:00:00', false],
        ['T003', '加退選開始', '115 學年度第 1 學期加退選已開始，若有學生申請加簽或停修，系統會另行通知。', '2026-09-14T08:00:00', true],
        ['T001', '加退選開始', '115 學年度第 1 學期加退選已開始，若有學生申請加簽或停修，系統會另行通知。', '2026-09-14T08:00:00', false],
        ['A001', '選課階段已切換', '選課階段已切換為「加退選」。', '2026-09-14T08:00:00', true],
        ['B11405001', '加退選已開放', '115 學年度第 1 學期加退選已開放，請留意學分上限 25 學分、下限 12 學分。', '2026-09-14T08:00:00', false],
        ['B11405002', '候補登記成功', '你已登記候補〈物件導向程式設計〉，目前為候補第 1 位；有名額釋出時系統會自動遞補並通知你。', '2026-09-14T09:12:00', false],
        ['B11406002', '候補登記成功', '你已登記候補〈物件導向程式設計〉，目前為候補第 2 位；有名額釋出時系統會自動遞補並通知你。', '2026-09-14T14:08:00', false],
        ['B11406001', '加簽申請已送出', '你申請加簽〈物件導向程式設計〉（申請編號 R-0001），已送交授課教師張文華審核。', '2026-09-15T14:20:00', true],
        ['T003', '加簽申請待審核', '蔡宗翰（資管二甲）申請加簽〈物件導向程式設計〉（申請編號 R-0001），請審核。', '2026-09-15T14:20:00', false],
    ];
    const notifications = notificationSeed.map(([personId, title, message, at, read], index) => ({
        id: seqId('N', index + 1),
        personId,
        title,
        message,
        at: iso(at),
        read,
    }));

    return {
        version: SEED_VERSION,
        session: { loggedIn: false, identityId: null },
        phase: initialPhase,
        enrollments,
        waitlist,
        requests,
        confirmations: [],
        notifications,
        counters: {
            enrollment: enrollments.length,
            waitlist: waitlist.length,
            request: requests.length,
            confirmation: 0,
            notification: notifications.length,
        },
    };
}
