module.exports = (p) => ({
  title: "Purchases: one list",
  h: 1120,
  nav: "Purchases",
  badge: 7,
  crumb: "Purchases",
  initials: "RP",
  user: "R. Pillai",
  role: "Procurement Manager",
  body: `    <div style="padding: 24px 28px 48px; display: flex; flex-direction: column; gap: 16px; max-width: 1320px; box-sizing: border-box; width: 100%">
      <div style="display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px">
        <div style="flex: 1 1 400px"><h1 style="margin: 0; font-size: 24px; line-height: 32px; font-weight: 600">Purchases</h1><div style="color: #475569; font-size: 13.5px">Every purchase request, from the request to the last payment</div></div>
        <a class="btn" href="#" style="text-decoration: none">Export</a>
        <a class="btn btn-p" href="#" style="text-decoration: none">+ New purchase request</a>
      </div>
      <nav aria-label="Views" style="display: flex; flex-wrap: wrap; gap: 4px; border-bottom: 1px solid #DCE1E8">
        <sc-for list="{{ views }}" as="v" hint-placeholder-count="6">
          <a href="#" style="padding: 8px 12px; font-size: 13.5px; text-decoration: none; color: {{ v.ink }}; font-weight: {{ v.w }}; border-bottom: 2px solid {{ v.line }}; margin-bottom: -1px">{{ v.label }} <span style="color: #5F6B7E; font-weight: 400">{{ v.n }}</span></a>
        </sc-for>
      </nav>
      <div style="display: flex; flex-wrap: wrap; gap: 8px; align-items: center">
        <input class="fld" aria-label="Search purchases" placeholder="Search by item, number, vendor or person" style="width: 320px">
        <select class="fld" aria-label="Department" style="width: 180px"><option>All departments</option></select>
        <select class="fld" aria-label="Type" style="width: 150px"><option>Goods and services</option></select>
        <select class="fld" aria-label="Step" style="width: 150px"><option>Any step</option></select>
        <label style="display: flex; align-items: center; gap: 6px; font-size: 13.5px; margin-left: 6px"><input type="checkbox">Urgent only</label>
      </div>
      <section class="card" style="overflow: hidden">
        <div style="overflow-x: auto">
          <table style="width: 100%; border-collapse: collapse; font-size: 13.5px; min-width: 980px">
            <thead><tr style="text-align: left; color: #5F6B7E; font-size: 12px; background: #F6F7F9"><th style="padding: 9px 16px">Purchase</th><th style="padding: 9px 8px">Department</th><th style="padding: 9px 8px; text-align: right">Value</th><th style="padding: 9px 8px; width: 230px">Where it stands</th><th style="padding: 9px 8px">Waiting on</th><th style="padding: 9px 16px">Needed by</th></tr></thead>
            <tbody>
              <sc-for list="{{ rows }}" as="r" hint-placeholder-count="10">
                <tr style="border-top: 1px solid #E6EAF0; background: {{ r.rowBg }}">
                  <td style="padding: 10px 16px"><a href="Main.dc.html" style="color: #0F172A; font-weight: 500">{{ r.what }}</a><div style="font-size: 12px; color: #5F6B7E"><span class="mono">{{ r.code }}</span> · {{ r.type }}<sc-if value="{{ r.urgent }}" hint-placeholder-val="{{ false }}"> · <b style="color: #B91C1C">Urgent, {{ r.clock }}</b></sc-if></div></td>
                  <td style="padding: 10px 8px; color: #475569">{{ r.dept }}</td>
                  <td class="mono" style="padding: 10px 8px; text-align: right">{{ r.value }}</td>
                  <td style="padding: 10px 8px"><div style="display: flex; gap: 2px; margin-bottom: 5px" aria-hidden="true"><sc-for list="{{ r.dots }}" as="d" hint-placeholder-count="7"><span style="flex: 1; height: 5px; border-radius: 2px; background: {{ d.c }}"></span></sc-for></div><div style="font-size: 12.5px">{{ r.step }}</div></td>
                  <td style="padding: 10px 8px"><div>{{ r.who }}</div><div style="font-size: 12px; color: {{ r.waitInk }}">{{ r.wait }}</div></td>
                  <td style="padding: 10px 16px; color: #475569">{{ r.need }}</td>
                </tr>
              </sc-for>
            </tbody>
          </table>
        </div>
        <div style="padding: 10px 16px; border-top: 1px solid #DCE1E8; font-size: 13px; color: #5F6B7E; display: flex; justify-content: space-between"><span>Showing 10 of 24 in progress</span><span><a href="#">Next 10</a></span></div>
      </section>
      <div style="font-size: 12.5px; color: #5F6B7E">Each row opens the purchase file. Search, filters, column choice and Export (CSV) work as today. HODs also get a <b>My department</b> view. Purchase orders and payments have their own lists (Orders, Payments) that open the same purchase file.</div>
    </div>`,
  vals: `    const D = (n, cur) => Array.from({ length: 7 }, (_, i) => ({ c: i < n ? '#15803D' : i === n && cur ? '#1D4ED8' : '#DCE1E8' }));
    const r = (what, code, type, dept, value, n, step, who, wait, need, urgent, clock) => ({ what, code, type, dept, value, dots: D(n, true), step, who, wait, need, urgent: !!urgent, clock: clock || '', rowBg: urgent ? '#FFFBFA' : '#FFFFFF', waitInk: /late|over/.test(wait) ? '#B45309' : '#5F6B7E' });
    const tab = (label, n, on) => ({ label, n, ink: on ? '#1D4ED8' : '#334155', w: on ? '600' : '400', line: on ? '#1D4ED8' : 'transparent' });
    return {
      views: [tab('Waiting for me', '7', false), tab('In progress', '24', true), tab('Raised by me', '2', false), tab('Sent back', '1', false), tab('All', '143', false)],
      rows: [
        r('Bilge pump motor, training ship model', 'REQ-2026-0022', 'Goods', 'Marine Engineering', '₹38,400.00', 1, 'Vendor to be chosen', 'You', 'since 17 h', '20-12-2026', true, '31 h left'),
        r('Digital oscilloscopes, and 1 more', 'REQ-2026-0019', 'Goods', 'Marine Electrical', '₹2,10,000.00', 1, 'Collecting quotations · 2 valid', 'M. Thomas', '13 days · over 10', '20-01-2027'),
        r('GMDSS radio trainer servicing', 'REQ-2026-0018', 'Service', 'Navigation', '₹1,18,000.00', 2, 'Approval · Manager', 'You', '2 days', '31-12-2026'),
        r('Library reading-room chairs', 'REQ-2026-0016', 'Goods', 'Administration', '₹86,250.00', 2, 'Approval · Manager', 'You', '4 days', '15-01-2027'),
        r('Split ACs for the lab, and 2 more', 'REQ-2026-0014', 'Goods', 'Marine Engineering', '₹1,42,760.00', 4, 'Delivered · to issue', 'M. Thomas', 'today', '15-12-2026'),
        r('Toner cartridges, office printers', 'REQ-2026-0012', 'Goods', 'Administration', '₹24,780.00', 3, 'Order · PO to write', 'You', '3 days', '24-12-2026'),
        r('Ship simulator projector lamps', 'REQ-2026-0011', 'Goods', 'Navigation', '₹46,020.00', 4, 'Delivery · 2 days late', 'Vision AV', '2 days late', '10-12-2026'),
        r('Fire extinguisher refilling', 'REQ-2026-0009', 'Service', 'Estate', '₹14,160.00', 5, 'Payment · part 1 due', 'You', 'since 15-12', '05-12-2026'),
        r('Welding rods and safety gloves', 'REQ-2026-0021', 'Goods', 'Workshop', '₹19,940.00', 0, 'Waiting for the HOD', 'K. Joseph (HOD)', '1 day', '05-01-2027'),
        r('Chemistry lab glassware', 'REQ-2026-0017', 'Goods', 'Basic Sciences', '₹33,600.00', 2, 'Approval · Dean', 'Dr. R. Menon', '1 day', '10-01-2027')
      ]
    };`,
});
