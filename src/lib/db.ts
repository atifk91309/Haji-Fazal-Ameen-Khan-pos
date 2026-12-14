import Database from "@tauri-apps/plugin-sql";

// ============ SHOP INFO - LOCKED ============
export const SHOP = {
  name: "SIKANDAR TOBACCO COMMISSION AGENT",
  owner: "Haji Fazal Ameen Khan",
  phone: "0333-6207777",
  phone2: "0345-9701670",
  address: "SHEWA SWABI",
};

export function nowLocal(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export function fmtDate(dateStr: string): string {
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()}`;
}

// ============ TYPES ============
export interface Customer {
  id: number;
  name: string;
  phone: string;
  cnic: string;
  address: string;
  total_udhar: number;
}

export interface BillItem {
  id?: number;
  bill_id?: number;
  zameendar_name: string;
  bora: number;
  wazan: number;
  dar: number;
  raqam: number;
}

export interface BillExpenses {
  bardana: number;
  tulai: number;
  tractor: number;
  market_fee: number;
  mutafarriq: number;
  piyai: number;
  commission: number;
  sutli_rasi: number;
}

export interface TobaccoBill {
  id: number;
  bill_no: number;
  bill_to: string;
  customer_id: number | null;
  total_raqam: number;
  total_kharcha: number;
  grand_total: number;
  cash: number;
  baqi: number;
  payment_type: string;
  expenses: BillExpenses;
  created_at: string;
  items?: BillItem[];
}

export interface KhataEntry {
  id: number;
  customer_id: number;
  amount: number;
  note: string;
  type: string;
  reason: string;
  created_at: string;
}

export const EMPTY_EXPENSES: BillExpenses = {
  bardana: 0,
  tulai: 0,
  tractor: 0,
  market_fee: 0,
  mutafarriq: 0,
  piyai: 0,
  commission: 0,
  sutli_rasi: 0,
};

export function totalKharcha(e: BillExpenses): number {
  return (e.bardana || 0) + (e.tulai || 0) + (e.tractor || 0) + (e.market_fee || 0) + (e.mutafarriq || 0) + (e.piyai || 0) + (e.commission || 0) + (e.sutli_rasi || 0);
}

// ============ DB SETUP ============
let dbPromise: Promise<Database> | null = null;
let writeQueue: Promise<unknown> = Promise.resolve();
export function withWrite<T>(fn: () => Promise<T>): Promise<T> {
  const run: Promise<T> = writeQueue.then(() => fn(), () => fn());
  writeQueue = run.then(() => undefined, () => undefined);
  return run;
}

export async function getDb(): Promise<Database> {
  if (!dbPromise) dbPromise = initDb();
  return dbPromise;
}

async function initDb(): Promise<Database> {
  const db = await Database.load("sqlite:sikandar-tobacco.db");
  await db.execute(`PRAGMA journal_mode = WAL`);
  await db.execute(`PRAGMA synchronous = NORMAL`);
  await db.execute(`PRAGMA busy_timeout = 5000`);
  await db.execute(`PRAGMA foreign_keys = ON`);

  await db.execute(`CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT, phone TEXT, cnic TEXT DEFAULT '', address TEXT DEFAULT '',
    total_udhar REAL DEFAULT 0
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS bills (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bill_no INTEGER,
    bill_to TEXT,
    customer_id INTEGER,
    total_raqam REAL DEFAULT 0,
    total_kharcha REAL DEFAULT 0,
    grand_total REAL DEFAULT 0,
    cash REAL DEFAULT 0,
    baqi REAL DEFAULT 0,
    payment_type TEXT DEFAULT 'cash',
    bardana REAL DEFAULT 0,
    tulai REAL DEFAULT 0,
    tractor REAL DEFAULT 0,
    market_fee REAL DEFAULT 0,
    mutafarriq REAL DEFAULT 0,
    piyai REAL DEFAULT 0,
    commission REAL DEFAULT 0,
    sutli_rasi REAL DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS bill_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bill_id INTEGER,
    zameendar_name TEXT,
    bora REAL DEFAULT 0,
    wazan REAL DEFAULT 0,
    dar REAL DEFAULT 0,
    raqam REAL DEFAULT 0
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS khata (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER, amount REAL, note TEXT,
    type TEXT, reason TEXT DEFAULT 'tobacco', created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )`);

  await db.execute(`CREATE INDEX IF NOT EXISTS idx_bills_created ON bills(created_at)`);
  await db.execute(`CREATE INDEX IF NOT EXISTS idx_bill_items_bill ON bill_items(bill_id)`);
  await db.execute(`CREATE INDEX IF NOT EXISTS idx_khata_customer ON khata(customer_id)`);
  await db.execute(`CREATE INDEX IF NOT EXISTS idx_customers_name ON customers(name)`);
  return db;
}

function normalizePhone(p: string) {
  let s = (p || "").replace(/[\s-]/g, "");
  if (s.startsWith("+92")) s = "0" + s.slice(3);
  if (s.startsWith("92") && s.length === 12) s = "0" + s.slice(2);
  return s;
}

async function findOrCreateCustomerInternal(db: Database, name: string, phone = ""): Promise<number> {
  const clean = name.trim();
  if (!clean) return 0;
  const cleanPhone = normalizePhone(phone);
  if (cleanPhone) {
    const all = await db.select<Customer[]>("SELECT * FROM customers");
    const byPhone = all.find((c) => normalizePhone(c.phone || "") === cleanPhone);
    if (byPhone) return byPhone.id;
  }
  const found = await db.select<Customer[]>("SELECT * FROM customers WHERE LOWER(name) = LOWER($1) LIMIT 1", [clean]);
  if (found.length > 0) return found[0].id;
  const res = await db.execute("INSERT INTO customers (name, phone, cnic, address, total_udhar) VALUES ($1,$2,'','',0)", [clean, cleanPhone]);
  return Number(res.lastInsertId ?? 0);
}

export async function getOrCreateCustomer(name: string, phone = ""): Promise<number> {
  return withWrite(async () => {
    const db = await getDb();
    return findOrCreateCustomerInternal(db, name, phone);
  });
}

// ============ BILL SAVE ============
export async function saveTobaccoBill(args: {
  bill_to: string;
  phone?: string;
  items: { zameendar_name: string; bora: number; wazan: number; dar: number }[];
  expenses: BillExpenses;
  cash: number;
  payment_type: "cash" | "udhar" | "advance";
}): Promise<number> {
  return withWrite(async () => {
    const db = await getDb();
    if (!args.bill_to.trim()) throw new Error("Bill To naam likho");
    if (args.items.length === 0) throw new Error("Kam se kam 1 line likho");
    for (let i = 0; i < args.items.length; i++) {
      const it = args.items[i];
      if ((it.wazan || 0) <= 0) throw new Error(`Line ${i + 1} ka Wazan likho`);
      if ((it.dar || 0) <= 0) throw new Error(`Line ${i + 1} ka Dar likho`);
    }
    const itemsWithRaqam = args.items.map((it) => ({
      zameendar_name: (it.zameendar_name || "").trim() || args.bill_to.trim() || "-",
      bora: it.bora || 0,
      wazan: it.wazan,
      dar: it.dar,
      raqam: Math.round(it.wazan * it.dar * 100) / 100,
    }));
    const totalRaqam = itemsWithRaqam.reduce((s, it) => s + it.raqam, 0);
    const kharcha = totalKharcha(args.expenses);
    const grandTotal = Math.max(0, totalRaqam - kharcha);
    const cashVal = Math.max(0, Math.min(args.cash || 0, grandTotal));
    const baqi = Math.max(0, grandTotal - cashVal);
    if (args.payment_type === "cash" && cashVal < grandTotal) throw new Error("Cash wale bill me poora paisa likho, warna Udhar / Advance select karo");
    if (args.payment_type === "udhar" && cashVal >= grandTotal && grandTotal > 0) throw new Error("Advance Total ke barabar hai - Cash select karo");

    const last = await db.select<{ n: number }[]>("SELECT COALESCE(MAX(bill_no), 0) as n FROM bills");
    const billNo = (last[0]?.n ?? 0) + 1;

    let custId: number | null = null;
    if (args.bill_to.trim()) {
      custId = await findOrCreateCustomerInternal(db, args.bill_to, args.phone || "");
    }

    const res = await db.execute(
      "INSERT INTO bills (bill_no, bill_to, customer_id, total_raqam, total_kharcha, grand_total, cash, baqi, payment_type, bardana, tulai, tractor, market_fee, mutafarriq, piyai, commission, sutli_rasi, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)",
      [billNo, args.bill_to.trim(), custId, totalRaqam, kharcha, grandTotal, cashVal, baqi, args.payment_type, args.expenses.bardana || 0, args.expenses.tulai || 0, args.expenses.tractor || 0, args.expenses.market_fee || 0, args.expenses.mutafarriq || 0, args.expenses.piyai || 0, args.expenses.commission || 0, args.expenses.sutli_rasi || 0, nowLocal()]
    );
    const billId = Number(res.lastInsertId ?? 0);
    if (!billId) throw new Error("Bill save nahi hua");

    for (const it of itemsWithRaqam) {
      await db.execute(
        "INSERT INTO bill_items (bill_id, zameendar_name, bora, wazan, dar, raqam) VALUES ($1,$2,$3,$4,$5,$6)",
        [billId, it.zameendar_name.trim(), it.bora || 0, it.wazan, it.dar, it.raqam]
      );
    }

    if (custId && grandTotal > 0) {
      if (args.payment_type !== "cash") {
        await db.execute("INSERT INTO khata (customer_id, amount, note, type, reason, created_at) VALUES ($1,$2,$3,'udhar','tobacco',$4)",
          [custId, grandTotal, `Bill #${billNo} - ${args.bill_to.trim()}`, nowLocal()]);
        if (cashVal > 0) {
          await db.execute("INSERT INTO khata (customer_id, amount, note, type, reason, created_at) VALUES ($1,$2,$3,'paid','tobacco',$4)",
            [custId, cashVal, `Advance - Bill #${billNo}`, nowLocal()]);
        }
        await db.execute("UPDATE customers SET total_udhar = total_udhar + $1 WHERE id = $2", [baqi, custId]);
      }
    }
    return billId;
  });
}

export async function getBills(limit = 50): Promise<TobaccoBill[]> {
  const db = await getDb();
  const rows = await db.select<TobaccoBill[]>("SELECT * FROM bills ORDER BY id DESC LIMIT $1", [limit]);
  for (const b of rows) {
    b.items = await db.select<BillItem[]>("SELECT * FROM bill_items WHERE bill_id=$1 ORDER BY id ASC", [b.id]);
    b.expenses = {
      bardana: (b as unknown as { bardana: number }).bardana || 0,
      tulai: (b as unknown as { tulai: number }).tulai || 0,
      tractor: (b as unknown as { tractor: number }).tractor || 0,
      market_fee: (b as unknown as { market_fee: number }).market_fee || 0,
      mutafarriq: (b as unknown as { mutafarriq: number }).mutafarriq || 0,
      piyai: (b as unknown as { piyai: number }).piyai || 0,
      commission: (b as unknown as { commission: number }).commission || 0,
      sutli_rasi: (b as unknown as { sutli_rasi: number }).sutli_rasi || 0,
    };
  }
  return rows;
}

export async function getNextBillNo(): Promise<number> {
  const db = await getDb();
  const r = await db.select<{ n: number }[]>("SELECT COALESCE(MAX(bill_no), 0) as n FROM bills");
  return (r[0]?.n ?? 0) + 1;
}

// ============ DASHBOARD ============
export async function getCashVsUdharBill(period: "today" | "month" | "year"): Promise<{ cash: number; udhar: number; total: number }> {
  const db = await getDb();
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  let from = "";
  if (period === "today") from = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  else if (period === "month") from = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`;
  else from = `${now.getFullYear()}-01-01`;
  const rows = await db.select<{ cash: number; udhar: number; total: number }[]>(
    `SELECT
      COALESCE(SUM(cash),0) as cash,
      COALESCE(SUM(baqi),0) as udhar,
      COALESCE(SUM(grand_total),0) as total
     FROM bills WHERE date(created_at) >= date($1)`,
    [from]
  );
  return { cash: rows[0]?.cash ?? 0, udhar: rows[0]?.udhar ?? 0, total: rows[0]?.total ?? 0 };
}

export async function getDashboardStats() {
  const db = await getDb();
  const custCount = await db.select<{ c: number }[]>("SELECT COUNT(*) as c FROM customers");
  const today = await db.select<{ s: number; b: number }[]>(
    "SELECT COALESCE(SUM(grand_total),0) as s, COUNT(*) as b FROM bills WHERE date(created_at) = date('now','localtime')"
  );
  const udhar = await db.select<{ u: number }[]>("SELECT COALESCE(SUM(total_udhar),0) as u FROM customers");
  const todaySplit = await getCashVsUdharBill("today");
  const monthSplit = await getCashVsUdharBill("month");
  const yearSplit = await getCashVsUdharBill("year");
  const totalBora = await db.select<{ t: number }[]>("SELECT COALESCE(SUM(bora),0) as t FROM bill_items");
  const totalWazan = await db.select<{ t: number }[]>("SELECT COALESCE(SUM(wazan),0) as t FROM bill_items");
  return {
    customers: custCount[0]?.c ?? 0,
    todaySale: today[0]?.s ?? 0,
    todayBills: today[0]?.b ?? 0,
    udhar: udhar[0]?.u ?? 0,
    totalBora: totalBora[0]?.t ?? 0,
    totalWazan: totalWazan[0]?.t ?? 0,
    todayCash: todaySplit.cash,
    todayUdhar: todaySplit.udhar,
    monthCash: monthSplit.cash,
    monthUdhar: monthSplit.udhar,
    yearCash: yearSplit.cash,
    yearUdhar: yearSplit.udhar,
  };
}

// ============ KHATA ============
export async function getKhataWithBaqaya(customerId: number): Promise<(KhataEntry & { baqaya_after: number })[]> {
  const db = await getDb();
  const rows = await db.select<KhataEntry[]>("SELECT * FROM khata WHERE customer_id=$1 ORDER BY id ASC", [customerId]);
  let running = 0;
  return rows.map((r) => {
    if (r.type === "udhar") running += r.amount;
    else if (r.type === "paid") running -= r.amount;
    return { ...r, baqaya_after: Math.max(0, running) };
  });
}

export async function getCustomersWithBaqaya(): Promise<Customer[]> {
  const db = await getDb();
  return db.select<Customer[]>("SELECT * FROM customers ORDER BY total_udhar DESC, name ASC");
}

// ✅ WUSOOL — Reason ke saath — "Cash" bhejoge to "Wusool - Cash" ban jayega
export async function addKhataPayment(customerId: number, amount: number, note = ""): Promise<number> {
  return withWrite(async () => {
    const db = await getDb();
    if (!customerId) throw new Error("Customer nahi mila");
    if (amount <= 0) throw new Error("Wusool amount likho");
    const fresh = await db.select<{ total_udhar: number }[]>("SELECT total_udhar FROM customers WHERE id=$1", [customerId]);
    const realUdhar = fresh[0]?.total_udhar ?? 0;
    if (amount > realUdhar) throw new Error(`Baqi sirf Rs ${realUdhar.toLocaleString()} hai`);
    const cleanNote = (note || "").trim();
    const finalNote = !cleanNote
      ? "Wusool - Payment Received"
      : cleanNote.startsWith("Wusool")
        ? cleanNote
        : `Wusool - ${cleanNote}`;
    await db.execute("UPDATE customers SET total_udhar = MAX(0, total_udhar - $1) WHERE id=$2", [amount, customerId]);
    await db.execute(
      "INSERT INTO khata (customer_id, amount, note, type, reason, created_at) VALUES ($1,$2,$3,'paid','tobacco',$4)",
      [customerId, amount, finalNote, nowLocal()]
    );
    return Math.max(0, realUdhar - amount);
  });
}

export async function addNewUdharKhata(name: string, phone: string, amount: number, note: string, date?: string): Promise<number> {
  return withWrite(async () => {
    const db = await getDb();
    if (!name.trim()) throw new Error("Naam likho");
    if (!amount || amount <= 0) throw new Error("Udhar ki rakam likho");
    const custId = await findOrCreateCustomerInternal(db, name, phone);
    await db.execute(
      "INSERT INTO khata (customer_id, amount, note, type, reason, created_at) VALUES ($1,$2,$3,'udhar','purana_udhar',$4)",
      [custId, amount, note.trim() || "Naya Udhar Khata", date ? `${date} 12:00:00` : nowLocal()]
    );
    await db.execute("UPDATE customers SET total_udhar = total_udhar + $1 WHERE id = $2", [amount, custId]);
    return custId;
  });
}
export const addOldUdhar = addNewUdharKhata;

export async function addMoreUdharToCustomer(customerId: number, amount: number, note: string, date?: string): Promise<void> {
  return withWrite(async () => {
    const db = await getDb();
    if (!customerId) throw new Error("Customer nahi mila");
    if (!amount || amount <= 0) throw new Error("Udhar ki rakam likho");
    const cust = await db.select<{ id: number }[]>("SELECT id FROM customers WHERE id=$1", [customerId]);
    if (cust.length === 0) throw new Error("Customer nahi mila");
    await db.execute(
      "INSERT INTO khata (customer_id, amount, note, type, reason, created_at) VALUES ($1,$2,$3,'udhar','purana_udhar',$4)",
      [customerId, amount, note.trim() || "Aur Udhar", date ? `${date} 12:00:00` : nowLocal()]
    );
    await db.execute("UPDATE customers SET total_udhar = total_udhar + $1 WHERE id = $2", [amount, customerId]);
  });
}

export async function addCashUdhar(name: string, phone: string, amount: number, note: string, date?: string): Promise<number> {
  return withWrite(async () => {
    const db = await getDb();
    if (!name.trim()) throw new Error("Naam likho");
    if (!amount || amount <= 0) throw new Error("Udhar ki rakam likho");
    const custId = await findOrCreateCustomerInternal(db, name, phone);
    await db.execute(
      "INSERT INTO khata (customer_id, amount, note, type, reason, created_at) VALUES ($1,$2,$3,'udhar','cash_udhar',$4)",
      [custId, amount, note.trim() || "Cash Udhar diya", date ? `${date} 12:00:00` : nowLocal()]
    );
    await db.execute("UPDATE customers SET total_udhar = total_udhar + $1 WHERE id = $2", [amount, custId]);
    return custId;
  });
}

export async function addMoreCashUdhar(customerId: number, amount: number, note: string): Promise<void> {
  return withWrite(async () => {
    const db = await getDb();
    if (amount <= 0) throw new Error("Raqam likho");
    await db.execute(
      "INSERT INTO khata (customer_id, amount, note, type, reason, created_at) VALUES ($1,$2,$3,'udhar','cash_udhar',$4)",
      [customerId, amount, note.trim() || "Cash Udhar diya - Aur Diya", nowLocal()]
    );
    await db.execute("UPDATE customers SET total_udhar = total_udhar + $1 WHERE id = $2", [amount, customerId]);
  });
}

export async function updateCustomer(id: number, data: { name: string; phone: string; cnic: string; address: string }) {
  return withWrite(async () => {
    const db = await getDb();
    if (!data.name.trim()) throw new Error("Naam likho");
    await db.execute(
      "UPDATE customers SET name = $1, phone = $2, cnic = $3, address = $4 WHERE id = $5",
      [data.name.trim(), normalizePhone(data.phone || ""), data.cnic || "", data.address || "", id]
    );
  });
}

export async function deleteCustomerKhata(customerId: number): Promise<void> {
  return withWrite(async () => {
    const db = await getDb();
    const check = await db.select<{ total_udhar: number }[]>("SELECT total_udhar FROM customers WHERE id=$1", [customerId]);
    if ((check[0]?.total_udhar ?? 0) > 0) throw new Error("Udhar baqi hai — pehle Wusool karo, phir Delete hoga");
    await db.execute("DELETE FROM khata WHERE customer_id=$1", [customerId]);
    await db.execute("DELETE FROM bills WHERE customer_id=$1", [customerId]);
    await db.execute("DELETE FROM customers WHERE id=$1", [customerId]);
  });
}

export async function deleteKhataEntry(entryId: number): Promise<void> {
  return withWrite(async () => {
    const db = await getDb();
    const rows = await db.select<KhataEntry[]>("SELECT * FROM khata WHERE id=$1", [entryId]);
    const e = rows[0];
    if (!e) throw new Error("Entry nahi mili");
    if (e.note?.startsWith("Bill #") || e.note?.startsWith("Advance - Bill") || e.note?.startsWith("Wapsi")) throw new Error("Ye Bill / Wapsi wali entry hai — is ko Bill se hi theek karo, Khata se Delete nahi hogi");
    await db.execute("DELETE FROM khata WHERE id=$1", [entryId]);
    const sums = await db.select<{ udhar: number; paid: number }[]>(
      "SELECT COALESCE(SUM(CASE WHEN type='udhar' THEN amount ELSE 0 END),0) as udhar, COALESCE(SUM(CASE WHEN type='paid' THEN amount ELSE 0 END),0) as paid FROM khata WHERE customer_id=$1",
      [e.customer_id]
    );
    await db.execute("UPDATE customers SET total_udhar=$1 WHERE id=$2", [Math.max(0, (sums[0]?.udhar || 0) - (sums[0]?.paid || 0)), e.customer_id]);
  });
}

export async function updateKhataEntry(entryId: number, amount: number, note: string): Promise<void> {
  return withWrite(async () => {
    const db = await getDb();
    if (!amount || amount <= 0) throw new Error("Sahi amount likho");
    const rows = await db.select<KhataEntry[]>("SELECT * FROM khata WHERE id=$1", [entryId]);
    const e = rows[0];
    if (!e) throw new Error("Entry nahi mili");
    if (e.note?.startsWith("Bill #") || e.note?.startsWith("Advance - Bill") || e.note?.startsWith("Wapsi")) throw new Error("Ye Bill / Wapsi wali entry hai — is ko Bill se hi theek karo");
    // ✅ Wusool wali entry ka note bhi "Wusool - ..." format me rahega
    const cleanNote = (note || "").trim();
    const finalNote = !cleanNote ? e.note : cleanNote.startsWith("Wusool") ? cleanNote : `Wusool - ${cleanNote}`;
    await db.execute("UPDATE khata SET amount=$1, note=$2 WHERE id=$3", [amount, finalNote, entryId]);
    const sums = await db.select<{ udhar: number; paid: number }[]>(
      "SELECT COALESCE(SUM(CASE WHEN type='udhar' THEN amount ELSE 0 END),0) as udhar, COALESCE(SUM(CASE WHEN type='paid' THEN amount ELSE 0 END),0) as paid FROM khata WHERE customer_id=$1",
      [e.customer_id]
    );
    await db.execute("UPDATE customers SET total_udhar=$1 WHERE id=$2", [Math.max(0, (sums[0]?.udhar || 0) - (sums[0]?.paid || 0)), e.customer_id]);
  });
}

export async function deleteBill(billId: number): Promise<void> {
  return withWrite(async () => {
    const db = await getDb();
    const rows = await db.select<TobaccoBill[]>("SELECT * FROM bills WHERE id=$1", [billId]);
    const b = rows[0];
    if (!b) throw new Error("Bill nahi mila");
    if (b.customer_id && b.payment_type !== "cash") {
      await db.execute("DELETE FROM khata WHERE customer_id=$1 AND note LIKE $2", [b.customer_id, `%Bill #${b.bill_no}%`]);
      const sums = await db.select<{ udhar: number; paid: number }[]>(
        "SELECT COALESCE(SUM(CASE WHEN type='udhar' THEN amount ELSE 0 END),0) as udhar, COALESCE(SUM(CASE WHEN type='paid' THEN amount ELSE 0 END),0) as paid FROM khata WHERE customer_id=$1",
        [b.customer_id]
      );
      await db.execute("UPDATE customers SET total_udhar=$1 WHERE id=$2", [Math.max(0, (sums[0]?.udhar || 0) - (sums[0]?.paid || 0)), b.customer_id]);
    }
    await db.execute("DELETE FROM bill_items WHERE bill_id=$1", [billId]);
    await db.execute("DELETE FROM bills WHERE id=$1", [billId]);
  });
}

// ============ WAPSI / RETURN ============
export async function addBillReturn(billId: number, returnBora: number, returnWazan: number, returnDar: number, note = ""): Promise<number> {
  return withWrite(async () => {
    const db = await getDb();
    if (returnWazan <= 0) throw new Error("Wapis Wazan likho");
    if (returnDar <= 0) throw new Error("Wapis Dar likho");
    const rows = await db.select<TobaccoBill[]>("SELECT * FROM bills WHERE id=$1", [billId]);
    const b = rows[0];
    if (!b) throw new Error("Bill nahi mila");

    const returnAmount = Math.round(returnWazan * returnDar * 100) / 100;
    if (returnAmount > b.grand_total) throw new Error(`Wapsi Rs ${returnAmount.toLocaleString()} Grand Total Rs ${b.grand_total.toLocaleString()} se zyada hai`);
    if (returnAmount > b.baqi && b.payment_type !== "cash") throw new Error(`Wapsi Rs ${returnAmount.toLocaleString()} Baqi Rs ${b.baqi.toLocaleString()} se zyada hai — pehle Baqi check karo`);

    const newGrand = Math.max(0, b.grand_total - returnAmount);
    const newBaqi = Math.max(0, newGrand - b.cash);
    const newTotalRaqam = Math.max(0, b.total_raqam - returnAmount);

    await db.execute("UPDATE bills SET total_raqam=$1, grand_total=$2, baqi=$3 WHERE id=$4", [newTotalRaqam, newGrand, newBaqi, billId]);

    await db.execute(
      "INSERT INTO bill_items (bill_id, zameendar_name, bora, wazan, dar, raqam) VALUES ($1,$2,$3,$4,$5,$6)",
      [billId, "↩️ WAPSI", -(returnBora || 0), -returnWazan, returnDar, -returnAmount]
    );

    if (b.customer_id) {
      await db.execute(
        "INSERT INTO khata (customer_id, amount, note, type, reason, created_at) VALUES ($1,$2,$3,'paid','tobacco',$4)",
        [b.customer_id, returnAmount, note.trim() || `Wapsi - Bill #${b.bill_no} - ${returnBora || 0} Bora / ${returnWazan} KG wapis`, nowLocal()]
      );
      await db.execute("UPDATE customers SET total_udhar = MAX(0, total_udhar - $1) WHERE id=$2", [returnAmount, b.customer_id]);
    }
    return returnAmount;
  });
}

// ============ BACKUP / RESTORE ============
export interface BackupData {
  customers?: Array<Record<string, unknown>>;
  bills?: Array<Record<string, unknown>>;
  bill_items?: Array<Record<string, unknown>>;
  khata?: Array<Record<string, unknown>>;
}

export async function getBackupData(): Promise<BackupData> {
  const db = await getDb();
  const customers = await db.select("SELECT * FROM customers ORDER BY id ASC");
  const bills = await db.select("SELECT * FROM bills ORDER BY id ASC");
  const bill_items = await db.select("SELECT * FROM bill_items ORDER BY id ASC");
  const khata = await db.select("SELECT * FROM khata ORDER BY id ASC");
  return { customers, bills, bill_items, khata } as unknown as BackupData;
}

export async function checkpointDb(): Promise<void> {
  return withWrite(async () => {
    const db = await getDb();
    await db.execute("PRAGMA wal_checkpoint(TRUNCATE)");
  });
}

export async function restoreBackup(data: BackupData): Promise<{ bCount: number; kCount: number; skippedKhata: number }> {
  return withWrite(async () => {
    const db = await getDb();
    let bCount = 0;
    let kCount = 0;
    let skippedKhata = 0;
    if (Array.isArray(data.customers)) {
      for (const c of data.customers) {
        await db.execute("INSERT OR IGNORE INTO customers (id, name, phone, cnic, address, total_udhar) VALUES ($1,$2,$3,$4,$5,$6)",
          [Number(c.id), String(c.name ?? ""), String(c.phone ?? ""), String(c.cnic || ""), String(c.address || ""), Number(c.total_udhar ?? 0)]);
      }
    }
    if (Array.isArray(data.bills)) {
      for (const s of data.bills) {
        const exists = await db.select<{ id: number }[]>("SELECT id FROM bills WHERE id=$1 LIMIT 1", [Number(s.id)]);
        if (exists.length === 0) {
          await db.execute("INSERT INTO bills (id, bill_no, bill_to, customer_id, total_raqam, total_kharcha, grand_total, cash, baqi, payment_type, bardana, tulai, tractor, market_fee, mutafarriq, piyai, commission, sutli_rasi, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)",
            [Number(s.id), Number(s.bill_no ?? 0), String(s.bill_to || ""), s.customer_id == null ? null : Number(s.customer_id), Number(s.total_raqam ?? 0), Number(s.total_kharcha ?? 0), Number(s.grand_total ?? 0), Number(s.cash ?? 0), Number(s.baqi ?? 0), String(s.payment_type || "cash"), Number(s.bardana ?? 0), Number(s.tulai ?? 0), Number(s.tractor ?? 0), Number(s.market_fee ?? 0), Number(s.mutafarriq ?? 0), Number(s.piyai ?? 0), Number(s.commission ?? 0), Number(s.sutli_rasi ?? 0), String(s.created_at ?? "")]);
          bCount++;
        }
      }
    }
    if (Array.isArray(data.bill_items)) {
      for (const it of data.bill_items) {
        const exists = await db.select<{ bill_id: number }[]>("SELECT bill_id FROM bill_items WHERE bill_id=$1 AND zameendar_name=$2 LIMIT 1", [Number(it.bill_id), String(it.zameendar_name ?? "")]);
        if (exists.length === 0) {
          await db.execute("INSERT INTO bill_items (bill_id, zameendar_name, bora, wazan, dar, raqam) VALUES ($1,$2,$3,$4,$5,$6)",
            [Number(it.bill_id), String(it.zameendar_name ?? ""), Number(it.bora ?? 0), Number(it.wazan ?? 0), Number(it.dar ?? 0), Number(it.raqam ?? 0)]);
        }
      }
    }
    if (Array.isArray(data.khata)) {
      for (const k of data.khata) {
        if (k.id) {
          const byId = await db.select<{ id: number }[]>("SELECT id FROM khata WHERE id=$1 LIMIT 1", [Number(k.id)]);
          if (byId.length > 0) { skippedKhata++; continue; }
        }
        const dup = await db.select<{ id: number }[]>(
          "SELECT id FROM khata WHERE customer_id=$1 AND amount=$2 AND type=$3 AND COALESCE(note,'')=$4 AND COALESCE(created_at,'')=$5 LIMIT 1",
          [Number(k.customer_id), Number(k.amount ?? 0), String(k.type || "udhar"), String(k.note || ""), String(k.created_at || "")]
        );
        if (dup.length === 0) {
          await db.execute("INSERT INTO khata (id, customer_id, amount, note, type, reason, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)",
            [k.id == null ? null : Number(k.id), Number(k.customer_id), Number(k.amount ?? 0), String(k.note || ""), String(k.type || "udhar"), String(k.reason || "tobacco"), String(k.created_at || new Date().toISOString())]);
          kCount++;
        } else skippedKhata++;
      }
    }
    const allCustomers = await db.select<{ id: number }[]>("SELECT id FROM customers");
    for (const cust of allCustomers) {
      const sums = await db.select<{ udhar: number; paid: number }[]>(
        "SELECT COALESCE(SUM(CASE WHEN type='udhar' THEN amount ELSE 0 END),0) as udhar, COALESCE(SUM(CASE WHEN type='paid' THEN amount ELSE 0 END),0) as paid FROM khata WHERE customer_id=$1",
        [cust.id]
      );
      const correctUdhar = Math.max(0, (sums[0]?.udhar || 0) - (sums[0]?.paid || 0));
      await db.execute("UPDATE customers SET total_udhar=$1 WHERE id=$2", [correctUdhar, cust.id]);
    }
    return { bCount, kCount, skippedKhata };
  });
}