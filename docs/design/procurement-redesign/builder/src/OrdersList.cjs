module.exports = (p) => ({
  title: "Purchase orders list",
  h: 1060,
  nav: "Purchases",
  badge: 7,
  crumb: 'Purchases › Orders',
  initials: "RP",
  user: "R. Pillai",
  role: "Procurement Manager",
  body: `    <div style="padding: 24px 28px 48px; display: flex; flex-direction: column; gap: 16px; max-width: 1320px; box-sizing: border-box; width: 100%">
      <div style="display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px">
        <div style="flex: 1 1 400px"><h1 style="margin: 0; font-size: 24px; line-height: 32px; font-weight: 600">Purchase orders</h1><div style="color: #475569; font-size: 13.5px">12 going ahead · 38 in all. Each row opens the purchase file at its order.</div></div>
        <a class="btn" href="#" style="text-decoration: none">Export</a>
      </div>
      <nav aria-label="Views" style="display: flex; flex-wrap: wrap; gap: 4px; border-bottom: 1px solid #DCE1E8">
        <sc-for list="{{ views }}" as="v" hint-placeholder-count="6">
          <a href="#" style="padding: 8px 12px; font-size: 13.5px; text-decoration: none; color: {{ v.ink }}; font-weight: {{ v.w }}; border-bottom: 2px solid {{ v.line }}; margin-bottom: -1px">{{ v.label }} <span style="color: #5F6B7E; font-weight: 400">{{ v.n }}</span></a>
        </sc-for>
      </nav>
      <div style="display: flex; flex-wrap: wrap; gap: 8px; align-items: center">
        <input class="fld" aria-label="Search orders" placeholder="Search by PO, vendor, item or request" style="width: 320px">
        <select class="fld" aria-label="Vendor" style="width: 200px"><option>All vendors</option></select>
        <select class="fld" aria-label="Type" style="width: 150px"><option>Goods and services</option></select>
        <select class="fld" aria-label="Status" style="width: 190px"><option>Any status</option><option>Draft</option><option>With Accounts</option><option>Approved by Accounts</option><option>Sent to the vendor</option><option>Acknowledged</option><option>Part received</option><option>Received</option><option>Closed</option><option>Cancelled</option></select>
      </div>
      <section class="card" style="overflow: hidden">
        <div style="overflow-x: auto">
          <table style="width: 100%; border-collapse: collapse; font-size: 13.5px; min-width: 1040px">
            <thead><tr style="text-align: left; color: #5F6B7E; font-size: 12px; background: #F6F7F9"><th style="padding: 9px 16px">Number</th><th style="padding: 9px 8px">Vendor</th><th style="padding: 9px 8px">For</th><th style="padding: 9px 8px">Type</th><th style="padding: 9px 8px">Status</th><th style="padding: 9px 8px">Deliver by</th><th style="padding: 9px 8px; text-align: right">Total</th><th style="padding: 9px 16px; width: 120px">Paid</th></tr></thead>
            <tbody>
              <sc-for list="{{ rows }}" as="r" hint-placeholder-count="9">
                <tr style="border-top: 1px solid #E6EAF0">
                  <td class="mono" style="padding: 10px 16px; font-size: 12.5px"><a href="Delivery.dc.html">{{ r.code }}</a></td>
                  <td style="padding: 10px 8px; font-weight: 500">{{ r.vendor }}</td>
                  <td style="padding: 10px 8px"><div>{{ r.what }}</div><div style="font-size: 12px; color: #5F6B7E"><span class="mono">{{ r.req }}</span> · {{ r.dept }}</div></td>
                  <td style="padding: 10px 8px; color: #475569">{{ r.type }}</td>
                  <td style="padding: 10px 8px"><span style="font-size: 12.5px; font-weight: 500; color: {{ r.ink }}; background: {{ r.bg }}; border-radius: 4px; padding: 1px 6px; white-space: nowrap">{{ r.status }}</span></td>
                  <td style="padding: 10px 8px; color: {{ r.dueInk }}">{{ r.due }}</td>
                  <td class="mono" style="padding: 10px 8px; text-align: right">{{ r.total }}</td>
                  <td style="padding: 10px 16px"><div style="height: 6px; border-radius: 3px; background: #EEF1F5; overflow: hidden"><div style="height: 6px; width: {{ r.paidW }}; background: #15803D"></div></div><div style="font-size: 12px; color: #5F6B7E; margin-top: 3px">{{ r.paid }}</div></td>
                </tr>
              </sc-for>
            </tbody>
          </table>
        </div>
        <div style="padding: 10px 16px; border-top: 1px solid #DCE1E8; font-size: 13px; color: #5F6B7E">Showing 9 of 12 going ahead</div>
      </section>
    </div>`,
  vals: `    const tab = (label, n, on) => ({ label, n, ink: on ? '#1D4ED8' : '#334155', w: on ? '600' : '400', line: on ? '#1D4ED8' : 'transparent' });
    const S = { draft: ['Draft', '#334155', '#EEF1F5'], acc: ['With Accounts', '#7C2D12', '#FCF1E3'], ok: ['Approved by Accounts', '#1E3A8A', '#EAF0FE'], sent: ['Sent to the vendor', '#1E3A8A', '#EAF0FE'], ack: ['Acknowledged', '#1E3A8A', '#EAF0FE'], part: ['Part received', '#7C2D12', '#FCF1E3'], recv: ['Received', '#14532D', '#E7F4EB'], closed: ['Closed', '#334155', '#EEF1F5'] };
    const r = (code, vendor, what, req, dept, type, s, due, total, paidPct, late) => ({ code, vendor, what, req, dept, type, status: S[s][0], ink: S[s][1], bg: S[s][2], due, dueInk: late ? '#B45309' : '#475569', total, paidW: paidPct + '%', paid: paidPct + '% paid' });
    return {
      views: [tab('Going ahead', '12', true), tab('To send to the vendor', '1', false), tab('Deliveries due', '4', false), tab('To pay', '3', false), tab('Closed', '21', false), tab('All', '38', false)],
      rows: [
        r('PO-2026-0012', 'Office Mart, Kochi', 'Toner cartridges, office printers', 'REQ-2026-0012', 'Administration', 'Goods', 'draft', '24-12-2026', '₹24,780.00', 0),
        r('PO-2026-0011', 'Fuel Point Agencies', 'Diesel for the generator, 600 L', 'REQ-2026-0020', 'Estate', 'Goods', 'acc', '22-12-2026', '₹55,260.00', 0),
        r('PO-2026-0010', 'Seaway Marine Electronics', 'GMDSS radio trainer servicing', 'REQ-2026-0018', 'Navigation', 'Service', 'ok', '31-12-2026', '₹1,18,000.00', 0),
        r('PO-2026-0009', 'Coolserve Engineers', 'Split ACs for the lab, and 2 more', 'REQ-2026-0014', 'Marine Engineering', 'Goods', 'recv', '20-12-2026', '₹1,42,760.00', 30),
        r('PO-2026-0008', 'Kerala Furnishers', 'Library reading-room chairs', 'REQ-2026-0016', 'Administration', 'Goods', 'ack', '08-01-2027', '₹86,250.00', 0),
        r('PO-2026-0007', 'Kerala Furnishers', 'Lab stools, 30', 'REQ-2026-0010', 'Basic Sciences', 'Goods', 'part', '12-12-2026 · late', '₹63,720.00', 50, true),
        r('PO-2026-0006', 'Marine Stores Co.', 'Mooring rope and shackles', 'REQ-2026-0008', 'Seamanship', 'Goods', 'recv', '05-12-2026', '₹63,000.00', 50),
        r('PO-2026-0005', 'Vision AV', 'Ship simulator projector lamps', 'REQ-2026-0011', 'Navigation', 'Goods', 'sent', '16-12-2026 · late', '₹46,020.00', 0, true),
        r('PO-2026-0004', 'Fire Safe Services', 'Fire extinguisher refilling', 'REQ-2026-0009', 'Estate', 'Service', 'recv', '05-12-2026', '₹14,160.00', 0)
      ]
    };`,
});
