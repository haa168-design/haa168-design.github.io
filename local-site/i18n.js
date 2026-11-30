/* Languages, currency, toasts and motion for Team Desk. Add a language by adding one entry to D and LANGS. */
const LANGS = { en: "English", km: "ខ្មែរ", zh: "中文" };
let LANG = localStorage.getItem("td_lang") || "en", CUR = localStorage.getItem("td_cur") || "USD", RATE = +localStorage.getItem("td_rate") || 4100, REP = null;
const D = {
  km: {
    "Today": "ថ្ងៃនេះ", "Attendance": "វត្តមាន", "Leave": "ច្បាប់", "Report": "របាយការណ៍", "Staff": "បុគ្គលិក", "Loans": "ប្រាក់កម្ចី", "Tasks": "ការងារ", "Settings": "ការកំណត់",
    "Present": "មកធ្វើការ", "Late": "យឺត", "Absent": "អវត្តមាន", "On leave": "ឈប់សម្រាក", "Not marked": "មិនទាន់កត់ត្រា", "Mark unmarked staff as present": "កត់ត្រាអ្នកមិនទាន់កត់ថាមកធ្វើការ",
    "Leave requests": "សំណើច្បាប់", "Approve": "អនុម័ត", "Reject": "បដិសេធ", "pending": "រង់ចាំ", "approved": "បានអនុម័ត", "rejected": "បដិសេធ",
    "Monthly report": "របាយការណ៍ប្រចាំខែ", "Month": "ខែ", "Print": "បោះពុម្ព", "Export CSV": "ទាញយក CSV", "Attendance rate": "អត្រាវត្តមាន", "Total salary": "សរុបប្រាក់ខែ", "Left to pay": "នៅសល់ត្រូវបើក",
    "Loans given": "ប្រាក់កម្ចីបានផ្ដល់", "Loans owed": "ប្រាក់កម្ចីនៅជំពាក់", "Hours worked": "ម៉ោងធ្វើការ", "Base salary": "ប្រាក់ខែគោល", "Loan repayment": "ការសងប្រាក់កម្ចី", "Loan balance": "ប្រាក់កម្ចីនៅសល់",
    "OT hours": "ម៉ោងបន្ថែម", "Bonus": "រង្វាន់", "Other deduction": "ការកាត់ផ្សេងៗ", "Save changes": "រក្សាទុកការកែប្រែ", "Mark as paid": "កត់ត្រាថាបានបើក", "✓ Paid": "✓ បានបើក",
    "Add staff": "បន្ថែមបុគ្គលិក", "Name": "ឈ្មោះ", "Phone": "ទូរស័ព្ទ", "Save staff": "រក្សាទុកបុគ្គលិក", "Salary": "ប្រាក់ខែ", "Reset PIN": "កំណត់ PIN ឡើងវិញ", "Deactivate": "បិទ", "Reactivate": "បើកវិញ",
    "New loan": "ប្រាក់កម្ចីថ្មី", "Repay per month": "សងក្នុងមួយខែ", "Date": "កាលបរិច្ឆេទ", "Note": "កំណត់ចំណាំ", "Save loan": "រក្សាទុកប្រាក់កម្ចី", "Delete": "លុប",
    "Work plans": "ផែនការការងារ", "New task": "ការងារថ្មី", "Task": "ការងារ", "Assign to": "ប្រគល់ឱ្យ", "Due": "ផុតកំណត់", "Add task": "បន្ថែមការងារ", "To do": "ត្រូវធ្វើ", "In progress": "កំពុងធ្វើ", "Done": "រួចរាល់",
    "Shop and rules": "ហាង និងច្បាប់", "Late after (HH:MM)": "យឺតក្រោយម៉ោង (HH:MM)", "Use my current location": "ប្រើទីតាំងបច្ចុប្បន្នរបស់ខ្ញុំ", "Save settings": "រក្សាទុកការកំណត់", "Recent changes": "ការផ្លាស់ប្តូរថ្មីៗ",
    "Log out": "ចាកចេញ", "Log in": "ចូលគណនី", "PIN": "លេខ PIN", "Check in": "ចូលធ្វើការ", "Check out": "ចេញពីធ្វើការ", "My pay this month": "ប្រាក់ខែខ្ញុំខែនេះ", "My tasks": "ការងាររបស់ខ្ញុំ",
    "Ask for leave": "ស្នើសុំច្បាប់", "Send request": "ផ្ញើសំណើ", "Annual": "ប្រចាំឆ្នាំ", "Sick": "ឈឺ", "Unpaid": "គ្មានប្រាក់ខែ", "Net salary": "ប្រាក់ខែសុទ្ធ", "Saved": "បានរក្សាទុក",
    "Add your staff first in the Staff tab.": "សូមបន្ថែមបុគ្គលិកជាមុននៅផ្ទាំងបុគ្គលិក។", "present": "មកធ្វើការ", "late": "យឺត", "absent": "អវត្តមាន"
  },
  zh: {
    "Today": "今天", "Attendance": "考勤", "Leave": "请假", "Report": "报表", "Staff": "员工", "Loans": "借款", "Tasks": "任务", "Settings": "设置",
    "Present": "出勤", "Late": "迟到", "Absent": "缺勤", "On leave": "休假中", "Not marked": "未标记", "Mark unmarked staff as present": "将未标记的员工标为出勤",
    "Leave requests": "请假申请", "Approve": "批准", "Reject": "拒绝", "pending": "待处理", "approved": "已批准", "rejected": "已拒绝",
    "Monthly report": "月度报表", "Month": "月份", "Print": "打印", "Export CSV": "导出 CSV", "Attendance rate": "出勤率", "Total salary": "工资总额", "Left to pay": "待发放",
    "Loans given": "已借出", "Loans owed": "未还借款", "Hours worked": "工时", "Base salary": "基本工资", "Loan repayment": "借款还款", "Loan balance": "借款余额",
    "OT hours": "加班小时", "Bonus": "奖金", "Other deduction": "其他扣款", "Save changes": "保存修改", "Mark as paid": "标记已发放", "✓ Paid": "✓ 已发放",
    "Add staff": "添加员工", "Name": "姓名", "Phone": "电话", "Save staff": "保存员工", "Salary": "工资", "Reset PIN": "重置 PIN", "Deactivate": "停用", "Reactivate": "启用",
    "New loan": "新借款", "Repay per month": "每月还款", "Date": "日期", "Note": "备注", "Save loan": "保存借款", "Delete": "删除",
    "Work plans": "工作计划", "New task": "新任务", "Task": "任务", "Assign to": "分配给", "Due": "截止", "Add task": "添加任务", "To do": "待办", "In progress": "进行中", "Done": "已完成",
    "Shop and rules": "店铺与规则", "Late after (HH:MM)": "迟到时间 (HH:MM)", "Use my current location": "使用当前位置", "Save settings": "保存设置", "Recent changes": "最近更改",
    "Log out": "退出登录", "Log in": "登录", "PIN": "PIN 码", "Check in": "上班打卡", "Check out": "下班打卡", "My pay this month": "我本月的工资", "My tasks": "我的任务",
    "Ask for leave": "申请请假", "Send request": "提交申请", "Annual": "年假", "Sick": "病假", "Unpaid": "无薪假", "Net salary": "实发工资", "Saved": "已保存",
    "Add your staff first in the Staff tab.": "请先在员工页添加员工。", "present": "出勤", "late": "迟到", "absent": "缺勤"
  }
};
const PAT = {
  km: [[/^Hi (.+)$/, "សួស្តី $1"], [/^⚠ (\d+) leave request\(s\) waiting\..*$/, "⚠ មានសំណើច្បាប់ $1 កំពុងរង់ចាំ។"]],
  zh: [[/^Hi (.+)$/, "你好，$1"], [/^⚠ (\d+) leave request\(s\) waiting\..*$/, "⚠ 有 $1 条请假申请待处理。"]]
};
const tr1 = s => (D[LANG] && D[LANG][s]) || s;
function fmt(n) { n = +n || 0; const s = n < 0 ? "-" : "", a = Math.abs(n); return s + (CUR === "KHR" ? "៛" + (Math.round(a * RATE / 100) * 100).toLocaleString("en-US") : "$" + a.toFixed(2)); }
function setRate(v) { RATE = +v > 0 ? +v : 4100; localStorage.setItem("td_rate", RATE); }
function translate(root) {
  if (LANG === "en") return;
  const d = D[LANG], pats = PAT[LANG] || [], w = document.createTreeWalker(root, 4), list = []; let n;
  while ((n = w.nextNode())) if (!/^(SCRIPT|STYLE)$/.test(n.parentNode.tagName)) list.push(n);
  list.forEach(n => {
    const k = n.nodeValue.trim(); if (!k) return;
    let v = d[k]; if (!v) for (const p of pats) if (p[0].test(k)) { v = k.replace(p[0], p[1]); break; }
    if (v) n.nodeValue = n.nodeValue.replace(k, v);
  });
  root.querySelectorAll("[placeholder]").forEach(e => { const v = d[e.getAttribute("placeholder")]; if (v) e.placeholder = v; });
}
function toast(m, bad) {
  const e = document.createElement("div"); e.className = "toast" + (bad ? " bad" : ""); e.textContent = m; document.body.appendChild(e);
  setTimeout(() => { e.style.transition = "opacity .3s"; e.style.opacity = 0; setTimeout(() => e.remove(), 300); }, 2200);
}
function countUp() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  document.querySelectorAll(".stat b,.big").forEach(el => {
    const t = el.textContent, m = t.match(/\d[\d,]*\.?\d*/); if (!m) return;
    const to = parseFloat(m[0].replace(/,/g, "")), dec = (m[0].split(".")[1] || "").length, t0 = performance.now();
    const f = now => { const p = Math.min(1, (now - t0) / 700), v = to * (1 - Math.pow(1 - p, 3)); el.textContent = t.replace(m[0], v.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec })); if (p < 1) requestAnimationFrame(f); };
    requestAnimationFrame(f);
  });
}
function afterDraw() {
  translate(document.body);
  [...document.getElementById("app").children].forEach((e, i) => e.style.animationDelay = Math.min(i, 12) * 45 + "ms");
  countUp();
}
function rerender() { (window.draw || window.main || (() => 0))(); }
function setLang(v) { LANG = v; localStorage.setItem("td_lang", v); document.documentElement.lang = v; rerender(); }
function setCur(v) { CUR = v; localStorage.setItem("td_cur", v); rerender(); }
(function initBar() {
  const l = document.getElementById("lang"), c = document.getElementById("cur");
  if (l) l.innerHTML = Object.keys(LANGS).map(k => `<option value="${k}"${k === LANG ? " selected" : ""}>${LANGS[k]}</option>`).join("");
  if (c) c.value = CUR;
  document.documentElement.lang = LANG;
})();

Object.assign(D.km, {
  "Home": "ទំព័រដើម", "Public holidays": "ថ្ងៃឈប់សម្រាកសាធារណៈ", "Add holiday": "បន្ថែមថ្ងៃឈប់សម្រាក", "Payslip": "ប័ណ្ណបើកប្រាក់ខែ", "Employee": "បុគ្គលិក", "Employer": "និយោជក",
  "Period": "រយៈពេល", "Earnings": "ចំណូល", "Deductions": "ការកាត់ប្រាក់", "Overtime pay": "ប្រាក់ម៉ោងបន្ថែម", "Net pay": "ប្រាក់ត្រូវទទួល", "Absence deduction": "ការកាត់ដោយសារអវត្តមាន",
  "Attendance, last 14 days": "វត្តមាន ១៤ ថ្ងៃចុងក្រោយ", "Payroll, last 6 months": "ប្រាក់ខែ ៦ ខែចុងក្រោយ", "Shift start": "ម៉ោងចូលធ្វើការ",
  "Shift start (HH:MM, optional)": "ម៉ោងចូលធ្វើការ (HH:MM ស្រេចចិត្ត)", "Business name (shown on payslips)": "ឈ្មោះអាជីវកម្ម (បង្ហាញលើប័ណ្ណបើកប្រាក់ខែ)", "Absent (not marked)": "អវត្តមាន (មិនបានកត់ត្រា)"
});
Object.assign(D.zh, {
  "Home": "首页", "Public holidays": "公共假期", "Add holiday": "添加假期", "Payslip": "工资单", "Employee": "员工", "Employer": "雇主",
  "Period": "期间", "Earnings": "收入", "Deductions": "扣款", "Overtime pay": "加班费", "Net pay": "实发工资", "Absence deduction": "缺勤扣款",
  "Attendance, last 14 days": "近14天出勤", "Payroll, last 6 months": "近6个月工资", "Shift start": "上班时间",
  "Shift start (HH:MM, optional)": "上班时间 (HH:MM,可选)", "Business name (shown on payslips)": "企业名称(显示在工资单上)", "Absent (not marked)": "缺勤(未标记)"
});
Object.assign(D.km, {"Money": "ហិរញ្ញវត្ថុ", "Groups": "ក្រុម", "Reports": "របាយការណ៍", "Payroll": "ប្រាក់បៀវត្សរ៍", "Income": "ចំណូល", "Expense": "ចំណាយ", "Expenses": "ចំណាយ", "Balance": "សមតុល្យ", "Profit": "ប្រាក់ចំណេញ", "Amount": "ចំនួនទឹកប្រាក់", "Currency": "រូបិយប័ណ្ណ", "Category": "ប្រភេទ", "Group": "ក្រុម", "No group": "គ្មានក្រុម", "What did you buy or receive?": "តើអ្នកទិញ ឬទទួលបានអ្វី?", "Save entry": "រក្សាទុក", "Budget": "ថវិកា", "Spent": "បានចំណាយ", "Remaining": "នៅសល់", "Over budget": "លើសថវិកា", "Open": "បើក", "Closed": "បានបិទ", "Close group": "បិទក្រុម", "Reopen": "បើកវិញ", "Edit": "កែប្រែ", "New group": "ក្រុមថ្មី", "Add group": "បន្ថែមក្រុម", "Daily": "ប្រចាំថ្ងៃ", "Monthly": "ប្រចាំខែ", "Custom range": "កំណត់ដោយខ្លួនឯង", "From": "ចាប់ពី", "To": "ដល់", "All groups": "គ្រប់ក្រុម", "By group": "តាមក្រុម", "By category": "តាមប្រភេទ", "Salaries paid": "ប្រាក់ខែដែលបានបើក", "Income vs expenses": "ចំណូល និងចំណាយ", "Income today": "ចំណូលថ្ងៃនេះ", "Expenses today": "ចំណាយថ្ងៃនេះ", "Profit this month": "ប្រាក់ចំណេញខែនេះ", "Sales": "ការលក់", "Services": "សេវាកម្ម", "Deposit": "ប្រាក់កក់", "Other income": "ចំណូលផ្សេងៗ", "Materials": "សម្ភារៈ", "Labor": "ប្រាក់ឈ្នួល", "Equipment": "ឧបករណ៍", "Repairs": "ជួសជុល", "Rent": "ថ្លៃជួល", "Utilities": "ទឹកភ្លើង", "Transport": "ដឹកជញ្ជូន", "Food": "អាហារ", "Other": "ផ្សេងៗ", "Details": "ព័ត៌មានលម្អិត", "Item": "មុខទំនិញ", "Total": "សរុប", "left": "នៅសល់", "Day": "ថ្ងៃ", "Show details by": "បង្ហាញលម្អិតតាម", "Money report": "របាយការណ៍ហិរញ្ញវត្ថុ", "Prepared by": "រៀបចំដោយ", "Approved by": "អនុម័តដោយ"});
Object.assign(D.zh, {"Money": "收支", "Groups": "项目组", "Reports": "报告", "Payroll": "工资", "Income": "收入", "Expense": "支出", "Expenses": "支出", "Balance": "结余", "Profit": "利润", "Amount": "金额", "Currency": "货币", "Category": "类别", "Group": "项目组", "No group": "无分组", "What did you buy or receive?": "购买或收到了什么?", "Save entry": "保存", "Budget": "预算", "Spent": "已花费", "Remaining": "剩余", "Over budget": "超出预算", "Open": "进行中", "Closed": "已关闭", "Close group": "关闭项目组", "Reopen": "重新打开", "Edit": "编辑", "New group": "新项目组", "Add group": "添加项目组", "Daily": "日报", "Monthly": "月报", "Custom range": "自定义范围", "From": "从", "To": "至", "All groups": "全部项目组", "By group": "按项目组", "By category": "按类别", "Salaries paid": "已发工资", "Income vs expenses": "收入与支出", "Income today": "今日收入", "Expenses today": "今日支出", "Profit this month": "本月利润", "Sales": "销售", "Services": "服务", "Deposit": "定金", "Other income": "其他收入", "Materials": "材料", "Labor": "人工", "Equipment": "设备", "Repairs": "维修", "Rent": "租金", "Utilities": "水电", "Transport": "交通", "Food": "餐饮", "Other": "其他", "Details": "明细", "Item": "项目", "Total": "合计", "left": "剩余", "Day": "按天", "Show details by": "明细按", "Money report": "收支报告", "Prepared by": "制表人", "Approved by": "审批人"});
Object.assign(D.km, {"Fuel": "ប្រេងឥន្ធនៈ", "Overview": "ទិដ្ឋភាពទូទៅ", "Add": "បន្ថែម", "History": "ប្រវត្តិ", "Vehicles": "យានយន្ត", "Buy diesel": "ទិញប្រេងម៉ាស៊ូត", "Use diesel": "ប្រើប្រេងម៉ាស៊ូត", "Stock check": "ពិនិត្យស្តុក", "Liters": "លីត្រ", "Price per liter": "តម្លៃក្នុងមួយលីត្រ", "Where did you buy it?": "តើទិញនៅឯណា?", "Filled into": "ចាក់ចូល", "Storage tank": "ធុងស្តុក", "Meter reading (optional)": "លេខរាប់ម៉ែត្រ (ស្រេចចិត្ត)", "Meter reading (km or hours)": "លេខរាប់ម៉ែត្រ (គីឡូម៉ែត្រ ឬម៉ោង)", "Vehicle / machine": "យានយន្ត / ម៉ាស៊ីន", "Group (job)": "ក្រុម (ការងារ)", "Driver / person": "អ្នកបើកបរ / អ្នកប្រើ", "Also record as an expense in Money": "កត់ត្រាជាចំណាយក្នុងហិរញ្ញវត្ថុផងដែរ", "Measured liters in the tank now": "ចំនួនលីត្រដែលវាស់បានក្នុងធុងឥឡូវនេះ", "Tank stock": "ស្តុកក្នុងធុង", "Average price": "តម្លៃមធ្យម", "Bought this month": "ទិញខែនេះ", "Used this month": "ប្រើខែនេះ", "Fuel cost this month": "ថ្លៃប្រេងខែនេះ", "Use by vehicle": "ការប្រើតាមយានយន្ត", "Low diesel stock": "ស្តុកប្រេងម៉ាស៊ូតទាប", "Bought": "បានទិញ", "Used": "បានប្រើ", "Fuel cost": "ថ្លៃប្រេង", "New vehicle or machine": "យានយន្ត ឬម៉ាស៊ីនថ្មី", "Add vehicle": "បន្ថែមយានយន្ត", "Plate / ID": "ស្លាកលេខ / លេខសម្គាល់", "Meter type": "ប្រភេទម៉ែត្រ", "Kilometers": "គីឡូម៉ែត្រ", "Hours": "ម៉ោង", "Tank size (liters, optional)": "ទំហំធុង (លីត្រ ស្រេចចិត្ត)", "Stock checks": "ការពិនិត្យស្តុក", "Vehicle": "យានយន្ត", "Fuel report": "របាយការណ៍ប្រេងឥន្ធនៈ", "Efficiency": "ប្រសិទ្ធភាព", "Price": "តម្លៃ", "Difference": "ភាពខុសគ្នា", "Diesel used": "ប្រេងម៉ាស៊ូតដែលបានប្រើ", "Save diesel use": "រក្សាទុកការប្រើប្រេង", "Low diesel stock warning (liters, 0 = off)": "ការព្រមានស្តុកប្រេងទាប (លីត្រ, 0 = បិទ)", "Station / supplier": "ស្ថានីយ៍ / អ្នកផ្គត់ផ្គង់", "Where / who": "ទីកន្លែង / អ្នកប្រើ", "Meter": "ម៉ែត្រ"});
Object.assign(D.zh, {"Fuel": "燃油", "Overview": "概览", "Add": "添加", "History": "历史", "Vehicles": "车辆", "Buy diesel": "买柴油", "Use diesel": "用柴油", "Stock check": "盘点", "Liters": "升", "Price per liter": "每升价格", "Where did you buy it?": "在哪里购买?", "Filled into": "加入", "Storage tank": "储油罐", "Meter reading (optional)": "里程/工时读数(可选)", "Meter reading (km or hours)": "读数(公里或小时)", "Vehicle / machine": "车辆/机器", "Group (job)": "项目组(工作)", "Driver / person": "司机/使用人", "Also record as an expense in Money": "同时在收支中记为支出", "Measured liters in the tank now": "油罐当前实测升数", "Tank stock": "油罐库存", "Average price": "平均价格", "Bought this month": "本月购入", "Used this month": "本月使用", "Fuel cost this month": "本月燃油费用", "Use by vehicle": "按车辆用油", "Low diesel stock": "柴油库存偏低", "Bought": "已购", "Used": "已用", "Fuel cost": "燃油费用", "New vehicle or machine": "新车辆或机器", "Add vehicle": "添加车辆", "Plate / ID": "车牌/编号", "Meter type": "读数类型", "Kilometers": "公里", "Hours": "小时", "Tank size (liters, optional)": "油箱容量(升,可选)", "Stock checks": "盘点记录", "Vehicle": "车辆", "Fuel report": "燃油报告", "Efficiency": "油耗", "Price": "价格", "Difference": "差异", "Diesel used": "已用柴油", "Save diesel use": "保存用油", "Low diesel stock warning (liters, 0 = off)": "柴油库存预警(升,0=关闭)", "Station / supplier": "加油站/供应商", "Where / who": "地点/使用人", "Meter": "读数"});
Object.assign(D.km, {"Photo or invoice": "រូបថត ឬវិក្កយបត្រ", "Add photo": "បន្ថែមរូបថត", "Photos": "រូបថត", "No photos yet": "មិនទាន់មានរូបថត", "Close": "បិទ", "Include receipts": "បញ្ចូលវិក្កយបត្រ", "Receipts": "វិក្កយបត្រ"});
Object.assign(D.zh, {"Photo or invoice": "照片或发票", "Add photo": "添加照片", "Photos": "照片", "No photos yet": "还没有照片", "Close": "关闭", "Include receipts": "包含收据", "Receipts": "收据"});
