module.exports = (p) => ({
  title: "Payments list",
  h: 1080,
  nav: "Payments",
  badge: 2,
  crumb: 'Payments',
  initials: "SF",
  user: "S. Fernandes",
  role: "Accounts",
  body: `    <div style="padding: 24px 28px 48px; display: flex; flex-direction: column; gap: 16px; max-width: 1320px; box-sizing: border-box; width: 100%">
      <div style="display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px">
        <div style="flex: 1 1 400px"><h1 style="margin: 0; font-size: 24px; line-height: 32px; font-weight: 600">Payments</h1><div style="color: #475569; font-size: 13.5px">Each part of a purchase order's payment schedule, from due to paid</div></div>
        <a class="btn" href="#" style="text-decoration: none">Export</a>
      </div>
      <div style="display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px">
        <sc-for list="{{ sums }}" as="s" hint-placeholder-count="4">
          <div class="card" style="padding: 12px 14px"><div style="font-size: 12px; color: #5F6B7E">{{ s.label }}</div><div style="font-size: 20px; font-weight: 600; line-height: 28px">{{ s.n }}</div><div class="mono" style="font-size: 12.5px; color: #475569">{{ s.amt }}</div></div>
        </sc-for>
      </div>
      <nav aria-label="Views" style="display: flex; flex-wrap: wrap; gap: 4px; border-bottom: 1px solid #DCE1E8">
        <sc-for list="{{ views }}" as="v" hint-placeholder-count="5">
          <a href="#" style="padding: 8px 12px; font-size: 13.5px; text-decoration: none; color: {{ v.ink }}; font-weight: {{ v.w }}; border-bottom: 2px solid {{ v.line }}; margin-bottom: -1px">{{ v.label }} <span style="color: #5F6B7E; font-weight: 400">{{ v.n }}</span></a>
        </sc-for>
      </nav>
      <section class="card" style="overflow: hidden">
        <div style="overflow-x: auto">
          <table style="width: 100%; border-collapse: collapse; font-size: 13.5px; min-width: 1040px">
            <thead><tr style="text-align: left; color: #5F6B7E; font-size: 12px; background: #F6F7F9"><th style="padding: 9px 16px">Number</th><th style="padding: 9px 8px">Vendor and order</th><th style="padding: 9px 8px">Part</th><th style="padding: 9px 8px; text-align: right">Amount</th><th style="padding: 9px 8px">Now with</th><th style="padding: 9px 8px">Status</th><th style="padding: 9px 16px">Asked for</th></tr></thead>
            <tbody>
              <sc-for list="{{ rows }}" as="r" hint-placeholder-count="8">
                <tr style="border-top: 1px solid #E6EAF0">
                  <td class="mono" style="padding: 10px 16px; font-size: 12.5px"><a href="Payments.dc.html">{{ r.code }}</a></td>
                  <td style="padding: 10px 8px"><div style="font-weight: 500">{{ r.vendor }}</div><div class="mono" style="font-size: 12px; color: #5F6B7E">{{ r.po }}</div></td>
                  <td style="padding: 10px 8px">{{ r.part }}</td>
                  <td class="mono" style="padding: 10px 8px; text-align: right">{{ r.amt }}</td>
                  <td style="padding: 10px 8px">{{ r.who }}</td>
                  <td style="padding: 10px 8px"><span style="font-size: 12.5px; font-weight: 500; color: {{ r.ink }}; background: {{ r.bg }}; border-radius: 4px; padding: 1px 6px; white-space: nowrap">{{ r.status }}</span></td>
                  <td style="padding: 10px 16px; color: #475569">{{ r.asked }}</td>
                </tr>
              </sc-for>
            </tbody>
          </table>
        </div>
        <div style="padding: 10px 16px; border-top: 1px solid #DCE1E8; font-size: 13px; color: #5F6B7E">“To request” lists parts that are due but not yet asked for: the Manager asks for them from here or from the purchase file.</div>
      </section>
    </div>`,
  vals: `    const tab = (label, n, on) => ({ label, n, ink: on ? '#1D4ED8' : '#334155', w: on ? '600' : '400', line: on ? '#1D4ED8' : 'transparent' });
    const S = { wait: ['Waiting for approval', '#7C2D12', '#FCF1E3'], back: ['Sent back', '#7C2D12', '#FCF1E3'], pay: ['To pay', '#1E3A8A', '#EAF0FE'], part: ['Part paid', '#1E3A8A', '#EAF0FE'], paid: ['Paid', '#14532D', '#E7F4EB'], rej: ['Rejected', '#7F1D1D', '#FCEBEB'], due: ['Due · not asked for', '#334155', '#EEF1F5'] };
    const r = (code, vendor, po, part, amt, who, s, asked) => ({ code, vendor, po, part, amt, who, status: S[s][0], ink: S[s][1], bg: S[s][2], asked });
    return {
      sums: [{ label: 'To request', n: '3', amt: '₹1,45,592.00' }, { label: 'Waiting for approval', n: '2', amt: '₹46,860.00' }, { label: 'To pay', n: '2', amt: '₹1,31,432.00' }, { label: 'Paid this month', n: '6', amt: '₹3,12,480.00' }],
      views: [tab('To request', '3', false), tab('Waiting for approval', '2', false), tab('To pay', '2', true), tab('Paid', '41', false), tab('All', '48', false)],
      rows: [
        r('PAY-2026-0016', 'Coolserve Engineers', 'PO-2026-0009', 'Part 2 · 70% within 30 days of receipt', '₹99,932.00', 'Accounts', 'pay', '19-12-2026'),
        r('PAY-2026-0015', 'Marine Stores Co.', 'PO-2026-0006', 'Part 2 · 50% after receipt', '₹31,500.00', 'Accounts', 'part', '17-12-2026'),
        r('PAY-2026-0014', 'Kerala Furnishers', 'PO-2026-0007', 'Part 1 · 50% on delivery', '₹31,860.00', 'Dr. R. Menon (Dean)', 'wait', '16-12-2026'),
        r('PAY-2026-0013', 'Fire Safe Services', 'PO-2026-0004', 'Full payment after the work is accepted', '₹14,160.00', 'R. Pillai', 'back', '15-12-2026'),
        r('PAY-2026-0012', 'Vision AV', 'PO-2026-0005', 'Part 1 · 20% in advance', '₹15,000.00', 'Capt. K. Rao (Director)', 'wait', '14-12-2026'),
        r('PAY-2026-0011', 'Coolserve Engineers', 'PO-2026-0009', 'Part 1 · 30% in advance', '₹42,828.00', '—', 'paid', '12-12-2026'),
        r('PAY-2026-0010', 'Marine Stores Co.', 'PO-2026-0006', 'Part 1 · 50% in advance', '₹31,500.00', '—', 'paid', '28-11-2026'),
        r('PAY-2026-0009', 'Rigel Electronics', 'PO-2026-0003', 'Part 1 · 100% in advance', '₹22,420.00', '—', 'rej', '25-11-2026')
      ]
    };`,
});
