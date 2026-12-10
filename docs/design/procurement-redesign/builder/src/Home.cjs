module.exports = (p) => ({
  title: "Procurement home: the Manager's tasks",
  h: 1360,
  nav: "Home",
  badge: 7,
  crumb: "Procurement",
  initials: "RP",
  user: "R. Pillai",
  role: "Procurement Manager",
  body: `    <div style="padding: 24px 28px 48px; display: flex; flex-direction: column; gap: 20px; max-width: 1320px; box-sizing: border-box; width: 100%">
      <div style="display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px">
        <div style="flex: 1 1 400px"><h1 style="margin: 0; font-size: 24px; line-height: 32px; font-weight: 600">Your tasks</h1><div style="color: #475569; font-size: 13.5px">7 purchases are waiting for you · Friday 18-12-2026</div></div>
        <a class="btn" href="#" style="text-decoration: none">+ New purchase request</a>
      </div>

      <div style="display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px">
        <sc-for list="{{ groups }}" as="g" hint-placeholder-count="4">
          <section class="card" style="padding: 14px 16px; display: flex; flex-direction: column; gap: 8px; border-top: 3px solid {{ g.edge }}">
            <div style="display: flex; align-items: baseline; gap: 8px"><span style="font-size: 28px; line-height: 32px; font-weight: 600">{{ g.n }}</span><span style="font-weight: 500">{{ g.label }}</span></div>
            <div style="font-size: 12.5px; color: #475569; min-height: 36px">{{ g.hint }}</div>
            <a href="Purchases.dc.html" style="font-size: 13px">{{ g.link }}</a>
          </section>
        </sc-for>
      </div>

      <section class="card" style="overflow: hidden">
        <div style="padding: 14px 16px; display: flex; align-items: center; gap: 10px; border-bottom: 1px solid #DCE1E8"><h2 style="margin: 0; font-size: 15px; font-weight: 600">Next up</h2><span style="font-size: 12.5px; color: #5F6B7E">Urgent first, then the longest waiting</span></div>
        <div style="overflow-x: auto">
          <table style="width: 100%; border-collapse: collapse; font-size: 13.5px; min-width: 860px">
            <thead><tr style="text-align: left; color: #5F6B7E; font-size: 12px; background: #F6F7F9"><th style="padding: 8px 16px">What to do</th><th style="padding: 8px">Purchase</th><th style="padding: 8px">Department</th><th style="padding: 8px; text-align: right">Value</th><th style="padding: 8px">Waiting</th><th style="padding: 8px 16px" aria-label="Open"></th></tr></thead>
            <tbody>
              <sc-for list="{{ tasks }}" as="t" hint-placeholder-count="7">
                <tr style="border-top: 1px solid #E6EAF0">
                  <td style="padding: 10px 16px; font-weight: 500">{{ t.todo }}</td>
                  <td style="padding: 10px 8px"><div>{{ t.what }}</div><div class="mono" style="font-size: 12px; color: #5F6B7E">{{ t.code }}</div></td>
                  <td style="padding: 10px 8px; color: #475569">{{ t.dept }}</td>
                  <td class="mono" style="padding: 10px 8px; text-align: right">{{ t.value }}</td>
                  <td style="padding: 10px 8px"><span style="font-size: 12.5px; font-weight: 500; color: {{ t.ink }}; background: {{ t.bg }}; border-radius: 4px; padding: 1px 6px">{{ t.wait }}</span></td>
                  <td style="padding: 10px 16px; text-align: right"><a class="btn" href="Main.dc.html" style="height: 30px; font-size: 13px; text-decoration: none">{{ t.cta }}</a></td>
                </tr>
              </sc-for>
            </tbody>
          </table>
        </div>
      </section>

      <div style="display: flex; flex-wrap: wrap; gap: 14px; align-items: flex-start">
        <section class="card" style="flex: 2 1 560px; padding: 16px 18px; display: flex; flex-direction: column; gap: 12px">
          <div style="display: flex; align-items: baseline; gap: 10px"><h2 style="margin: 0; font-size: 15px; font-weight: 600">Open purchases by step</h2><span style="font-size: 12.5px; color: #5F6B7E">24 open · ₹18,46,300 in all</span></div>
          <div style="display: flex; gap: 2px; height: 28px" role="img" aria-label="24 open purchases: 4 request, 6 quotations, 5 approval, 3 order, 4 delivery, 2 payment">
            <sc-for list="{{ pipe }}" as="s" hint-placeholder-count="6"><div style="flex: {{ s.n }} 1 0; background: {{ s.c }}; border-radius: 4px"></div></sc-for>
          </div>
          <div style="display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 8px">
            <sc-for list="{{ pipe }}" as="s" hint-placeholder-count="6">
              <div style="font-size: 12.5px; line-height: 18px"><div style="display: flex; align-items: center; gap: 6px"><span style="width: 10px; height: 10px; border-radius: 2px; background: {{ s.c }}"></span><span style="color: #475569">{{ s.label }}</span></div><div style="font-size: 18px; font-weight: 600; line-height: 26px">{{ s.n }}</div><div style="color: #5F6B7E">{{ s.slow }}</div></div>
            </sc-for>
          </div>
        </section>
        <section class="card" style="flex: 1 1 300px; padding: 16px 18px; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px">
          <h2 style="margin: 0; font-size: 15px; font-weight: 600; grid-column: span 2">This month</h2>
          <sc-for list="{{ kpis }}" as="k" hint-placeholder-count="4">
            <div><div style="font-size: 12px; color: #5F6B7E">{{ k.label }}</div><div style="font-size: 22px; font-weight: 600; line-height: 30px">{{ k.v }}</div><div style="font-size: 12px; color: #475569">{{ k.sub }}</div></div>
          </sc-for>
        </section>
      </div>

      <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px">
        <section class="card" style="padding: 14px 16px; display: flex; flex-direction: column; gap: 6px">
          <h2 style="margin: 0 0 4px; font-size: 15px; font-weight: 600">Deliveries past their date</h2>
          <sc-for list="{{ late }}" as="l" hint-placeholder-count="2">
            <div style="display: flex; gap: 10px; font-size: 13px; padding: 7px 0; border-top: 1px solid #EEF1F5"><span class="mono" style="color: #475569">{{ l.code }}</span><span style="flex: 1">{{ l.what }}</span><span style="color: #B45309; font-weight: 500">{{ l.late }}</span></div>
          </sc-for>
        </section>
        <section class="card" style="padding: 14px 16px; display: flex; flex-direction: column; gap: 6px">
          <h2 style="margin: 0 0 4px; font-size: 15px; font-weight: 600">Payments due</h2>
          <sc-for list="{{ due }}" as="d" hint-placeholder-count="3">
            <div style="display: flex; gap: 10px; font-size: 13px; padding: 7px 0; border-top: 1px solid #EEF1F5"><span class="mono" style="color: #475569">{{ d.code }}</span><span style="flex: 1">{{ d.what }}</span><span class="mono">{{ d.amt }}</span></div>
          </sc-for>
        </section>
      </div>
    </div>`,
  vals: `    const t = (todo, what, code, dept, value, wait, cta, k) => ({ todo, what, code, dept, value, wait, cta, ink: k === 'u' ? '#7F1D1D' : k === 'w' ? '#7C2D12' : '#334155', bg: k === 'u' ? '#FCEBEB' : k === 'w' ? '#FCF1E3' : '#EEF1F5' });
    return {
      groups: [
        { n: '2', label: 'Approve the vendor', hint: 'The HOD has selected a quotation', link: 'Open the 2', edge: '#1D4ED8' },
        { n: '1', label: 'Choose the vendor', hint: 'Urgent: no quotations; you choose and enter the prices', link: 'Open it', edge: '#B91C1C' },
        { n: '2', label: 'Write the purchase order', hint: 'All approved; Accounts approves the PO next', link: 'Open the 2', edge: '#1D4ED8' },
        { n: '2', label: 'Ask for a payment', hint: 'A part of the PO is due', link: 'Open the 2', edge: '#1D4ED8' }
      ],
      tasks: [
        t('Choose the vendor', 'Bilge pump motor, training ship model', 'REQ-2026-0022 · Urgent', 'Marine Engineering', '₹38,400.00', '31 h of 48 left', 'Choose', 'u'),
        t('Ask for a payment', 'Split ACs for the Marine Engineering lab', 'REQ-2026-0014 · part 2', 'Marine Engineering', '₹99,932.00', 'Due today', 'Ask', 'w'),
        t('Approve the vendor', 'Library reading-room chairs', 'REQ-2026-0016', 'Administration', '₹86,250.00', '4 days', 'Review', ''),
        t('Write the purchase order', 'Toner cartridges, office printers', 'REQ-2026-0012', 'Administration', '₹24,780.00', '3 days', 'Write the PO', ''),
        t('Approve the vendor', 'GMDSS radio trainer servicing', 'REQ-2026-0018', 'Navigation', '₹1,18,000.00', '2 days', 'Review', ''),
        t('Write the purchase order', 'Diesel for the generator, 600 L', 'REQ-2026-0020', 'Estate', '₹55,260.00', '1 day', 'Write the PO', ''),
        t('Ask for a payment', 'Fire extinguisher refilling', 'REQ-2026-0009 · part 1', 'Estate', '₹14,160.00', 'Due since 15-12', 'Ask', '')
      ],
      pipe: [
        { label: 'Request', n: 4, c: '#C7D6FB', slow: '' },
        { label: 'Quotations', n: 6, c: '#93B1F5', slow: '2 over 10 days' },
        { label: 'Approval', n: 5, c: '#5B87EC', slow: '' },
        { label: 'Order', n: 3, c: '#2F62DD', slow: '' },
        { label: 'Delivery', n: 4, c: '#1D4ED8', slow: '2 late' },
        { label: 'Payment', n: 2, c: '#1E3A8A', slow: '' }
      ],
      kpis: [
        { label: 'Sent to vendors', v: '7', sub: '₹8,42,500.00' },
        { label: 'Completed', v: '5', sub: 'requests' },
        { label: 'Request to order', v: '11.4 days', sub: 'on average' },
        { label: 'Urgent open', v: '1', sub: 'within 48 h' }
      ],
      late: [
        { code: 'PO-2026-0007', what: 'Lab stools, Kerala Furnishers', late: '6 days late' },
        { code: 'PO-2026-0005', what: 'Projector lamps, Vision AV', late: '2 days late' }
      ],
      due: [
        { code: 'PO-2026-0009', what: 'Coolserve Engineers · part 2', amt: '₹99,932.00' },
        { code: 'PO-2026-0004', what: 'Fire Safe Services · part 1', amt: '₹14,160.00' },
        { code: 'PO-2026-0006', what: 'Marine Stores Co. · part 2', amt: '₹31,500.00' }
      ]
    };`,
});
