import { useEffect, useState } from "react";
import { SHOP, getBills, type TobaccoBill } from "../lib/db";

type Filter = 'ALL' | 'CASH' | 'UDHAR' | 'ADVANCE';

export default function BillHistoryModal({ onClose }: { onClose: () => void }) {
  const [filter, setFilter] = useState<Filter>('ALL');
  const [rows, setRows] = useState<TobaccoBill[]>([]);
  const [selected, setSelected] = useState<TobaccoBill | null>(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const bills = await getBills(100);
      setRows(bills);
    } finally {
      setLoading(false);
    }
  }
// eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, []);

  const filtered = rows.filter((b) => {
    if (filter === 'ALL') return true;
    if (filter === 'CASH') return b.payment_type === 'cash';
    if (filter === 'UDHAR') return b.payment_type === 'udhar';
    if (filter === 'ADVANCE') return b.payment_type === 'advance';
    return true;
  });

  const totalGrand = filtered.reduce((s, b) => s + (b.grand_total || 0), 0);
  const totalCash = filtered.reduce((s, b) => s + (b.cash || 0), 0);
  const totalBaqi = filtered.reduce((s, b) => s + (b.baqi || 0), 0);
  const totalBora = filtered.reduce((s, b) => s + (b.items || []).reduce((x, it) => x + (it.bora || 0), 0), 0);
  const totalWazan = filtered.reduce((s, b) => s + (b.items || []).reduce((x, it) => x + (it.wazan || 0), 0), 0);

  const btnStyle = (active: boolean): React.CSSProperties => ({
    padding: '6px 14px', borderRadius: 20, border: '1px solid #ddd',
    background: active ? '#111' : '#fff', color: active ? '#fff' : '#111',
    cursor: 'pointer', fontWeight: active ? 700 : 400,
  });

  // ✅ 80mm Print - Sirf selected bill
  function printBill(b: TobaccoBill) {
    const w = window.open('', '_blank', 'width=320,height=600');
    if (!w) return;
    const itemsHtml = (b.items || []).map((it, i) => `
      <div style="margin-bottom:6px">
        <div>${i + 1}. ${it.zameendar_name}</div>
        <div style="font-size:11px">${it.bora} Bora | ${it.wazan} KG | Rate ${Number(it.dar).toLocaleString()}</div>
        <div style="text-align:right">Amount: ${Number(it.raqam).toLocaleString()}</div>
      </div>
    `).join('');
    const exp = b.expenses;
    const expRows: [string, number][] = [
      ['Bardana', exp?.bardana || 0],
      ['Weighing (Tulai)', exp?.tulai || 0],
      ['Tractor', exp?.tractor || 0],
      ['Market Fee', exp?.market_fee || 0],
      ['Misc', exp?.mutafarriq || 0],
      ['Piyai', exp?.piyai || 0],
      ['Commission', exp?.commission || 0],
      ['Sutli Rasi', exp?.sutli_rasi || 0],
    ];
    const expHtml = expRows.filter(([, v]) => v > 0).map(([k, v]) => `<div style="display:flex;justify-content:space-between"><span>${k}</span><span>${Number(v).toLocaleString()}</span></div>`).join('');
    w.document.write(`
      <html><head><title>Bill #${b.bill_no}</title>
      <style>@media print { @page { size: 80mm auto; margin: 0; } body { width: 72mm; margin: 0 auto; font-family: Arial; font-size: 12px; } }</style>
      </head><body>
      <div style="text-align:center;font-weight:800">${SHOP.name}<br/><span style="font-weight:400;font-size:11px">${SHOP.address}<br/>${SHOP.owner}<br/>${SHOP.phone} | ${SHOP.phone2}</span></div>
      <hr/>
      <div style="display:flex;justify-content:space-between"><span>Bill No: ${b.bill_no}</span><span>${new Date(b.created_at).toLocaleDateString()}</span></div>
      <div>Bill To: ${b.bill_to}</div>
      <hr/>${itemsHtml}<hr/>
      <div style="display:flex;justify-content:space-between"><b>Total Amount</b><b>${Number(b.total_raqam).toLocaleString()}</b></div>
      ${expHtml}
      <div style="display:flex;justify-content:space-between"><span>Total Kharcha</span><span>${Number(b.total_kharcha).toLocaleString()}</span></div>
      <div style="display:flex;justify-content:space-between;font-size:15px"><b>Grand Total</b><b>${Number(b.grand_total).toLocaleString()}</b></div>
      <hr/>
      <div style="display:flex;justify-content:space-between"><span>Cash / Advance</span><span>${Number(b.cash).toLocaleString()}</span></div>
      <div style="display:flex;justify-content:space-between"><b>Baqi Udhar</b><b>${Number(b.baqi).toLocaleString()}</b></div>
      <hr/>
      <div style="display:flex;justify-content:space-between;font-size:11px"><span>Sign Vyapari</span><span>Sign Commission Agent</span></div>
      <div style="text-align:center;font-size:11px;margin-top:8px">Note: Bhool Chook Leni Deni Hogi</div>
      <script>window.onload=()=>{window.print();}</script>
      </body></html>
    `);
    w.document.close();
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={onClose}>
      <div style={{ background: '#fff', width: 'min(760px, 95vw)', maxHeight: '85vh', borderRadius: 12, overflow: 'hidden', display: 'flex', flexDirection: 'column' }} onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div style={{ padding: '16px 20px', borderBottom: '1px solid #eee', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h3 style={{ margin: 0 }}>Bill History — Full History</h3>
            <small style={{ color: '#666' }}>Kab bill bana, kis ka bana, kitna Baqi hai</small>
          </div>
          <button onClick={onClose} style={{ fontSize: 20, border: 'none', background: 'none', cursor: 'pointer' }}>✕</button>
        </div>

        {/* Summary - Product wale TOTAL IN / OUT ki jagah */}
        <div style={{ display: 'flex', gap: 12, padding: '14px 20px', background: '#f8f8f8', flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 120, background: '#e8f5e9', padding: 12, borderRadius: 8, textAlign: 'center' }}>
            <div style={{ fontSize: 12, color: '#2e7d32' }}>💰 GRAND TOTAL</div>
            <div style={{ fontSize: 20, fontWeight: 800 }}>{totalGrand.toLocaleString()}</div>
          </div>
          <div style={{ flex: 1, minWidth: 120, background: '#e3f2fd', padding: 12, borderRadius: 8, textAlign: 'center' }}>
            <div style={{ fontSize: 12, color: '#1565c0' }}>✅ CASH / ADVANCE</div>
            <div style={{ fontSize: 20, fontWeight: 800 }}>{totalCash.toLocaleString()}</div>
          </div>
          <div style={{ flex: 1, minWidth: 120, background: '#ffebee', padding: 12, borderRadius: 8, textAlign: 'center' }}>
            <div style={{ fontSize: 12, color: '#c62828' }}>📒 BAQI UDHAR</div>
            <div style={{ fontSize: 20, fontWeight: 800 }}>{totalBaqi.toLocaleString()}</div>
          </div>
          <div style={{ flex: 1, minWidth: 120, background: '#fff3e0', padding: 12, borderRadius: 8, textAlign: 'center' }}>
            <div style={{ fontSize: 12, color: '#e65100' }}>⚖️ BORA / WAZAN</div>
            <div style={{ fontSize: 20, fontWeight: 800 }}>{totalBora} / {totalWazan} KG</div>
          </div>
        </div>

        {/* Filter */}
        <div style={{ display: 'flex', gap: 8, padding: '12px 20px' }}>
          <button style={btnStyle(filter === 'ALL')} onClick={() => setFilter('ALL')}>Sab</button>
          <button style={btnStyle(filter === 'CASH')} onClick={() => setFilter('CASH')}>💵 Cash</button>
          <button style={btnStyle(filter === 'UDHAR')} onClick={() => setFilter('UDHAR')}>📒 Udhar</button>
          <button style={btnStyle(filter === 'ADVANCE')} onClick={() => setFilter('ADVANCE')}>💰 Advance</button>
        </div>

        {/* Table */}
        <div style={{ overflowY: 'auto', padding: '0 20px 20px' }}>
          {loading ? <p>Loading...</p> : filtered.length === 0 ? <p style={{ textAlign: 'center', color: '#888', padding: 30 }}>Koi Bill nahi hai</p> : (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ background: '#f5f5f5' }}>
                  <th style={{ textAlign: 'left', padding: 8 }}>Bill No / Date</th>
                  <th style={{ textAlign: 'left', padding: 8 }}>Bill To</th>
                  <th style={{ padding: 8 }}>Bora / Wazan</th>
                  <th style={{ textAlign: 'right', padding: 8 }}>Grand Total</th>
                  <th style={{ textAlign: 'right', padding: 8 }}>Baqi</th>
                  <th style={{ padding: 8 }}></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((b) => (
                  <tr key={b.id} style={{ borderBottom: '1px solid #eee', cursor: 'pointer', background: selected?.id === b.id ? '#fffde7' : '#fff' }} onClick={() => setSelected(selected?.id === b.id ? null : b)}>
                    <td style={{ padding: 8 }}>#{b.bill_no}<br /><small style={{ color: '#888' }}>{new Date(b.created_at).toLocaleDateString()}</small></td>
                    <td style={{ padding: 8 }}>{b.bill_to}<br /><small style={{ color: '#888' }}>{b.payment_type} • {(b.items || []).length} lines</small></td>
                    <td style={{ padding: 8, textAlign: 'center' }}>{(b.items || []).reduce((s, it) => s + (it.bora || 0), 0)} / {(b.items || []).reduce((s, it) => s + (it.wazan || 0), 0)} KG</td>
                    <td style={{ padding: 8, textAlign: 'right', fontWeight: 700 }}>{Number(b.grand_total).toLocaleString()}</td>
                    <td style={{ padding: 8, textAlign: 'right', color: (b.baqi || 0) > 0 ? 'red' : 'green', fontWeight: 700 }}>{Number(b.baqi || 0).toLocaleString()}</td>
                    <td style={{ padding: 8, textAlign: 'center' }}><button onClick={(e) => { e.stopPropagation(); printBill(b); }} style={{ padding: '4px 10px', borderRadius: 6, border: '1px solid #ddd', background: '#111', color: '#fff', cursor: 'pointer' }}>🖨️ Print</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {/* Selected Bill Detail - click pe khulta hai */}
          {selected && (
            <div style={{ marginTop: 16, border: '1px solid #eee', borderRadius: 8, padding: 12, background: '#fafafa' }}>
              <b>Bill #{selected.bill_no} — {selected.bill_to}</b>
              {(selected.items || []).map((it, i) => (
                <div key={it.id || i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '4px 0', borderBottom: '1px dashed #eee' }}>
                  <span>{i + 1}. {it.zameendar_name} — {it.bora} Bora | {it.wazan} KG | Rate {Number(it.dar).toLocaleString()}</span>
                  <b>{Number(it.raqam).toLocaleString()}</b>
                </div>
              ))}
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}><span>Total Raqam</span><span>{Number(selected.total_raqam).toLocaleString()}</span></div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Total Kharcha</span><span>{Number(selected.total_kharcha).toLocaleString()}</span></div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Cash / Advance</span><span>{Number(selected.cash).toLocaleString()}</span></div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800 }}><span>Grand Total</span><span>{Number(selected.grand_total).toLocaleString()}</span></div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}