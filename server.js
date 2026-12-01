process.env.TZ = process.env.TZ || "Asia/Phnom_Penh";
const express = require("express"), Database = require("better-sqlite3"), jwt = require("jsonwebtoken"), bcrypt = require("bcryptjs");
const fs = require("fs"), os = require("os"), path = require("path");

const APP_DIR = typeof __dirname === "string" ? __dirname : process.cwd();
const PUBLIC_DIR = path.join(APP_DIR, "public");
const db = new Database(process.env.DB || path.join(APP_DIR, "teamdesk.db"), { timeout: 5000 });
db.pragma("journal_mode=WAL");
db.pragma("synchronous=NORMAL");
db.pragma("busy_timeout=5000");
const SECRET = process.env.JWT_SECRET || "change-me-in-production";
if (!process.env.JWT_SECRET && process.env.NODE_ENV === "production") throw new Error("Set JWT_SECRET to a long, random value before running Team Desk in production.");
if (process.env.NODE_ENV === "production" && process.env.JWT_SECRET.length < 32) throw new Error("JWT_SECRET must be at least 32 characters in production.");
if (!process.env.JWT_SECRET) console.warn("WARNING: set JWT_SECRET before going live.");

db.exec(`
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,name TEXT UNIQUE COLLATE NOCASE,role TEXT DEFAULT 'staff',pin_hash TEXT,salary REAL DEFAULT 0,phone TEXT,active INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS attendance(user_id INTEGER,date TEXT,status TEXT,check_in TEXT,check_out TEXT,lat REAL,lng REAL,PRIMARY KEY(user_id,date));
CREATE TABLE IF NOT EXISTS leaves(id INTEGER PRIMARY KEY,user_id INTEGER,type TEXT,from_date TEXT,to_date TEXT,reason TEXT,status TEXT DEFAULT 'pending');
CREATE TABLE IF NOT EXISTS loans(id INTEGER PRIMARY KEY,user_id INTEGER,amount REAL,inst REAL DEFAULT 0,date TEXT,note TEXT);
CREATE TABLE IF NOT EXISTS tasks(id INTEGER PRIMARY KEY,user_id INTEGER,title TEXT,due TEXT,status TEXT DEFAULT 'todo');
CREATE TABLE IF NOT EXISTS adjust(user_id INTEGER,month TEXT,ot REAL DEFAULT 0,bonus REAL DEFAULT 0,ded REAL DEFAULT 0,PRIMARY KEY(user_id,month));
CREATE TABLE IF NOT EXISTS payments(user_id INTEGER,month TEXT,paid_at TEXT,PRIMARY KEY(user_id,month));
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT);
CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,at TEXT,actor TEXT,action TEXT,detail TEXT);`);

const all = (s, ...a) => db.prepare(s).all(...a), one = (s, ...a) => db.prepare(s).get(...a), run = (s, ...a) => db.prepare(s).run(...a);
if (!one("SELECT 1 FROM users WHERE role='owner'")) {
  const p = process.env.OWNER_PIN || "1234";
  if (!process.env.OWNER_PIN && process.env.NODE_ENV === "production") throw new Error("Set OWNER_PIN before the first production start.");
  if (!/^\d{4,8}$/.test(String(p))) throw new Error("OWNER_PIN must be 4 to 8 digits.");
  run("INSERT INTO users(name,role,pin_hash) VALUES('Owner','owner',?)", bcrypt.hashSync(p, 10));
  console.log("Created owner account: name=Owner. Change the initial PIN from Settings after signing in.");
}

const DEF = { late_after: "09:00", shop_lat: "", shop_lng: "", radius: "150", auto_absent: "0", company: "My Business", fuel_low: "0", session_version: "1" };
const settings = () => ({ ...DEF, ...Object.fromEntries(all("SELECT * FROM settings").map(r => [r.key, r.value])) });
const today = () => new Date().toLocaleDateString("en-CA"), hhmm = () => new Date().toTimeString().slice(0, 5);
const mon = m => /^\d{4}-\d{2}$/.test(m) ? m : today().slice(0, 7);
db.exec("CREATE TABLE IF NOT EXISTS holidays(date TEXT PRIMARY KEY,name TEXT)");
db.exec(`CREATE TABLE IF NOT EXISTS expense_groups(id INTEGER PRIMARY KEY,name TEXT,note TEXT,budget REAL DEFAULT 0,status TEXT DEFAULT 'open',created TEXT);
CREATE TABLE IF NOT EXISTS ledger(id INTEGER PRIMARY KEY,date TEXT,type TEXT,amount REAL,orig REAL,cur TEXT DEFAULT 'USD',group_id INTEGER,category TEXT,note TEXT,actor TEXT);
CREATE INDEX IF NOT EXISTS ledger_date ON ledger(date);
CREATE TABLE IF NOT EXISTS attachments(id INTEGER PRIMARY KEY,ledger_id INTEGER,mime TEXT,name TEXT,size INTEGER,data BLOB,created TEXT,actor TEXT);
CREATE INDEX IF NOT EXISTS att_ledger ON attachments(ledger_id);
CREATE TABLE IF NOT EXISTS fuel_assets(id INTEGER PRIMARY KEY,name TEXT,kind TEXT DEFAULT 'vehicle',plate TEXT,meter TEXT DEFAULT 'km',capacity REAL DEFAULT 0,active INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS fuel_log(id INTEGER PRIMARY KEY,date TEXT,kind TEXT,liters REAL,price REAL,total REAL,supplier TEXT,asset_id INTEGER,group_id INTEGER,meter REAL,driver TEXT,note TEXT,ledger_id INTEGER,actor TEXT);`);
try { db.exec("ALTER TABLE ledger ADD COLUMN recurring_id INTEGER"); } catch {}
db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS ledger_recurring_once ON ledger(recurring_id,date) WHERE recurring_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS recurring_expenses(id INTEGER PRIMARY KEY,name TEXT,amount REAL,orig REAL,cur TEXT DEFAULT 'USD',category TEXT,note TEXT,day INTEGER,next_due TEXT,active INTEGER DEFAULT 1,actor TEXT);
CREATE TABLE IF NOT EXISTS customers(id INTEGER PRIMARY KEY,name TEXT,phone TEXT DEFAULT '',note TEXT DEFAULT '',active INTEGER DEFAULT 1,created TEXT,actor TEXT);
CREATE TABLE IF NOT EXISTS customer_entries(id INTEGER PRIMARY KEY,customer_id INTEGER,date TEXT,kind TEXT,amount REAL,orig REAL,cur TEXT DEFAULT 'USD',note TEXT DEFAULT '',ledger_id INTEGER,actor TEXT,created TEXT);
CREATE INDEX IF NOT EXISTS customer_entry_history ON customer_entries(customer_id,date,id);
CREATE TABLE IF NOT EXISTS inventory_items(id INTEGER PRIMARY KEY,name TEXT,unit TEXT DEFAULT 'unit',quantity REAL DEFAULT 0,low_stock REAL DEFAULT 0,avg_cost REAL DEFAULT 0,sell_price REAL DEFAULT 0,active INTEGER DEFAULT 1,created TEXT,actor TEXT);
CREATE TABLE IF NOT EXISTS inventory_moves(id INTEGER PRIMARY KEY,item_id INTEGER,date TEXT,kind TEXT,quantity REAL,unit_price REAL DEFAULT 0,total REAL DEFAULT 0,note TEXT DEFAULT '',ledger_id INTEGER,actor TEXT,created TEXT);
CREATE INDEX IF NOT EXISTS inventory_move_history ON inventory_moves(item_id,date,id);`);
for (const c of ["shift_start TEXT", "created TEXT"]) try { db.exec("ALTER TABLE users ADD COLUMN " + c); } catch {}
run("UPDATE users SET created=? WHERE created IS NULL", today());
const audit = (req, a, d) => run("INSERT INTO audit(at,actor,action,detail) VALUES(?,?,?,?)", new Date().toISOString(), req.u.name, a, JSON.stringify(d || {}));
const tg = async t => {
  const { TELEGRAM_TOKEN: k, TELEGRAM_CHAT: c } = process.env; if (!k || !c) return;
  try { await fetch(`https://api.telegram.org/bot${k}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: c, text: t }) }); } catch {}
};
const dist = (a, b, c, d) => { const r = x => x * Math.PI / 180, h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2; return 12742000 * Math.asin(Math.sqrt(h)); };

/* ---- payroll maths (same rules as the Team Desk web page) ---- */
const mi = m => +m.slice(0, 4) * 12 + +m.slice(5, 7), mins = t => { const [a, b] = t.split(":"); return +a * 60 + +b; };
function loanOne(l, m) {
  const k = mi(m) - mi(l.date.slice(0, 7));
  if (k < 0) return { tk: 0, ded: 0, bal: 0 };
  if (k === 0) return { tk: l.amount, ded: 0, bal: l.amount };
  const rem = l.amount - Math.min(l.amount, l.inst * (k - 1)), d = Math.min(l.inst, rem);
  return { tk: 0, ded: d, bal: rem - d };
}
function leaveDays(l, m) {
  let n = 0;
  for (let d = new Date(l.from_date + "T00:00:00Z"), e = new Date(l.to_date + "T00:00:00Z"); d <= e; d.setUTCDate(d.getUTCDate() + 1))
    if (d.toISOString().slice(0, 7) === m && d.getUTCDay() !== 0) n++;
  return n;
}
function report(m, uid) {
  const cfg = settings(), hol = new Set(all("SELECT date FROM holidays").map(h => h.date));
  return all("SELECT id,name,salary,created FROM users WHERE role='staff' AND active=1" + (uid ? " AND id=" + (+uid) : "")).map(u => {
    const a = all("SELECT * FROM attendance WHERE user_id=? AND date LIKE ?", u.id, m + "-%"), c = s => a.filter(x => x.status === s).length;
    const hours = a.reduce((h, x) => x.check_in && x.check_out && mins(x.check_out) > mins(x.check_in) ? h + (mins(x.check_out) - mins(x.check_in)) / 60 : h, 0);
    const unpaid = all("SELECT * FROM leaves WHERE user_id=? AND status='approved' AND type='Unpaid'", u.id).reduce((n, l) => n + leaveDays(l, m), 0);
    const adj = one("SELECT * FROM adjust WHERE user_id=? AND month=?", u.id, m) || { ot: 0, bonus: 0, ded: 0 };
    const L = all("SELECT * FROM loans WHERE user_id=?", u.id).map(l => loanOne(l, m)).reduce((r, o) => ({ tk: r.tk + o.tk, ded: r.ded + o.ded, bal: r.bal + o.bal }), { tk: 0, ded: 0, bal: 0 });
    let auto = 0; // working days (Mon-Sat, not holidays, not on approved leave) with no record, when enabled in settings
    if (cfg.auto_absent === "1") {
      const marked = new Set(a.map(x => x.date)), lvs = all("SELECT from_date,to_date FROM leaves WHERE user_id=? AND status='approved'", u.id), t = today();
      for (let d = new Date(m + "-01T00:00:00Z"); d.toISOString().slice(0, 7) === m; d.setUTCDate(d.getUTCDate() + 1)) {
        const ds = d.toISOString().slice(0, 10);
        if (ds >= t || ds < (u.created || "") || d.getUTCDay() === 0 || hol.has(ds) || marked.has(ds) || lvs.some(l => ds >= l.from_date && ds <= l.to_date)) continue;
        auto++;
      }
    }
    const daily = u.salary / 26, absent = c("absent") + auto;
    const net = Math.max(0, u.salary - (absent + unpaid) * daily + adj.ot * daily / 8 * 1.5 + adj.bonus - adj.ded - L.ded);
    const payment = one("SELECT amount FROM payments WHERE user_id=? AND month=?", u.id, m);
    return { ...u, month: m, present: c("present"), late: c("late"), absent, leave: c("leave"), absent_auto: auto, daily: +daily.toFixed(2),
      absence_deduction: +((absent + unpaid) * daily).toFixed(2), ot_pay: +(adj.ot * daily / 8 * 1.5).toFixed(2), unpaid_leave_days: unpaid, hours: +hours.toFixed(1),
      ot_hours: adj.ot, bonus: adj.bonus, other_deduction: adj.ded, loan_taken: L.tk, loan_repaid: L.ded, loan_balance: L.bal,
      net: +net.toFixed(2), paid: !!payment, paid_amount: payment ? +(payment.amount ?? net).toFixed(2) : 0 };
  });
}

// Store the amount and staff name at payment time so later pay edits do not rewrite old finance reports.
try { db.exec("ALTER TABLE payments ADD COLUMN amount REAL"); } catch {}
try { db.exec("ALTER TABLE payments ADD COLUMN staff_name TEXT"); } catch {}
for (const p of all("SELECT * FROM payments WHERE amount IS NULL OR staff_name IS NULL")) {
  const current = report(p.month, p.user_id)[0], staff = one("SELECT name FROM users WHERE id=?", p.user_id);
  if (current || staff) run("UPDATE payments SET amount=COALESCE(amount,?),staff_name=COALESCE(staff_name,?) WHERE user_id=? AND month=?", current?.net ?? null, staff?.name ?? null, p.user_id, p.month);
}

/* ---- app ---- */
const app = express();
app.disable?.("x-powered-by");
const proxyHops = Number(process.env.TRUST_PROXY_HOPS || 0);
if (!Number.isInteger(proxyHops) || proxyHops < 0 || proxyHops > 3) throw new Error("TRUST_PROXY_HOPS must be a number from 0 to 3.");
if (proxyHops) app.set?.("trust proxy", proxyHops);
app.use((req, res, next) => {
  res.set("X-Content-Type-Options", "nosniff");
  res.set("X-Frame-Options", "DENY");
  res.set("Referrer-Policy", "strict-origin-when-cross-origin");
  if (req.path.startsWith("/api/")) res.set("Cache-Control", "no-store");
  next();
});
app.use(express.json({ limit: "1mb" }));
// The React owner app lives in public/app (built from client/). Return a clear setup message if its build is missing.
app.get(["/app", "/app/"], (req, res, next) => fs.existsSync(path.join(PUBLIC_DIR, "app", "index.html"))
  ? next() : res.status(503).type("text").send("Owner dashboard is not built. Run npm install and npm run build inside client/."));
app.use(express.static(PUBLIC_DIR));
app.get("/api/health", (req, res) => {
  try { db.prepare("SELECT 1").get(); res.json({ ok: true, service: "Team Desk", database: "ok" }); }
  catch { res.status(503).json({ ok: false, service: "Team Desk", database: "unavailable" }); }
});
const auth = roles => (req, res, next) => {
  try { req.u = jwt.verify((req.headers.authorization || "").slice(7), SECRET); } catch { return res.status(401).json({ error: "Please log in again" }); }
  if (+req.u.session_version !== (+settings().session_version || 1)) return res.status(401).json({ error: "Your session has ended. Please sign in again" });
  if (roles && !roles.includes(req.u.role)) return res.status(403).json({ error: "Not allowed" });
  next();
};
const ow = auth(["owner"]), any = auth();
const own = req => req.u.role === "owner" && req.body.user_id ? +req.body.user_id : req.u.id;

const tries = new Map(), LOGIN_WINDOW_MS = 15 * 60 * 1000, MAX_LOGIN_TRIES = 10, MAX_TRACKED_IPS = 4096;
function pruneLoginTries(now) {
  for (const [ip, times] of tries) {
    const recent = times.filter(t => now - t < LOGIN_WINDOW_MS);
    if (recent.length) tries.set(ip, recent); else tries.delete(ip);
  }
  while (tries.size > MAX_TRACKED_IPS) tries.delete(tries.keys().next().value);
}
app.post("/api/login", (req, res) => {
  const now = Date.now(), ip = String(req.ip || "unknown"), body = req.body || {};
  const t = (tries.get(ip) || []).filter(x => now - x < LOGIN_WINDOW_MS);
  if (t.length >= MAX_LOGIN_TRIES) return res.status(429).json({ error: "Too many attempts. Try again in 15 minutes." });
  const u = one("SELECT * FROM users WHERE name=? AND active=1", String(body.name || ""));
  if (!u || !bcrypt.compareSync(String(body.pin || ""), u.pin_hash)) {
    t.push(now); tries.set(ip, t); if (tries.size > MAX_TRACKED_IPS) pruneLoginTries(now);
    return res.status(401).json({ error: "Wrong name or PIN" });
  }
  tries.delete(ip);
  res.json({ token: jwt.sign({ id: u.id, name: u.name, role: u.role, session_version: +settings().session_version || 1 }, SECRET, { expiresIn: "12h" }), name: u.name, role: u.role });
});

// staff (owner)
app.get("/api/staff", ow, (req, res) => res.json(all("SELECT id,name,role,salary,phone,active,shift_start FROM users WHERE role='staff' ORDER BY active DESC,name")));
app.post("/api/staff", ow, (req, res) => {
  const b = req.body; if (!b.name || !/^\d{4,8}$/.test(String(b.pin))) return res.status(400).json({ error: "Name and a 4-8 digit PIN are required" });
  try { const r = run("INSERT INTO users(name,pin_hash,salary,phone,shift_start,created) VALUES(?,?,?,?,?,?)", b.name, bcrypt.hashSync(String(b.pin), 10), +b.salary || 0, b.phone || "", /^\d{2}:\d{2}$/.test(b.shift_start) ? b.shift_start : null, today()); audit(req, "staff.add", { name: b.name }); res.json({ id: r.lastInsertRowid }); }
  catch { res.status(400).json({ error: "That name already exists" }); }
});
app.patch("/api/staff/:id", ow, (req, res) => {
  const b = req.body, id = req.params.id;
  ["name", "salary", "phone", "active", "shift_start"].forEach(k => b[k] !== undefined && run(`UPDATE users SET ${k}=? WHERE id=?`, b[k], id));
  if (b.pin) run("UPDATE users SET pin_hash=? WHERE id=?", bcrypt.hashSync(String(b.pin), 10), id);
  audit(req, "staff.edit", { id, fields: Object.keys(b).filter(k => k !== "pin") }); res.json({ ok: true });
});

// attendance
app.get("/api/today", any, (req, res) => res.json(one("SELECT * FROM attendance WHERE user_id=? AND date=?", req.u.id, today()) || null));
app.post("/api/checkin", any, async (req, res) => {
  const { lat, lng } = req.body, s = settings();
  if (s.shop_lat && (lat == null || dist(lat, lng, +s.shop_lat, +s.shop_lng) > +s.radius)) return res.status(400).json({ error: "You must be at the shop to check in" });
  if (one("SELECT 1 FROM attendance WHERE user_id=? AND date=? AND check_in IS NOT NULL", req.u.id, today())) return res.status(400).json({ error: "Already checked in today" });
  const sh = one("SELECT shift_start FROM users WHERE id=?", req.u.id).shift_start || s.late_after, status = hhmm() > sh ? "late" : "present";
  run("INSERT INTO attendance(user_id,date,status,check_in,lat,lng) VALUES(?,?,?,?,?,?) ON CONFLICT(user_id,date) DO UPDATE SET status=excluded.status,check_in=excluded.check_in,lat=excluded.lat,lng=excluded.lng", req.u.id, today(), status, hhmm(), lat ?? null, lng ?? null);
  if (status === "late") tg(`⏰ ${req.u.name} checked in late at ${hhmm()}`);
  res.json({ status, time: hhmm() });
});
app.post("/api/checkout", any, (req, res) => {
  const r = run("UPDATE attendance SET check_out=? WHERE user_id=? AND date=? AND check_in IS NOT NULL", hhmm(), req.u.id, today());
  r.changes ? res.json({ time: hhmm() }) : res.status(400).json({ error: "Check in first" });
});
app.get("/api/attendance", ow, (req, res) => res.json(all("SELECT u.id user_id,u.name,a.status,a.check_in,a.check_out FROM users u LEFT JOIN attendance a ON a.user_id=u.id AND a.date=? WHERE u.role='staff' AND u.active=1", req.query.date || today())));
app.put("/api/attendance", ow, (req, res) => {
  const b = req.body; run("INSERT INTO attendance(user_id,date,status,check_in,check_out) VALUES(?,?,?,?,?) ON CONFLICT(user_id,date) DO UPDATE SET status=excluded.status,check_in=excluded.check_in,check_out=excluded.check_out", b.user_id, b.date, b.status, b.check_in || null, b.check_out || null);
  audit(req, "attendance.set", b); res.json({ ok: true });
});

// leave
app.post("/api/leaves", any, (req, res) => {
  const b = req.body; if (!b.from_date || !b.to_date || b.to_date < b.from_date) return res.status(400).json({ error: "Check the dates" });
  run("INSERT INTO leaves(user_id,type,from_date,to_date,reason) VALUES(?,?,?,?,?)", own(req), b.type || "Annual", b.from_date, b.to_date, b.reason || "");
  tg(`🌴 Leave request: ${req.u.name}, ${b.type || "Annual"}, ${b.from_date} to ${b.to_date}`); res.json({ ok: true });
});
app.get("/api/leaves", any, (req, res) => res.json(all(`SELECT l.*,u.name FROM leaves l JOIN users u ON u.id=l.user_id ${req.u.role === "owner" ? "" : "WHERE l.user_id=" + req.u.id} ORDER BY l.id DESC`)));
app.patch("/api/leaves/:id", ow, (req, res) => {
  if (!["approved", "rejected"].includes(req.body.status)) return res.status(400).json({ error: "Bad status" });
  run("UPDATE leaves SET status=? WHERE id=?", req.body.status, req.params.id); audit(req, "leave." + req.body.status, { id: req.params.id }); res.json({ ok: true });
});

// loans
app.get("/api/loans", any, (req, res) => res.json(all(`SELECT l.*,u.name FROM loans l JOIN users u ON u.id=l.user_id ${req.u.role === "owner" ? "" : "WHERE l.user_id=" + req.u.id} ORDER BY l.id DESC`).map(l => ({ ...l, balance: loanOne(l, today().slice(0, 7)).bal }))));
app.post("/api/loans", ow, (req, res) => {
  const b = req.body; if (!(+b.amount > 0)) return res.status(400).json({ error: "Enter the loan amount" });
  run("INSERT INTO loans(user_id,amount,inst,date,note) VALUES(?,?,?,?,?)", b.user_id, +b.amount, +b.inst || 0, b.date || today(), b.note || ""); audit(req, "loan.add", b); res.json({ ok: true });
});
app.delete("/api/loans/:id", ow, (req, res) => { run("DELETE FROM loans WHERE id=?", req.params.id); audit(req, "loan.delete", { id: req.params.id }); res.json({ ok: true }); });

// tasks
app.get("/api/tasks", any, (req, res) => res.json(all(`SELECT t.*,u.name FROM tasks t JOIN users u ON u.id=t.user_id ${req.u.role === "owner" ? "" : "WHERE t.user_id=" + req.u.id} ORDER BY t.due`)));
app.post("/api/tasks", ow, (req, res) => { run("INSERT INTO tasks(user_id,title,due) VALUES(?,?,?)", req.body.user_id, req.body.title, req.body.due || today()); res.json({ ok: true }); });
app.patch("/api/tasks/:id", any, (req, res) => {
  if (!["todo", "doing", "done"].includes(req.body.status)) return res.status(400).json({ error: "Bad status" });
  const r = run(`UPDATE tasks SET status=? WHERE id=? ${req.u.role === "owner" ? "" : "AND user_id=" + req.u.id}`, req.body.status, req.params.id);
  res.json({ ok: !!r.changes });
});

// payroll + reports
app.get("/api/report", ow, (req, res) => {
  const m = mon(req.query.month), rows = report(m), sum = k => +rows.reduce((n, r) => n + r[k], 0).toFixed(2);
  const w = sum("present") + sum("late"), t = w + sum("absent");
  res.json({ month: m, staff: rows, totals: { attendance_rate: t ? Math.round(w / t * 100) : null, net: sum("net"), paid: sum("paid_amount"), loan_taken: sum("loan_taken"), loan_balance: sum("loan_balance") } });
});
app.put("/api/adjust", ow, (req, res) => {
  const b = req.body; run("INSERT INTO adjust(user_id,month,ot,bonus,ded) VALUES(?,?,?,?,?) ON CONFLICT(user_id,month) DO UPDATE SET ot=excluded.ot,bonus=excluded.bonus,ded=excluded.ded", b.user_id, mon(b.month), +b.ot || 0, +b.bonus || 0, +b.ded || 0);
  audit(req, "payroll.adjust", b); res.json({ ok: true });
});
app.post("/api/pay", ow, (req, res) => {
  const m = mon(req.body.month), userId = +req.body.user_id, salary = report(m, userId)[0];
  if (!salary) return res.status(404).json({ error: "Active staff member not found" });
  run("INSERT OR REPLACE INTO payments(user_id,month,paid_at,amount,staff_name) VALUES(?,?,?,?,?)", userId, m, new Date().toISOString(), salary.net, salary.name);
  audit(req, "payroll.paid", { user_id: userId, month: m, amount: salary.net }); res.json({ ok: true });
});
app.get("/api/payslip", any, (req, res) => {
  const r = report(mon(req.query.month), req.u.role === "owner" && req.query.user ? req.query.user : req.u.id)[0];
  res.json(r ? { ...r, company: settings().company } : null);
});

// holidays + dashboard stats
app.get("/api/holidays", any, (req, res) => res.json(all("SELECT * FROM holidays ORDER BY date")));
app.post("/api/holidays", ow, (req, res) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(req.body.date || "")) return res.status(400).json({ error: "Enter a valid date" });
  run("INSERT OR REPLACE INTO holidays VALUES(?,?)", req.body.date, req.body.name || "Holiday"); audit(req, "holiday.add", req.body); res.json({ ok: true });
});
app.delete("/api/holidays/:date", ow, (req, res) => { run("DELETE FROM holidays WHERE date=?", req.params.date); audit(req, "holiday.delete", { date: req.params.date }); res.json({ ok: true }); });
app.post("/api/holidays/cambodia", ow, (req, res) => { // fixed-date holidays only; moving ones (Khmer New Year, Pchum Ben...) are added by hand
  const y = +req.body.year || new Date().getFullYear();
  [["01-01", "New Year's Day"], ["01-07", "Victory over Genocide Day"], ["03-08", "International Women's Day"], ["05-01", "International Labour Day"], ["05-14", "King's Birthday"],
   ["06-18", "Queen Mother's Birthday"], ["09-24", "Constitution Day"], ["10-15", "King Father Commemoration Day"], ["10-29", "King's Coronation Day"], ["11-09", "Independence Day"]]
    .forEach(([d, n]) => run("INSERT OR IGNORE INTO holidays VALUES(?,?)", y + "-" + d, n));
  audit(req, "holiday.seed", { year: y }); res.json({ ok: true });
});
app.get("/api/stats", ow, (req, res) => {
  const days = []; for (let i = 13; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); days.push(d.toLocaleDateString("en-CA")); }
  const rows = all("SELECT date,status,COUNT(*) n FROM attendance WHERE date>=? GROUP BY date,status", days[0]);
  const trend = days.map(d => { const o = { date: d, present: 0, late: 0, absent: 0, leave: 0 }; rows.filter(r => r.date === d && o[r.status] !== undefined).forEach(r => o[r.status] = r.n); return o; });
  const months = []; for (let i = 5; i >= 0; i--) { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); months.push(d.toLocaleDateString("en-CA").slice(0, 7)); }
  res.json({ trend, payroll: months.map(m => ({ month: m, net: +report(m).reduce((n, r) => n + r.net, 0).toFixed(2) })), staff: one("SELECT COUNT(*) n FROM users WHERE role='staff' AND active=1").n });
});

// money: groups (jobs like "build a house"), daily income/expense ledger, finance report
const entry = (b, req) => {
  if (!["income", "expense"].includes(b.type)) throw new Error("Choose income or expense");
  const amount = +b.amount; if (!(amount > 0)) throw new Error("Enter an amount");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date || "")) throw new Error("Enter a valid date");
  return [b.date, b.type, amount, +b.orig || amount, b.cur === "KHR" ? "KHR" : "USD", b.group_id || null, b.category || "Other", b.note || "", req.u.name];
};
app.get("/api/groups", ow, (req, res) => res.json(all(`SELECT g.*,COALESCE(SUM(CASE WHEN l.type='expense' THEN l.amount END),0) spent,COALESCE(SUM(CASE WHEN l.type='income' THEN l.amount END),0) earned,COUNT(l.id) items FROM expense_groups g LEFT JOIN ledger l ON l.group_id=g.id GROUP BY g.id ORDER BY g.status DESC,g.id DESC`)));
app.post("/api/groups", ow, (req, res) => {
  if (!(req.body.name || "").trim()) return res.status(400).json({ error: "Enter a group name" });
  const r = run("INSERT INTO expense_groups(name,note,budget,created) VALUES(?,?,?,?)", req.body.name.trim(), req.body.note || "", +req.body.budget || 0, today());
  audit(req, "group.add", req.body); res.json({ id: r.lastInsertRowid });
});
app.patch("/api/groups/:id", ow, (req, res) => {
  ["name", "note", "budget", "status"].forEach(k => req.body[k] !== undefined && run(`UPDATE expense_groups SET ${k}=? WHERE id=?`, req.body[k], req.params.id));
  audit(req, "group.edit", { id: req.params.id }); res.json({ ok: true });
});
app.delete("/api/groups/:id", ow, (req, res) => {
  run("UPDATE ledger SET group_id=NULL WHERE group_id=?", req.params.id); run("DELETE FROM expense_groups WHERE id=?", req.params.id);
  audit(req, "group.delete", { id: req.params.id }); res.json({ ok: true });
});
app.get("/api/ledger", ow, (req, res) => {
  const f = req.query.from || today(), t = req.query.to || f;
  res.json(all(`SELECT l.*,g.name gname,(SELECT COUNT(*) FROM attachments a WHERE a.ledger_id=l.id) att,(SELECT COUNT(*) FROM customer_entries ce WHERE ce.ledger_id=l.id) customer_payment FROM ledger l LEFT JOIN expense_groups g ON g.id=l.group_id WHERE l.date BETWEEN ? AND ? ${req.query.group ? "AND l.group_id=" + (+req.query.group) : ""} ORDER BY l.date DESC,l.id DESC LIMIT 2000`, f, t));
});
app.post("/api/ledger", ow, (req, res) => {
  try { const r = run("INSERT INTO ledger(date,type,amount,orig,cur,group_id,category,note,actor) VALUES(?,?,?,?,?,?,?,?,?)", ...entry(req.body, req)); audit(req, "ledger.add", { type: req.body.type, amount: req.body.amount }); res.json({ id: r.lastInsertRowid }); }
  catch (e) { res.status(400).json({ error: e.message }); }
});
app.patch("/api/ledger/:id", ow, (req, res) => {
  const b = req.body, id = req.params.id;
  if (one("SELECT 1 FROM customer_entries WHERE ledger_id=?", id)) return res.status(400).json({ error: "This income is linked to a customer payment. Manage it from Customers." });
  ["note", "category", "group_id", "date"].forEach(k => b[k] !== undefined && run(`UPDATE ledger SET ${k}=? WHERE id=?`, b[k], id));
  if (+b.amount > 0) run("UPDATE ledger SET amount=?,orig=?,cur='USD' WHERE id=?", +b.amount, +b.amount, id);
  audit(req, "ledger.edit", { id }); res.json({ ok: true });
});
app.delete("/api/ledger/:id", ow, (req, res) => {
  if (one("SELECT 1 FROM customer_entries WHERE ledger_id=?", req.params.id)) return res.status(400).json({ error: "This income is linked to a customer payment. Manage it from Customers." });
  run("DELETE FROM attachments WHERE ledger_id=?", req.params.id); run("DELETE FROM ledger WHERE id=?", req.params.id); audit(req, "ledger.delete", { id: req.params.id }); res.json({ ok: true });
});

// Monthly bills are templates; recording one writes a normal expense entry and advances its due date.
const nextMonthly = (date, day) => {
  const d = new Date(date + "T00:00:00Z"); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + 1);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate(); d.setUTCDate(Math.min(+day || 1, last));
  return d.toISOString().slice(0, 10);
};
const validDate = d => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d + "T00:00:00Z")) && new Date(d + "T00:00:00Z").toISOString().slice(0, 10) === d;
app.get("/api/recurring", ow, (req, res) => res.json(all("SELECT * FROM recurring_expenses ORDER BY active DESC,next_due,name")));
app.post("/api/recurring", ow, (req, res) => {
  const b = req.body, amount = +b.amount, first = b.first_due;
  if (!(b.name || "").trim()) return res.status(400).json({ error: "Enter a bill name" });
  if (!(amount > 0) || !Number.isFinite(amount)) return res.status(400).json({ error: "Enter a valid amount" });
  if (!validDate(first)) return res.status(400).json({ error: "Choose a valid first due date" });
  const r = run("INSERT INTO recurring_expenses(name,amount,orig,cur,category,note,day,next_due,actor) VALUES(?,?,?,?,?,?,?,?,?)", b.name.trim(), amount, +b.orig || amount, b.cur === "KHR" ? "KHR" : "USD", b.category || "Other", b.note || "", +first.slice(8), first, req.u.name);
  audit(req, "recurring.add", { id: r.lastInsertRowid }); res.json({ id: r.lastInsertRowid });
});
app.patch("/api/recurring/:id", ow, (req, res) => {
  const b = req.body, item = one("SELECT * FROM recurring_expenses WHERE id=?", req.params.id);
  if (!item) return res.status(404).json({ error: "Recurring bill not found" });
  const hasDetails = ["name", "amount", "orig", "cur", "category", "note"].some(k => b[k] !== undefined);
  const name = String(b.name ?? item.name).trim(), amount = b.amount === undefined ? item.amount : +b.amount, orig = b.orig === undefined ? item.orig : +b.orig;
  if (hasDetails && (!name || !(amount > 0) || !Number.isFinite(amount) || !(orig > 0) || !Number.isFinite(orig))) return res.status(400).json({ error: "Enter a valid bill name and amount" });
  if (b.next_due !== undefined && !validDate(b.next_due)) return res.status(400).json({ error: "Choose a valid next due date" });
  db.transaction(() => {
    if (b.active !== undefined) run("UPDATE recurring_expenses SET active=? WHERE id=?", b.active === true || +b.active === 1 ? 1 : 0, item.id);
    if (hasDetails) run("UPDATE recurring_expenses SET name=?,amount=?,orig=?,cur=?,category=?,note=? WHERE id=?", name, amount, orig, b.cur === "KHR" || (b.cur === undefined && item.cur === "KHR") ? "KHR" : "USD", b.category ?? item.category, b.note ?? item.note, item.id);
    if (b.next_due !== undefined) run("UPDATE recurring_expenses SET next_due=?,day=? WHERE id=?", b.next_due, +b.next_due.slice(8), item.id);
    audit(req, "recurring.edit", { id: item.id });
  })();
  res.json({ ok: true });
});
app.post("/api/recurring/:id/record", ow, (req, res) => {
  const item = one("SELECT * FROM recurring_expenses WHERE id=?", req.params.id);
  if (!item) return res.status(404).json({ error: "Recurring bill not found" });
  if (!item.active) return res.status(400).json({ error: "Resume this bill before recording it" });
  if (one("SELECT 1 FROM ledger WHERE recurring_id=? AND date=?", item.id, item.next_due)) return res.status(409).json({ error: "This month's bill was already recorded" });
  const record = db.transaction(() => {
    const l = run("INSERT INTO ledger(date,type,amount,orig,cur,category,note,actor,recurring_id) VALUES(?,'expense',?,?,?,?,?,?,?)", item.next_due, item.amount, item.orig, item.cur, item.category, item.note || item.name, req.u.name, item.id);
    run("UPDATE recurring_expenses SET next_due=? WHERE id=?", nextMonthly(item.next_due, item.day), item.id);
    audit(req, "recurring.record", { id: item.id, ledger_id: l.lastInsertRowid, date: item.next_due }); return { id: l.lastInsertRowid, date: item.next_due };
  })();
  res.json(record);
});

// Customer credit sales remain receivables until paid; payments create normal Sales income entries.
const customerBalance = id => +all("SELECT kind,amount FROM customer_entries WHERE customer_id=?", id).reduce((n, e) => n + (e.kind === "charge" ? e.amount : -e.amount), 0).toFixed(2);
app.get("/api/customers", ow, (req, res) => res.json(all(`SELECT c.*,COALESCE(SUM(CASE WHEN e.kind='charge' THEN e.amount ELSE -e.amount END),0) balance,COUNT(e.id) entries
  FROM customers c LEFT JOIN customer_entries e ON e.customer_id=c.id GROUP BY c.id ORDER BY c.active DESC,c.name COLLATE NOCASE`)));
app.post("/api/customers", ow, (req, res) => {
  const b = req.body; if (!(b.name || "").trim()) return res.status(400).json({ error: "Enter a customer name" });
  const r = run("INSERT INTO customers(name,phone,note,created,actor) VALUES(?,?,?,?,?)", b.name.trim(), b.phone || "", b.note || "", today(), req.u.name);
  audit(req, "customer.add", { id: r.lastInsertRowid }); res.json({ id: r.lastInsertRowid });
});
app.get("/api/customers/:id", ow, (req, res) => {
  const customer = one("SELECT * FROM customers WHERE id=?", req.params.id); if (!customer) return res.status(404).json({ error: "Customer not found" });
  res.json({ ...customer, balance: customerBalance(customer.id), entries: all("SELECT * FROM customer_entries WHERE customer_id=? ORDER BY date DESC,id DESC", customer.id) });
});
app.patch("/api/customers/:id", ow, (req, res) => {
  const b = req.body;
  if (!one("SELECT 1 FROM customers WHERE id=?", req.params.id)) return res.status(404).json({ error: "Customer not found" });
  if (b.name !== undefined && !String(b.name).trim()) return res.status(400).json({ error: "Enter a customer name" });
  db.transaction(() => {
    ["name", "phone", "note"].forEach(k => b[k] !== undefined && run(`UPDATE customers SET ${k}=? WHERE id=?`, k === "name" ? String(b[k]).trim() : b[k], req.params.id));
    if (b.active !== undefined) run("UPDATE customers SET active=? WHERE id=?", b.active === true || +b.active === 1 ? 1 : 0, req.params.id);
    audit(req, "customer.edit", { id: req.params.id });
  })(); res.json({ ok: true });
});
app.post("/api/customers/:id/charge", ow, (req, res) => {
  const c = one("SELECT * FROM customers WHERE id=?", req.params.id), b = req.body, amount = +b.amount;
  if (!c || !c.active) return res.status(404).json({ error: "Active customer not found" });
  if (!(amount > 0) || !Number.isFinite(amount) || !validDate(b.date)) return res.status(400).json({ error: "Enter a valid amount and date" });
  const r = run("INSERT INTO customer_entries(customer_id,date,kind,amount,orig,cur,note,actor,created) VALUES(?,?,'charge',?,?,?,?,?,?)", c.id, b.date, amount, +b.orig || amount, b.cur === "KHR" ? "KHR" : "USD", b.note || "Credit sale", req.u.name, new Date().toISOString());
  audit(req, "customer.charge", { id: c.id, entry: r.lastInsertRowid, amount }); res.json({ id: r.lastInsertRowid, balance: customerBalance(c.id) });
});
app.post("/api/customers/:id/payment", ow, (req, res) => {
  const c = one("SELECT * FROM customers WHERE id=?", req.params.id), b = req.body, amount = +b.amount;
  if (!c) return res.status(404).json({ error: "Customer not found" });
  const balance = customerBalance(c.id);
  if (!(amount > 0) || !Number.isFinite(amount) || !validDate(b.date)) return res.status(400).json({ error: "Enter a valid amount and date" });
  if (amount > balance + 0.005) return res.status(400).json({ error: "Payment is greater than the customer's outstanding balance" });
  const result = db.transaction(() => {
    const note = `Customer payment: ${c.name}${b.note ? " · " + b.note : ""}`;
    const l = run("INSERT INTO ledger(date,type,amount,orig,cur,category,note,actor) VALUES(?,'income',?,? ,?,'Sales',?,?)", b.date, amount, +b.orig || amount, b.cur === "KHR" ? "KHR" : "USD", note, req.u.name);
    const e = run("INSERT INTO customer_entries(customer_id,date,kind,amount,orig,cur,note,ledger_id,actor,created) VALUES(?,?,'payment',?,?,?,?,?,?,?)", c.id, b.date, amount, +b.orig || amount, b.cur === "KHR" ? "KHR" : "USD", b.note || "Payment received", l.lastInsertRowid, req.u.name, new Date().toISOString());
    audit(req, "customer.payment", { id: c.id, entry: e.lastInsertRowid, amount }); return { id: e.lastInsertRowid, ledger_id: l.lastInsertRowid };
  })();
  res.json({ ...result, balance: customerBalance(c.id) });
});
app.delete("/api/customers/:id/entries/:entryId", ow, (req, res) => {
  const e = one("SELECT * FROM customer_entries WHERE id=? AND customer_id=?", req.params.entryId, req.params.id);
  if (!e) return res.status(404).json({ error: "Customer entry not found" });
  if (e.kind === "charge" && customerBalance(e.customer_id) - e.amount < -0.005) return res.status(400).json({ error: "Remove related payments before deleting this credit sale" });
  db.transaction(() => { if (e.ledger_id) { run("DELETE FROM attachments WHERE ledger_id=?", e.ledger_id); run("DELETE FROM ledger WHERE id=?", e.ledger_id); } run("DELETE FROM customer_entries WHERE id=?", e.id); audit(req, "customer.entry.delete", { id: e.id, customer: e.customer_id }); })();
  res.json({ ok: true, balance: customerBalance(e.customer_id) });
});
// Stock purchases and sales create matching money entries; adjustments only correct counted quantities.
app.get("/api/inventory", ow, (req, res) => res.json(all("SELECT * FROM inventory_items ORDER BY active DESC,name COLLATE NOCASE")));
app.post("/api/inventory", ow, (req, res) => {
  const b = req.body; if (!(b.name || "").trim()) return res.status(400).json({ error: "Enter an item name" });
  const low = +b.low_stock || 0, price = +b.sell_price || 0;
  if (low < 0 || price < 0 || !Number.isFinite(low) || !Number.isFinite(price)) return res.status(400).json({ error: "Enter valid stock warning and sale price values" });
  const r = run("INSERT INTO inventory_items(name,unit,low_stock,sell_price,created,actor) VALUES(?,?,?,?,?,?)", b.name.trim(), String(b.unit || "unit").trim().slice(0, 24) || "unit", low, price, today(), req.u.name);
  audit(req, "inventory.add", { id: r.lastInsertRowid }); res.json({ id: r.lastInsertRowid });
});
app.get("/api/inventory/:id", ow, (req, res) => {
  const item = one("SELECT * FROM inventory_items WHERE id=?", req.params.id); if (!item) return res.status(404).json({ error: "Inventory item not found" });
  res.json({ ...item, moves: all("SELECT * FROM inventory_moves WHERE item_id=? ORDER BY date DESC,id DESC LIMIT 300", item.id) });
});
app.patch("/api/inventory/:id", ow, (req, res) => {
  const b = req.body, item = one("SELECT * FROM inventory_items WHERE id=?", req.params.id); if (!item) return res.status(404).json({ error: "Inventory item not found" });
  const name = String(b.name ?? item.name).trim(), low = b.low_stock === undefined ? item.low_stock : +b.low_stock, price = b.sell_price === undefined ? item.sell_price : +b.sell_price;
  if (!name || !(low >= 0) || !(price >= 0) || !Number.isFinite(low) || !Number.isFinite(price)) return res.status(400).json({ error: "Enter a valid item name, stock warning and sale price" });
  db.transaction(() => {
    run("UPDATE inventory_items SET name=?,unit=?,low_stock=?,sell_price=? WHERE id=?", name, String(b.unit ?? item.unit).trim().slice(0, 24) || "unit", low, price, item.id);
    if (b.active !== undefined) run("UPDATE inventory_items SET active=? WHERE id=?", b.active === true || +b.active === 1 ? 1 : 0, item.id);
    audit(req, "inventory.edit", { id: item.id });
  })(); res.json({ ok: true });
});
app.post("/api/inventory/:id/move", ow, (req, res) => {
  const item = one("SELECT * FROM inventory_items WHERE id=?", req.params.id), b = req.body;
  if (!item || !item.active) return res.status(404).json({ error: "Active inventory item not found" });
  if (!validDate(b.date)) return res.status(400).json({ error: "Choose a valid date" });
  const qty = +b.quantity; if (!Number.isFinite(qty) || qty === 0) return res.status(400).json({ error: "Enter a non-zero quantity" });
  if (b.kind === "adjustment") {
    if (item.quantity + qty < -0.000001) return res.status(400).json({ error: "Stock correction cannot make stock negative" });
    const move = db.transaction(() => {
      const r = run("INSERT INTO inventory_moves(item_id,date,kind,quantity,note,actor,created) VALUES(?,?,'adjustment',?,?,?,?)", item.id, b.date, qty, b.note || "Stock count correction", req.u.name, new Date().toISOString());
      const quantity = +Math.max(0, item.quantity + qty).toFixed(4);
      run("UPDATE inventory_items SET quantity=? WHERE id=?", quantity, item.id); audit(req, "inventory.adjust", { id: item.id, quantity: qty }); return { id: r.lastInsertRowid, quantity };
    })(); return res.json(move);
  }
  if (!(qty > 0) || !["receive", "sale"].includes(b.kind)) return res.status(400).json({ error: "Choose Receive stock, Record sale, or Stock correction" });
  const unitPrice = b.kind === "sale" ? (+b.unit_price || item.sell_price) : +b.unit_price;
  if (!(unitPrice > 0) || !Number.isFinite(unitPrice)) return res.status(400).json({ error: "Enter a valid unit price" });
  if (b.kind === "sale" && qty > item.quantity + 0.000001) return res.status(400).json({ error: "There is not enough stock for this sale" });
  const total = +(qty * unitPrice).toFixed(4), ledgerType = b.kind === "receive" ? "expense" : "income", category = b.kind === "receive" ? "Materials" : "Sales";
  const move = db.transaction(() => {
    const note = `${b.kind === "receive" ? "Stock purchase" : "Stock sale"}: ${item.name}${b.note ? " · " + b.note : ""}`;
    const l = run("INSERT INTO ledger(date,type,amount,orig,cur,category,note,actor) VALUES(?,?,?,?,?,?,?,?)", b.date, ledgerType, total, total, "USD", category, note, req.u.name);
    const r = run("INSERT INTO inventory_moves(item_id,date,kind,quantity,unit_price,total,note,ledger_id,actor,created) VALUES(?,?,?,?,?,?,?,?,?,?)", item.id, b.date, b.kind, qty, unitPrice, total, b.note || "", l.lastInsertRowid, req.u.name, new Date().toISOString());
    let quantity;
    if (b.kind === "receive") {
      quantity = item.quantity + qty; const avg = (item.quantity * item.avg_cost + qty * unitPrice) / quantity;
      run("UPDATE inventory_items SET quantity=?,avg_cost=? WHERE id=?", +quantity.toFixed(4), +avg.toFixed(4), item.id);
    } else {
      quantity = +Math.max(0, item.quantity - qty).toFixed(4);
      run("UPDATE inventory_items SET quantity=?,avg_cost=CASE WHEN ?<=0.000001 THEN 0 ELSE avg_cost END WHERE id=?", quantity, quantity, item.id);
    }
    audit(req, `inventory.${b.kind}`, { id: item.id, move: r.lastInsertRowid, quantity: qty, amount: total }); return { id: r.lastInsertRowid, ledger_id: l.lastInsertRowid, quantity, total };
  })();
  res.json(move);
});

// receipt / invoice / bank-app screenshots attached to an income or expense entry (max 8 per entry, 8 MB each)
const IMG = b => b.length > 12 && ((b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) ? "image/jpeg" : (b[0] === 0x89 && b.toString("latin1", 1, 4) === "PNG") ? "image/png" : (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") ? "image/webp" : null);
app.get("/api/ledger/:id/attachments", ow, (req, res) => res.json(all("SELECT id,mime,name,size,created FROM attachments WHERE ledger_id=? ORDER BY id", req.params.id)));
app.post("/api/ledger/:id/attachments", ow, express.raw({ type: ["image/jpeg", "image/png", "image/webp"], limit: "8mb" }), (req, res) => {
  const id = +req.params.id, b = req.body;
  if (!one("SELECT 1 FROM ledger WHERE id=?", id)) return res.status(404).json({ error: "Entry not found" });
  const mime = Buffer.isBuffer(b) && IMG(b); if (!mime) return res.status(400).json({ error: "Send a JPEG, PNG or WebP image" });
  if (one("SELECT COUNT(*) n FROM attachments WHERE ledger_id=?", id).n >= 8) return res.status(400).json({ error: "Up to 8 photos per entry" });
  let name = "photo"; try { name = decodeURIComponent(String(req.headers["x-filename"] || "photo")).slice(0, 80); } catch {}
  const r = run("INSERT INTO attachments(ledger_id,mime,name,size,data,created,actor) VALUES(?,?,?,?,?,?,?)", id, mime, name, b.length, b, new Date().toISOString(), req.u.name);
  audit(req, "photo.add", { entry: id, size: b.length }); res.json({ id: r.lastInsertRowid });
});
app.get("/api/attachments/:id", ow, (req, res) => {
  const a = one("SELECT mime,data FROM attachments WHERE id=?", req.params.id); if (!a) return res.status(404).json({ error: "Not found" });
  res.set({ "content-type": a.mime, "cache-control": "private, max-age=86400" }); res.send(a.data);
});
app.delete("/api/attachments/:id", ow, (req, res) => { run("DELETE FROM attachments WHERE id=?", req.params.id); audit(req, "photo.delete", { id: req.params.id }); res.json({ ok: true }); });
const localDay = iso => new Date(iso).toLocaleDateString("en-CA");
app.get("/api/finance", ow, (req, res) => {
  const f = req.query.from || today().slice(0, 8) + "01", t = req.query.to || today(), g = +req.query.group || 0;
  const rows = all(`SELECT l.*,g.name gname,(SELECT COUNT(*) FROM attachments a WHERE a.ledger_id=l.id) att FROM ledger l LEFT JOIN expense_groups g ON g.id=l.group_id WHERE l.date BETWEEN ? AND ? ${g ? "AND l.group_id=" + g : ""} ORDER BY l.date,l.id`, f, t);
  const sal = g ? [] : all("SELECT * FROM payments").filter(p => { const d = localDay(p.paid_at); return d >= f && d <= t; })
    .map(p => { const r = report(p.month, p.user_id)[0], staff = one("SELECT name FROM users WHERE id=?", p.user_id); return { name: p.staff_name || (r && r.name) || (staff && staff.name) || "Staff", month: p.month, date: localDay(p.paid_at), net: +(p.amount ?? (r && r.net) ?? 0) }; });
  const G = {}, C = {}, D = {}, add = (m, k, type, amt) => { const o = m[k] = m[k] || { name: k, income: 0, expense: 0, items: 0 }; o[type] += amt; o.items++; };
  rows.forEach(r => { add(G, r.gname || "No group", r.type, r.amount); add(C, r.category, r.type, r.amount); add(D, r.date, r.type, r.amount); });
  const sum = (a, k) => +a.reduce((n, x) => n + x[k], 0).toFixed(2), I = sum(rows.filter(r => r.type === "income"), "amount"), E = sum(rows.filter(r => r.type === "expense"), "amount"), S = sum(sal, "net");
  res.json({ from: f, to: t, group: g ? (one("SELECT name FROM expense_groups WHERE id=?", g) || {}).name : null, company: settings().company, rows, salaries: sal,
    totals: { income: I, expense: E, salaries: S, profit: +(I - E - S).toFixed(2) },
    byGroup: Object.values(G).sort((a, b) => b.expense - a.expense), byCategory: Object.values(C).sort((a, b) => b.income + b.expense - a.income - a.expense), byDay: Object.values(D).sort((a, b) => a.name < b.name ? -1 : 1) });
});

// diesel / fuel management: purchases (tank or direct fill), usage per vehicle, stock checks, efficiency
app.get("/api/fuel/assets", any, (req, res) => res.json(all(`SELECT * FROM fuel_assets ${req.u.role === "owner" ? "" : "WHERE active=1"} ORDER BY active DESC,name`)));
app.post("/api/fuel/assets", ow, (req, res) => {
  const b = req.body; if (!(b.name || "").trim()) return res.status(400).json({ error: "Enter a name" });
  const r = run("INSERT INTO fuel_assets(name,plate,meter,capacity) VALUES(?,?,?,?)", b.name.trim(), b.plate || "", b.meter === "hours" ? "hours" : "km", +b.capacity || 0);
  audit(req, "fuel.asset.add", b); res.json({ id: r.lastInsertRowid });
});
app.patch("/api/fuel/assets/:id", ow, (req, res) => {
  ["name", "plate", "meter", "capacity", "active"].forEach(k => req.body[k] !== undefined && run(`UPDATE fuel_assets SET ${k}=? WHERE id=?`, req.body[k], req.params.id));
  audit(req, "fuel.asset.edit", { id: req.params.id }); res.json({ ok: true });
});
app.post("/api/fuel/log", ow, (req, res) => {
  try {
    const b = req.body, kind = b.kind, liters = +b.liters;
    if (!["purchase", "usage", "check"].includes(kind)) throw new Error("Bad entry type");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date || "")) throw new Error("Enter a valid date");
    if (!(liters >= 0) || liters > 100000) throw new Error("Check the liters");
    if (kind !== "check" && !(liters > 0)) throw new Error("Enter the liters");
    if (kind === "usage" && !b.asset_id) throw new Error("Choose the vehicle or machine");
    let price = null, total = null, lid = null;
    if (kind === "purchase") {
      price = +b.price; if (!(price > 0)) throw new Error("Enter the price per liter");
      total = +(liters * price).toFixed(2);
      if (b.expense !== false) lid = run("INSERT INTO ledger(date,type,amount,orig,cur,group_id,category,note,actor) VALUES(?,?,?,?,?,?,?,?,?)", b.date, "expense", total, +b.orig || total, b.cur === "KHR" ? "KHR" : "USD", b.group_id || null, "Fuel", "Diesel " + liters + " L" + (b.supplier ? " · " + b.supplier : ""), req.u.name).lastInsertRowid;
    }
    const r = run("INSERT INTO fuel_log(date,kind,liters,price,total,supplier,asset_id,group_id,meter,driver,note,ledger_id,actor) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)", b.date, kind, liters, price, total, b.supplier || "", b.asset_id || null, b.group_id || null, b.meter ?? null, b.driver || "", b.note || "", lid, req.u.name);
    audit(req, "fuel." + kind, { liters, asset: b.asset_id }); res.json({ id: r.lastInsertRowid });
  } catch (e) { res.status(400).json({ error: e.message }); }
});
app.post("/api/fuel/use", any, (req, res) => { // staff/drivers record their own diesel use
  const b = req.body, liters = +b.liters, a = one("SELECT * FROM fuel_assets WHERE id=? AND active=1", +b.asset_id);
  if (!a) return res.status(400).json({ error: "Choose a vehicle or machine" });
  if (!(liters > 0) || liters > 2000) return res.status(400).json({ error: "Check the liters" });
  run("INSERT INTO fuel_log(date,kind,liters,asset_id,meter,driver,note,actor) VALUES(?,?,?,?,?,?,?,?)", today(), "usage", liters, a.id, b.meter ?? null, req.u.name, String(b.note || "").slice(0, 200), req.u.name);
  tg(`⛽ ${req.u.name} used ${liters} L diesel on ${a.name}`); res.json({ ok: true });
});
app.delete("/api/fuel/log/:id", ow, (req, res) => {
  const r = one("SELECT * FROM fuel_log WHERE id=?", req.params.id); if (r && r.ledger_id) { run("DELETE FROM attachments WHERE ledger_id=?", r.ledger_id); run("DELETE FROM ledger WHERE id=?", r.ledger_id); }
  run("DELETE FROM fuel_log WHERE id=?", req.params.id); audit(req, "fuel.delete", { id: req.params.id }); res.json({ ok: true });
});
function fuelSummary(f, t) {
  const rowsAll = all("SELECT l.*,a.name aname,a.meter mtype,g.name gname FROM fuel_log l LEFT JOIN fuel_assets a ON a.id=l.asset_id LEFT JOIN expense_groups g ON g.id=l.group_id ORDER BY l.date,l.id");
  const isUse = r => r.kind === "usage" || (r.kind === "purchase" && r.asset_id); // filling a vehicle directly = bought and used at once
  let stock = 0;
  rowsAll.forEach(r => {
    if (r.kind === "purchase" && !r.asset_id) stock += r.liters; else if (r.kind === "usage") stock -= r.liters;
    else if (r.kind === "check") { r.variance = +(r.liters - stock).toFixed(1); stock = r.liters; }
  });
  const P = rowsAll.filter(r => r.date >= f && r.date <= t), buys = P.filter(r => r.kind === "purchase"), allBuys = rowsAll.filter(r => r.kind === "purchase");
  const avgOf = a => { const l = a.reduce((n, r) => n + r.liters, 0); return l ? a.reduce((n, r) => n + r.total, 0) / l : 0; };
  const avg = avgOf(buys) || avgOf(allBuys), cost = r => r.kind === "purchase" ? r.total : r.liters * avg;
  const sumBy = (rows, key) => { const m = {}; rows.forEach(r => { const k = key(r); if (!k) return; const o = m[k] = m[k] || { name: k, liters: 0, cost: 0 }; o.liters += r.liters; o.cost += cost(r); }); return Object.values(m).map(o => ({ ...o, liters: +o.liters.toFixed(1), cost: +o.cost.toFixed(2) })).sort((a, b) => b.liters - a.liters); };
  const eff = (rows, mt) => { // consumption between meter readings: L/100km or L/hour
    const m = rows.filter(r => r.meter != null), k = mt === "hours" ? 1 : 100; let d = 0, l = 0, last = null, n = 0;
    for (let i = 1; i < m.length; i++) { const dist = m[i].meter - m[i - 1].meter; if (dist > 0 && m[i].liters > 0) { d += dist; l += m[i].liters; n++; last = m[i].liters / dist * k; } }
    return d ? { avg: +(l / d * k).toFixed(2), last: last && +last.toFixed(2), n, flag: n >= 3 && last > l / d * k * 1.3 } : null;
  };
  const useP = P.filter(isUse);
  const byAsset = sumBy(useP, r => r.aname).map(a => { const rows = rowsAll.filter(r => isUse(r) && r.aname === a.name), mt = (rows[0] || {}).mtype; return { ...a, unit: mt === "hours" ? "L/h" : "L/100km", eff: eff(rows, mt) }; });
  return { from: f, to: t, company: settings().company, hasData: rowsAll.length > 0, stock: +stock.toFixed(1), low: +settings().fuel_low || 0,
    bought: { liters: +buys.reduce((n, r) => n + r.liters, 0).toFixed(1), cost: +buys.reduce((n, r) => n + r.total, 0).toFixed(2), avg: +avg.toFixed(4) },
    used: { liters: +useP.reduce((n, r) => n + r.liters, 0).toFixed(1), cost: +useP.reduce((n, r) => n + cost(r), 0).toFixed(2) },
    byAsset, byGroup: sumBy(useP, r => r.gname), bySupplier: sumBy(buys, r => r.supplier).map(s => ({ ...s, avg: s.liters ? +(s.cost / s.liters).toFixed(4) : 0 })),
    priceTrend: allBuys.slice(-12).map(r => ({ date: r.date, price: +(r.total / r.liters).toFixed(4) })), checks: rowsAll.filter(r => r.kind === "check").slice(-5).reverse(), rows: P };
}
app.get("/api/fuel/summary", ow, (req, res) => res.json(fuelSummary(req.query.from || today().slice(0, 8) + "01", req.query.to || today())));
const fuelLine = () => { const s = fuelSummary("2000-01-01", "2999-12-31"); return s.hasData ? `\n⛽ Diesel stock: ${s.stock.toFixed(0)} L${s.low && s.stock < s.low ? " ⚠ LOW" : ""}` : ""; };

// owner/staff PIN change and database backup download
app.post("/api/me/pin", any, (req, res) => {
  const u = one("SELECT * FROM users WHERE id=?", req.u.id), pin = String(req.body.pin || "");
  if (!bcrypt.compareSync(String(req.body.old || ""), u.pin_hash)) return res.status(400).json({ error: "Current PIN is wrong" });
  if (!/^\d{4,8}$/.test(pin)) return res.status(400).json({ error: "New PIN must be 4 to 8 digits" });
  run("UPDATE users SET pin_hash=? WHERE id=?", bcrypt.hashSync(pin, 10), req.u.id); audit(req, "pin.change", {}); res.json({ ok: true });
});
app.get("/api/backup", ow, async (req, res) => {
  const f = path.join(os.tmpdir(), "teamdesk-backup-" + Date.now() + ".db");
  try { await db.backup(f); audit(req, "backup", {}); res.download(f, "teamdesk-backup-" + today() + ".db", () => fs.unlink(f, () => {})); }
  catch (e) { res.status(500).json({ error: e.message }); }
});
const restoreRaw = express.raw({ type: ["application/octet-stream", "application/x-sqlite3"], limit: "200mb" });
const quoteIdent = s => `"${String(s).replace(/"/g, '""')}"`;
function openRestoreDb(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 100 || bytes.subarray(0, 16).toString() !== "SQLite format 3\0") throw new Error("This is not a valid SQLite backup file");
  const file = path.join(os.tmpdir(), `teamdesk-restore-${process.pid}-${Date.now()}.db`); fs.writeFileSync(file, bytes);
  let source;
  try {
    source = new Database(file, { readonly: true, fileMustExist: true });
    const check = source.pragma("integrity_check");
    if (!check.length || check.some(x => Object.values(x)[0] !== "ok")) throw new Error("The backup failed its integrity check");
    const tables = source.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(x => x.name);
    const required = ["users", "attendance", "leaves", "loans", "tasks", "payments", "settings", "audit", "holidays", "ledger"];
    if (required.some(x => !tables.includes(x))) throw new Error("This backup is missing required Team Desk data tables");
    if (!source.prepare("SELECT 1 FROM users WHERE role='owner' LIMIT 1").get()) throw new Error("This backup does not contain an owner account");
    if (tables.some(x => !/^[A-Za-z_][A-Za-z0-9_]*$/.test(x))) throw new Error("The backup contains an unsupported table name");
    const count = name => tables.includes(name) ? source.prepare(`SELECT COUNT(*) n FROM ${quoteIdent(name)}`).get().n : 0;
    const company = tables.includes("settings") ? (source.prepare("SELECT value FROM settings WHERE key='company'").get() || {}).value || "My Business" : "My Business";
    const staff = tables.includes("users") ? source.prepare("SELECT COUNT(*) n FROM users WHERE role='staff'").get().n : 0;
    return { source, file, tables, summary: { company, tables: tables.length, staff, attendance: count("attendance"), moneyEntries: count("ledger"), customers: count("customers"), customerEntries: count("customer_entries"), recurringBills: count("recurring_expenses"), attachments: count("attachments") } };
  } catch (e) { if (source) source.close(); fs.unlinkSync(file); throw e; }
}
function closeRestoreDb(x) { try { x.source.close(); } finally { try { fs.unlinkSync(x.file); } catch {} } }
app.post("/api/restore/preview", ow, restoreRaw, (req, res) => {
  let x;
  try { x = openRestoreDb(req.body); res.json({ ok: true, summary: x.summary }); }
  catch (e) { return res.status(400).json({ error: e.message }); }
  finally { if (x) closeRestoreDb(x); }
});
app.post("/api/restore", ow, restoreRaw, (req, res) => {
  let incoming;
  try {
    incoming = openRestoreDb(req.body);
    const targetTables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(x => x.name);
    const unknown = incoming.tables.filter(x => !targetTables.includes(x));
    if (unknown.length) throw new Error("This backup was made by a newer version. Update Team Desk before restoring it.");
    for (const table of incoming.tables) {
      const srcCols = incoming.source.prepare(`PRAGMA table_info(${quoteIdent(table)})`).all(), dstCols = db.prepare(`PRAGMA table_info(${quoteIdent(table)})`).all();
      const dstNames = new Set(dstCols.map(x => x.name));
      if (srcCols.some(x => !dstNames.has(x.name))) throw new Error(`The backup has an unsupported schema for ${table}`);
      const srcNames = new Set(srcCols.map(x => x.name));
      if (dstCols.some(x => !srcNames.has(x.name) && x.notnull && x.dflt_value === null && !x.pk)) throw new Error(`The backup is missing required ${table} fields`);
    }
    const incomingPath = incoming.file.replace(/'/g, "''");
    db.exec(`ATTACH DATABASE '${incomingPath}' AS incoming_backup`);
    try {
      db.transaction(() => {
        targetTables.forEach(t => db.exec(`DELETE FROM ${quoteIdent(t)}`));
        incoming.tables.forEach(t => {
          const cols = incoming.source.prepare(`PRAGMA table_info(${quoteIdent(t)})`).all().map(x => x.name);
          const shared = cols.filter(c => targetTables.includes(t) && db.prepare(`PRAGMA table_info(${quoteIdent(t)})`).all().some(x => x.name === c));
          if (shared.length) { const names = shared.map(quoteIdent).join(","); db.exec(`INSERT INTO main.${quoteIdent(t)} (${names}) SELECT ${names} FROM incoming_backup.${quoteIdent(t)}`); }
        });
        run("INSERT OR REPLACE INTO settings(key,value) VALUES('session_version',?)", String((+settings().session_version || 1) + 1));
        audit(req, "restore", incoming.summary);
      })();
    } finally { db.exec("DETACH DATABASE incoming_backup"); }
    res.json({ ok: true, summary: incoming.summary });
  } catch (e) { res.status(400).json({ error: e.message }); }
  finally { if (incoming) closeRestoreDb(incoming); }
});

// settings + audit
app.get("/api/settings", ow, (req, res) => res.json(settings()));
app.put("/api/settings", ow, (req, res) => { Object.keys(DEF).filter(k => k !== "session_version").forEach(k => req.body[k] !== undefined && run("INSERT OR REPLACE INTO settings VALUES(?,?)", k, String(req.body[k]))); audit(req, "settings", req.body); res.json(settings()); });
app.get("/api/audit", ow, (req, res) => res.json(all("SELECT * FROM audit ORDER BY id DESC LIMIT 200")));

// daily Telegram summary (needs TELEGRAM_TOKEN and TELEGRAM_CHAT); time from SUMMARY_TIME, default 20:00
let lastSummary = "";
const summaryTimer = setInterval(() => {
  const d = today(); if (hhmm() !== (process.env.SUMMARY_TIME || "20:00") || lastSummary === d) return; lastSummary = d;
  const r = all("SELECT type,SUM(amount) s FROM ledger WHERE date=? GROUP BY type", d), inc = (r.find(x => x.type === "income") || {}).s || 0, exp = (r.find(x => x.type === "expense") || {}).s || 0;
  const a = all("SELECT status,COUNT(*) n FROM attendance WHERE date=? GROUP BY status", d).map(x => x.status + " " + x.n).join(", ");
  tg(`📊 ${settings().company} · ${d}\nIncome $${inc.toFixed(2)} · Expenses $${exp.toFixed(2)} · Net $${(inc - exp).toFixed(2)}\nAttendance: ${a || "no records"}${fuelLine()}`);
}, 30000);

app.use((e, req, res, next) => {
  if (res.headersSent) return next(e);
  const status = Number(e.status || e.statusCode), clientError = status === 400 || status === 413 || status === 415;
  console.error("Request failed:", e);
  res.status(clientError ? status : 500).json({ error: clientError ? e.message : "The server could not complete that request." });
});
const port = Number(process.env.PORT || 3000);
const server = app.listen(port, () => console.log("Team Desk running on port " + port));
if (server && typeof process.once === "function") {
  let shuttingDown = false;
  const shutdown = signal => {
    if (shuttingDown) return;
    shuttingDown = true; clearInterval(summaryTimer);
    console.log(signal + " received; waiting for active requests to finish.");
    server.close(error => {
      try { db.close(); } catch {}
      if (error) { console.error("Shutdown failed:", error); process.exitCode = 1; }
    });
    const forceExit = setTimeout(() => { console.error("Forcing shutdown after timeout."); process.exit(1); }, 10000);
    forceExit.unref?.();
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}
