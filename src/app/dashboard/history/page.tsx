"use client";
import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { SHOP, getBills, deleteBill, addBillReturn, type TobaccoBill } from "@/lib/db";

type Period = "today" | "weekly" | "monthly" | "all";
type TypeFilter = "all" | "cash" | "udhar" | "advance";

// ✅ Cash Udhar / Khata wale page jaisa — bina xlsx ke
function excelDate(d?: string) { return (d || "").slice(0, 10); }
function cleanReason(s: string) { return (s || "").replace(/[^\x00-\x7F]/g, "").replace(/\s+/g, " ").trim(); }

async function downloadExcel(filename: string, rows: Record<string, string | number>[]) {
  if (rows.length === 0) return alert("Export ke liye koi data nahi hai");
  const headers = Object.keys(rows[0]);
  const widths: Record<string, number> = {
    "Bill #": 90, "Date": 115, "Bill To": 200, "Type": 110,
    "Zameendar": 220, "Bora": 80, "Wazan": 90, "Rate": 110, "Raqam": 120,
    "Total Raqam": 130, "Kharcha": 120, "Grand Total": 130, "Cash": 120, "Baqi": 120,
  };
  const esc = (v: string | number) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const cols = headers.map((h) => `<col width="${widths[h] || 120}">`).join("");
  const head = headers.map((h) => `<th style="background:#0f172a;color:#fff;font-weight:bold;padding:6px;border:1px solid #999;text-align:left;">${esc(h)}</th>`).join("");
  const body = rows.map((r) => `<tr>${headers.map((h) => {
    const isText = h === "Bill #" || h === "Date";
    return `<td style="padding:6px;border:1px solid #ccc;${isText ? "mso-number-format:\\@;" : ""}">${esc(r[h])}</td>`;
  }).join("")}</tr>`).join("");
  const html = `<html><head><meta charset="utf-8"></head><body><table><colgroup>${cols}</colgroup><tr>${head}</tr>${body}</table></body></html>`;
  try {
    const path = await invoke<string>("export_csv", { filename: `${filename}-${new Date().toISOString().slice(0, 10)}.xls`, content: html });
    alert(`✅ Excel save ho gayi:\n${path}\nAb kholo — sab columns poore dikhenge`);
  } catch (e) {
    if (String(e) === "Cancelled") return;
    alert("Fail: " + String(e));
  }
}

export default function History() {
  const [bills, setBills] = useState<TobaccoBill[]>([]);
  const [totalBaqaya, setTotalBaqaya] = useState(0);
  const [period, setPeriod] = useState<Period>("weekly");
  const [filter, setFilter] = useState<TypeFilter>("all");
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<number | null>(null);
  const [printing, setPrinting] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<TobaccoBill | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [returnBill, setReturnBill] = useState<TobaccoBill | null>(null);
  const [retBora, setRetBora] = useState("");
  const [retWazan, setRetWazan] = useState("");
  const [retDar, setRetDar] = useState("");
  const [returning, setReturning] = useState(false);
  const [exporting, setExporting] = useState(false);

  async function load() {
    const rows = await getBills(500);
    setBills(rows);
    setTotalBaqaya(rows.reduce((s, b) => s + (b.baqi || 0), 0));
  }
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, []);

  async function doDelete(b: TobaccoBill) {
    if (deleting) return;
    setDeleting(true);
    try {
      await deleteBill(b.id);
      alert(`✅ Bill #${b.bill_no} delete ho gaya — Khata bhi wapis ho gaya`);
      setPendingDelete(null);
      void load();
    } catch (e) { alert("Fail: " + String(e)); }
    finally { setDeleting(false); }
  }

  async function doReturn() {
    if (!returnBill || returning) return;
    const wazan = Number(retWazan || 0);
    const dar = Number(retDar || 0);
    const bora = Number(retBora || 0);
    if (!(wazan > 0)) return alert("Wapis Wazan likho");
    if (!(dar > 0)) return alert("Wapis Dar likho");
    const amt = Math.round(wazan * dar * 100) / 100;
    if (!confirm(`Wapsi confirm?\nBill #${returnBill.bill_no}\n${bora} Bora / ${wazan} KG wapis\nWapsi Raqam: Rs ${amt.toLocaleString()}\nNaya Baqi: Rs ${Math.max(0, returnBill.baqi - amt).toLocaleString()}`)) return;
    setReturning(true);
    try {
      const done = await addBillReturn(returnBill.id, bora, wazan, dar);
      alert(`✅ Wapsi ho gayi — Rs ${done.toLocaleString()} Baqi se kam ho gaya`);
      setReturnBill(null); setRetBora(""); setRetWazan(""); setRetDar("");
      void load();
    } catch (e) { alert("Fail: " + String(e)); }
    finally { setReturning(false); }
  }

  function openReturn(b: TobaccoBill) {
    setReturnBill(b);
    setRetBora("");
    setRetWazan("");
    const first = (b.items || []).find((it) => it.zameendar_name !== "↩️ WAPSI");
    setRetDar(first ? String(first.dar || "") : "");
  }

  // ✅ 80mm Print - TABLE BOLD + STRONG — Sales jaisa
async function printBill(b: TobaccoBill) {
  if (printing) return;
  setPrinting(true);
  const itemsHtml = `
<table style="width:100%;border-collapse:collapse;border:2.5px solid #000;margin:6px 0;">
  <tr>
    <th style="border:2.5px solid #000;padding:5px 3px;text-align:left;font-size:12px;font-weight:900;color:#000;background:#fff;">Zameendar</th>
    <th style="border:2.5px solid #000;padding:5px 3px;font-size:12px;font-weight:900;color:#000;">Bora</th>
    <th style="border:2.5px solid #000;padding:5px 3px;font-size:12px;font-weight:900;color:#000;">KG</th>
    <th style="border:2.5px solid #000;padding:5px 3px;font-size:12px;font-weight:900;color:#000;">Rate</th>
    <th style="border:2.5px solid #000;padding:5px 3px;text-align:right;font-size:12px;font-weight:900;color:#000;">Amount</th>
  </tr>
  ${(b.items || []).map((it) => `
  <tr>
    <td style="border:2.5px solid #000;padding:5px 3px;font-size:12px;font-weight:900;color:#000;">${it.zameendar_name}</td>
    <td style="border:2.5px solid #000;padding:5px 3px;text-align:center;font-size:12px;font-weight:900;color:#000;">${it.bora}</td>
    <td style="border:2.5px solid #000;padding:5px 3px;text-align:center;font-size:12px;font-weight:900;color:#000;">${it.wazan}</td>
    <td style="border:2.5px solid #000;padding:5px 3px;text-align:right;font-size:12px;font-weight:900;color:#000;">${Number(it.dar).toLocaleString()}</td>
    <td style="border:2.5px solid #000;padding:5px 3px;text-align:right;font-size:12px;font-weight:900;color:#000;">${Number(it.raqam).toLocaleString()}</td>
  </tr>`).join("")}
</table>`;
  const exp = b.expenses;
  const expRows: [string, number][] = [
    ["Bardana", exp?.bardana || 0], ["Weighing (Tulai)", exp?.tulai || 0],
    ["Tractor", exp?.tractor || 0], ["Market Fee", exp?.market_fee || 0],
    ["Misc", exp?.mutafarriq || 0], ["Piyai", exp?.piyai || 0],
    ["Commission", exp?.commission || 0], ["Sutli Rasi", exp?.sutli_rasi || 0],
  ];
  const expHtml = expRows.filter(([, v]) => v > 0).map(([k, v]) => `<div style="display:flex;justify-content:space-between;font-weight:900;color:#000;"><span>${k}</span><span>${Number(v).toLocaleString()}</span></div>`).join("");
  const html = `<html><head><meta charset="utf-8"><title>Bill #${b.bill_no}</title><style>@page{size:80mm auto;margin:0}*{margin:0;padding:0;box-sizing:border-box}body{font-family:Arial;width:72mm;margin:0 auto;font-size:12px;font-weight:900;color:#000}b{font-weight:900}</style></head><body>
    <div style="text-align:center;font-weight:900;font-size:16px;color:#000;">${SHOP.name}<br/><span style="font-weight:700;font-size:11px">${SHOP.address}<br/>${SHOP.owner}<br/>${SHOP.phone} | ${SHOP.phone2}</span></div><hr style="border:2px solid #000;"/>
    <div style="display:flex;justify-content:space-between;font-weight:900;"><span>Bill No: ${b.bill_no}</span><span>${new Date(b.created_at).toLocaleDateString("en-GB")}</span></div>
    <div style="font-weight:900;">Bill To: ${b.bill_to}</div>${itemsHtml}
    <div style="display:flex;justify-content:space-between;font-weight:900;"><b>Total Amount</b><b>${Number(b.total_raqam).toLocaleString()}</b></div>${expHtml}
    <div style="display:flex;justify-content:space-between;font-weight:900;"><span>Total Kharcha</span><span>${Number(b.total_kharcha).toLocaleString()}</span></div>
    <div style="display:flex;justify-content:space-between;font-size:15px;font-weight:900;"><b>Grand Total</b><b>${Number(b.grand_total).toLocaleString()}</b></div><hr style="border:2px solid #000;"/>
    <div style="display:flex;justify-content:space-between;font-weight:900;"><span>Cash / Advance</span><span>${Number(b.cash).toLocaleString()}</span></div>
    <div style="display:flex;justify-content:space-between;font-weight:900;"><b>Baqi Udhar</b><b>${Number(b.baqi).toLocaleString()}</b></div><hr style="border:2px solid #000;"/>
    <div style="display:flex;justify-content:space-between;font-size:11px;font-weight:900;"><span>Sign Vyapari</span><span>Sign Commission Agent</span></div>
     </body></html>`;
  const old = document.getElementById("print-frame"); if (old) old.remove();
  const iframe = document.createElement("iframe"); iframe.id = "print-frame"; iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;"; iframe.srcdoc = html; document.body.appendChild(iframe);
  iframe.onload = () => { setTimeout(() => { try { iframe.contentWindow?.focus(); iframe.contentWindow?.print(); } catch {} setTimeout(() => { iframe.remove(); setPrinting(false); }, 1200); }, 400); };
  setTimeout(() => { if (document.getElementById("print-frame")) { iframe.remove(); setPrinting(false); } }, 5000);
}

  // ✅ EXCEL — Cash Udhar / Khata wale pattern pe — export_csv + Save Dialog
  async function exportHistory() {
    if (exporting) return;
    setExporting(true);
    try {
      const rows: Record<string, string | number>[] = [];
      for (const b of filtered) {
        if (!b.items || b.items.length === 0) {
          rows.push({ "Bill #": String(b.bill_no), "Date": excelDate(b.created_at), "Bill To": cleanReason(b.bill_to), "Type": b.payment_type, "Zameendar": "", "Bora": 0, "Wazan": 0, "Rate": 0, "Raqam": 0, "Total Raqam": Number(b.total_raqam || 0), "Kharcha": Number(b.total_kharcha || 0), "Grand Total": Number(b.grand_total || 0), "Cash": Number(b.cash || 0), "Baqi": Number(b.baqi || 0) });
          continue;
        }
        for (const it of b.items || []) {
          rows.push({ "Bill #": String(b.bill_no), "Date": excelDate(b.created_at), "Bill To": cleanReason(b.bill_to), "Type": b.payment_type, "Zameendar": cleanReason(it.zameendar_name), "Bora": Number(it.bora || 0), "Wazan": Number(it.wazan || 0), "Rate": Number(it.dar || 0), "Raqam": Number(it.raqam || 0), "Total Raqam": Number(b.total_raqam || 0), "Kharcha": Number(b.total_kharcha || 0), "Grand Total": Number(b.grand_total || 0), "Cash": Number(b.cash || 0), "Baqi": Number(b.baqi || 0) });
        }
      }
      rows.push({ "Bill #": "TOTAL", "Date": "", "Bill To": `${filtered.length} bills`, "Type": "", "Zameendar": "", "Bora": "", "Wazan": "", "Rate": "", "Raqam": "", "Total Raqam": Number(filtered.reduce((s, b) => s + (b.total_raqam || 0), 0)), "Kharcha": Number(filtered.reduce((s, b) => s + (b.total_kharcha || 0), 0)), "Grand Total": Number(filtered.reduce((s, b) => s + (b.grand_total || 0), 0)), "Cash": Number(filtered.reduce((s, b) => s + (b.cash || 0), 0)), "Baqi": Number(filtered.reduce((s, b) => s + (b.baqi || 0), 0)) });
      await downloadExcel("Bill-History", rows);
    } finally { setExporting(false); }
  }

  const now = new Date();
  const start = new Date(now);
  if (period === "today") start.setHours(0, 0, 0, 0);
  if (period === "weekly") start.setDate(now.getDate() - 7);
  if (period === "monthly") start.setMonth(now.getMonth() - 1);

  const filtered = bills.filter((b) => {
    if (period !== "all") {
      const d = new Date(b.created_at);
      if (!Number.isNaN(d.getTime()) && d < start) return false;
    }
    if (filter !== "all" && b.payment_type !== filter) return false;
    if (search.trim()) {
      const qq = search.toLowerCase();
      const inItems = (b.items || []).some((i) => i.zameendar_name.toLowerCase().includes(qq));
      if (!inItems && !b.bill_to.toLowerCase().includes(qq) && !String(b.bill_no).includes(qq)) return false;
    }
    return true;
  });

  const groupsMap = new Map<string, { label: string; bills: TobaccoBill[] }>();
  for (const b of filtered) {
    const d = new Date(b.created_at);
    const key = Number.isNaN(d.getTime()) ? "Unknown" : d.toLocaleDateString("en-CA");
    const label = Number.isNaN(d.getTime()) ? b.created_at : d.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" });
    if (!groupsMap.has(key)) groupsMap.set(key, { label, bills: [] });
    groupsMap.get(key)!.bills.push(b);
  }
  const groups = [...groupsMap.values()];

  const totalGrand = filtered.reduce((a, b) => a + (b.grand_total || 0), 0);
  const totalCash = filtered.reduce((a, b) => a + (b.cash || 0), 0);
  const totalBaqiFiltered = filtered.reduce((a, b) => a + (b.baqi || 0), 0);
  const periodLabel = period === "today" ? "TODAY" : period === "weekly" ? "WEEKLY" : period === "monthly" ? "MONTHLY" : "ALL TIME";
  const pill = (active: boolean) => `px-4 py-1.5 rounded-full text-sm font-bold ${active ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600"}`;
  const retAmt = (Number(retWazan || 0) || 0) * (Number(retDar || 0) || 0);

  return (
    <div className="p-6 max-w-5xl mx-auto w-full">
      <div className="bg-blue-50 border border-blue-100 rounded-xl px-4 py-3 flex items-center gap-2 text-sm font-bold text-blue-800 mb-4">
        <span>📒</span> Total Baqi Udhar (Sab): Rs {totalBaqaya.toLocaleString()}
      </div>

      <div className="flex justify-between items-start">
        <div>
          <h1 className="text-2xl font-black">🧾 {SHOP.name} - Bill History</h1>
          <p className="text-slate-500 text-xs font-bold mt-1">{periodLabel} • {filtered.length} bills • Grand Total Rs {totalGrand.toLocaleString()} • Cash Rs {totalCash.toLocaleString()} • Baqi Rs {totalBaqiFiltered.toLocaleString()}</p>
        </div>
        <div className="flex gap-2 items-center">
          <span className="bg-white border px-3 py-2 rounded-full text-xs font-bold">🖨️ Printer: 80mm</span>
          <button onClick={() => void exportHistory()} disabled={exporting} className="bg-emerald-600 text-white px-4 py-2 rounded-full text-sm font-bold disabled:opacity-50">{exporting ? "⏳ Saving..." : "📥 Excel"}</button>
          <a href="/dashboard/sales" className="bg-blue-600 text-white px-4 py-2 rounded-full text-sm font-bold">+ New Bill</a>
        </div>
      </div>

      <div className="bg-white rounded-2xl border p-4 mt-4">
        <div className="flex gap-2 flex-wrap">
          <button onClick={() => setPeriod("today")} className={pill(period === "today")}>Today</button>
          <button onClick={() => setPeriod("weekly")} className={pill(period === "weekly")}>Weekly</button>
          <button onClick={() => setPeriod("monthly")} className={pill(period === "monthly")}>Monthly</button>
          <button onClick={() => setPeriod("all")} className={pill(period === "all")}>All</button>
        </div>
        <div className="flex gap-2 mt-3 flex-wrap">
          <button onClick={() => setFilter("all")} className={pill(filter === "all")}>All</button>
          <button onClick={() => setFilter("cash")} className={pill(filter === "cash")}>Cash</button>
          <button onClick={() => setFilter("udhar")} className={pill(filter === "udhar")}>Udhar</button>
          <button onClick={() => setFilter("advance")} className={pill(filter === "advance")}>Advance</button>
        </div>
        <input className="w-full bg-slate-50 border px-4 py-3 rounded-xl mt-3 outline-none text-sm" placeholder="🔍 Search Bill To / Zameendar / Bill #..." value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      <div className="mt-4 space-y-4">
        {groups.map((g) => {
          const dayTotal = g.bills.reduce((a, b) => a + (b.grand_total || 0), 0);
          const dayCash = g.bills.reduce((a, b) => a + (b.cash || 0), 0);
          return (
            <div key={g.label} className="bg-white rounded-2xl border overflow-hidden">
              <div className="flex justify-between items-center px-5 py-3 border-b bg-slate-50/60">
                <span className="font-black text-sm">{g.label} • {g.bills.length} bills</span>
                <span className="text-xs font-bold text-slate-500">Grand Rs {dayTotal.toLocaleString()} • Cash Rs {dayCash.toLocaleString()}</span>
              </div>
              <div className="divide-y">
                {g.bills.map((b) => (
                  <div key={b.id} className="px-5 py-3">
                    <button onClick={() => setExpanded(expanded === b.id ? null : b.id)} className="w-full flex justify-between items-start text-left">
                      <div className="flex-1 min-w-0">
                        {(b.items || []).map((it, idx) => (
                          <p key={idx} className={`font-bold text-sm truncate ${it.zameendar_name === "↩️ WAPSI" ? "text-amber-600" : ""}`}>• {it.zameendar_name} — {it.bora} Bora | {it.wazan} KG | Rate {Number(it.dar).toLocaleString()} — Rs {Number(it.raqam).toLocaleString()}</p>
                        ))}
                        <p className="text-xs text-slate-500 mt-1">Bill To: {b.bill_to} • {new Date(b.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} • {b.payment_type} • Kharcha Rs {Number(b.total_kharcha).toLocaleString()} • Cash Rs {Number(b.cash).toLocaleString()} • Baqi Rs {Number(b.baqi).toLocaleString()}</p>
                      </div>
                      <div className="text-right shrink-0 ml-4"><p className="font-black text-sm">Rs {Number(b.grand_total).toLocaleString()}</p><p className="text-[11px] text-slate-400">Bill #{b.bill_no}</p></div>
                    </button>
                    <div className="flex gap-2 mt-2">
                      <button onClick={() => void printBill(b)} disabled={printing} className="flex-1 bg-slate-900 text-white py-2 rounded-xl text-xs font-bold disabled:opacity-50">🖨️ Print Bill #{b.bill_no}</button>
                      <button onClick={() => setExpanded(expanded === b.id ? null : b.id)} className="flex-1 bg-slate-100 py-2 rounded-xl text-xs font-bold">{expanded === b.id ? "▲ Hide" : "▼ Details"}</button>
                      <button onClick={() => openReturn(b)} className="bg-amber-100 text-amber-700 px-4 py-2 rounded-xl text-xs font-bold">↩️ Wapsi</button>
                      <button onClick={() => setPendingDelete(b)} className="bg-red-50 text-red-600 px-4 py-2 rounded-xl text-xs font-bold">🗑️ Delete</button>
                    </div>
                    {expanded === b.id && (
                      <div className="mt-2 bg-slate-50 rounded-xl p-3 text-xs space-y-2">
                        <p className="font-black">Kharcha Detail:</p>
                        {b.expenses && Object.entries({
                          Bardana: b.expenses.bardana, "Weighing (Tulai)": b.expenses.tulai, Tractor: b.expenses.tractor,
                          "Market Fee": b.expenses.market_fee, Misc: b.expenses.mutafarriq, Piyai: b.expenses.piyai,
                          Commission: b.expenses.commission, "Sutli Rasi": b.expenses.sutli_rasi,
                        }).filter(([, v]) => (v || 0) > 0).map(([k, v]) => (<div key={k} className="flex justify-between bg-white rounded px-2 py-1"><span>{k}</span><b>Rs {Number(v).toLocaleString()}</b></div>))}
                        {(!b.expenses || Object.values(b.expenses).every((v) => !v)) && <p className="text-slate-400">Koi Kharcha nahi</p>}
                        <div className="flex justify-between pt-1 border-t font-bold"><span>Total Raqam: Rs {Number(b.total_raqam).toLocaleString()} | Kharcha: Rs {Number(b.total_kharcha).toLocaleString()}</span><span>Grand: Rs {Number(b.grand_total).toLocaleString()}</span></div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {groups.length === 0 && (<div className="bg-white rounded-2xl border p-10 text-center mt-4"><p className="text-4xl">🧾</p><p className="font-bold mt-2">No bills found</p><p className="text-slate-500 text-sm">Is period me koi bill nahi, ya search match nahi hua.</p></div>)}

      {pendingDelete && (<div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50"><div className="bg-white rounded-2xl p-6 max-w-sm w-full mx-4"><p className="text-4xl text-center">🗑️</p><p className="font-black text-center mt-2 text-lg">Bill #{pendingDelete.bill_no} delete karna hai?</p><p className="text-slate-500 text-sm text-center mt-1">Bill + Khata entry bhi wapis hogi. Grand Total Rs {Number(pendingDelete.grand_total).toLocaleString()}</p><div className="flex gap-2 mt-4"><button onClick={() => setPendingDelete(null)} disabled={deleting} className="flex-1 bg-slate-100 py-3 rounded-xl font-bold">Cancel</button><button onClick={() => void doDelete(pendingDelete)} disabled={deleting} className="flex-1 bg-red-600 text-white py-3 rounded-xl font-bold">{deleting ? "Deleting..." : "🗑️ Delete"}</button></div></div></div>)}

      {returnBill && (<div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50"><div className="bg-white rounded-2xl p-6 max-w-sm w-full mx-4"><p className="text-4xl text-center">↩️</p><p className="font-black text-center mt-2 text-lg">Wapsi — Bill #{returnBill.bill_no}</p><p className="text-slate-500 text-sm text-center mt-1">{returnBill.bill_to} • Baqi Rs {Number(returnBill.baqi).toLocaleString()} • Grand Rs {Number(returnBill.grand_total).toLocaleString()}</p><input className="w-full bg-slate-50 border px-3 py-2.5 rounded-xl mt-3 text-sm" placeholder="Wapis Bora — e.g. 10" type="number" value={retBora} onChange={(e) => setRetBora(e.target.value)} /><input className="w-full bg-slate-50 border px-3 py-2.5 rounded-xl mt-2 text-sm" placeholder="Wapis Wazan KG — e.g. 40" type="number" value={retWazan} onChange={(e) => setRetWazan(e.target.value)} /><input className="w-full bg-slate-50 border px-3 py-2.5 rounded-xl mt-2 text-sm" placeholder="Dar — usi bill wala Rate" type="number" value={retDar} onChange={(e) => setRetDar(e.target.value)} /><p className="text-sm font-bold mt-3 text-center">Wapsi Raqam: Rs {retAmt.toLocaleString()} • Naya Baqi: Rs {Math.max(0, returnBill.baqi - retAmt).toLocaleString()}</p><div className="flex gap-2 mt-4"><button onClick={() => setReturnBill(null)} disabled={returning} className="flex-1 bg-slate-100 py-3 rounded-xl font-bold">Cancel</button><button onClick={() => void doReturn()} disabled={returning} className="flex-1 bg-amber-500 text-white py-3 rounded-xl font-bold">{returning ? "Ho raha..." : "↩️ Wapsi Confirm"}</button></div></div></div>)}
    </div>
  );
}