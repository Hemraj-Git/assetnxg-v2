module.exports = (p) => ({
  title: "Purchase file: collecting quotations",
  h: 1320,
  nav: "Purchases",
  badge: 5,
  crumb: '<a href="Purchases.dc.html">Purchases</a> › <span class="mono" style="color: #0F172A">REQ-2026-0019</span>',
  initials: "MT",
  user: "M. Thomas",
  role: "Procurement Executive",
  body: `    <div style="padding: 24px 28px 48px; display: flex; flex-direction: column; gap: 18px; max-width: 1320px; box-sizing: border-box; width: 100%">
      <div style="display: flex; flex-direction: column; gap: 6px">
        <div style="display: flex; flex-wrap: wrap; gap: 8px; align-items: center">
          <span class="mono" style="font-size: 13px; color: #475569">REQ-2026-0019</span>
          <span style="font-size: 12px; border: 1px solid #DCE1E8; border-radius: 4px; padding: 0 6px; color: #334155">Goods</span>
          <span style="font-size: 12px; background: #EAF0FE; color: #1E3A8A; border-radius: 4px; padding: 0 6px; display: inline-flex; gap: 4px; align-items: center">${p.clock("#1E3A8A", 12)}Collecting quotations</span>
        </div>
        <h1 style="margin: 0; font-size: 24px; line-height: 32px; font-weight: 600; letter-spacing: -.01em">Digital oscilloscopes for the Marine Electrical lab</h1>
        <div style="color: #475569; font-size: 13.5px">Marine Electrical · Raised by Nisha Kurian on 25-11-2026 · Needed by 20-01-2027 · Estimate <b style="color: #0F172A">₹2,10,000.00</b></div>
      </div>
${p.journey}
      <section aria-label="Next step" class="card" style="border: 1.5px solid #1D4ED8; overflow: hidden">
        <div style="background: #EAF0FE; padding: 10px 18px; display: flex; flex-wrap: wrap; gap: 10px; align-items: center">
          <span style="font-weight: 600; color: #1E3A8A">Your turn: collect quotations and send them to the HOD</span>
          <span style="font-size: 12.5px; color: #1E3A8A">Since the HOD approved the need on 27-11-2026 (13 days)</span>
        </div>
        <div style="display: flex; flex-wrap: wrap; gap: 20px; align-items: center; padding: 16px 18px">
          <div style="flex: 1 1 420px; display: flex; flex-direction: column; gap: 8px">
            <div style="display: flex; align-items: center; gap: 10px"><div style="display: flex; gap: 4px" aria-hidden="true"><span style="width: 28px; height: 8px; border-radius: 4px; background: #15803D"></span><span style="width: 28px; height: 8px; border-radius: 4px; background: #15803D"></span><span style="width: 28px; height: 8px; border-radius: 4px; background: #DCE1E8"></span></div><span style="font-weight: 500">2 valid quotations · at least 2 needed</span></div>
            <div style="font-size: 13px; color: #475569">Dr. P. Varghese (HOD) compares them and selects one. A third quotation helps him compare; the one from Scientific Traders has expired.</div>
          </div>
          <div style="display: flex; flex-wrap: wrap; gap: 8px">
            <a class="btn" href="#" style="text-decoration: none">+ Add a quotation</a>
            <button class="btn btn-p">Send 2 quotations to the HOD</button>
          </div>
        </div>
      </section>

      <div style="display: flex; flex-wrap: wrap; gap: 18px; align-items: flex-start">
        <div style="flex: 999 1 560px; min-width: 0; display: flex; flex-direction: column; gap: 10px">
${p.folded}
          <section class="card" style="padding: 16px 18px; display: flex; flex-direction: column; gap: 12px">
            <div style="display: flex; align-items: center; gap: 10px"><h2 style="margin: 0; font-size: 15px; font-weight: 600">Quotations</h2><span style="font-size: 12.5px; color: #5F6B7E">3 recorded</span><a href="#" style="margin-left: auto; font-size: 13px">+ Add a quotation</a></div>
            <div style="overflow-x: auto">
              <table style="width: 100%; border-collapse: collapse; font-size: 13.5px; min-width: 760px">
                <thead><tr style="text-align: left; color: #5F6B7E; font-size: 12px"><th style="padding: 6px 8px">Vendor</th><th style="padding: 6px 8px">Valid until</th><th style="padding: 6px 8px">Delivery</th><th style="padding: 6px 8px">Meets the spec</th><th style="padding: 6px 8px; text-align: right">Total with tax</th><th style="padding: 6px 8px">File</th><th style="padding: 6px 8px" aria-label="Actions"></th></tr></thead>
                <tbody>
                  <sc-for list="{{ quotes }}" as="q" hint-placeholder-count="3">
                    <tr style="border-top: 1px solid #E6EAF0; color: {{ q.ink }}">
                      <td style="padding: 10px 8px"><div style="font-weight: 500">{{ q.vendor }}</div><div class="mono" style="font-size: 12px; color: #5F6B7E">{{ q.code }} · quoted {{ q.on }}</div></td>
                      <td style="padding: 10px 8px">{{ q.valid }}<sc-if value="{{ q.expired }}" hint-placeholder-val="{{ false }}"><div style="font-size: 12px; color: #B45309; font-weight: 500">Expired: ask to extend</div></sc-if></td>
                      <td style="padding: 10px 8px">{{ q.days }}</td>
                      <td style="padding: 10px 8px">{{ q.spec }}</td>
                      <td class="mono" style="padding: 10px 8px; text-align: right">{{ q.total }}</td>
                      <td style="padding: 10px 8px"><a href="#">{{ q.file }}</a></td>
                      <td style="padding: 10px 8px; text-align: right"><a href="#">Edit</a></td>
                    </tr>
                  </sc-for>
                </tbody>
              </table>
            </div>
            <div style="font-size: 12.5px; color: #5F6B7E">The HOD sees the prices, the files and each vendor's rating. The lowest total is marked for him, never chosen for him.</div>
          </section>
${p.later}
        </div>
        <aside style="flex: 1 1 300px; display: flex; flex-direction: column; gap: 14px">
${p.facts()}
          <section class="card" style="padding: 14px 16px; display: flex; flex-direction: column; gap: 8px">
            <h2 style="margin: 0; font-size: 14px; font-weight: 600">What was asked for</h2>
            <div style="font-size: 13px"><div style="font-weight: 500">Digital storage oscilloscope, 100 MHz, 4 channels</div><div style="color: #5F6B7E">Asset · 3 units · est. ₹62,000.00 each</div></div>
            <div style="font-size: 13px"><div style="font-weight: 500">Passive probes, 10:1</div><div style="color: #5F6B7E">Consumable · 12 · est. ₹2,000.00 each</div></div>
            <div style="font-size: 13px; color: #334155; border-top: 1px solid #EEF1F5; padding-top: 8px">“The two 20 MHz scopes can't show the converter's switching; needed for the January practicals.”</div>
          </section>
${p.history}
        </aside>
      </div>
    </div>`,
  vals: `${p.JOURNEY_JS}
    const q = (vendor, code, on, valid, days, spec, total, file, expired) => ({ vendor, code, on, valid, days, spec, total, file, expired, ink: expired ? '#5F6B7E' : '#0F172A' });
    return {
      steps: [st('Request', 'HOD approved 27-11', 'd'), st('Quotations', '2 valid · send to the HOD', 'n'), st('Approval', 'HOD selects · Manager · Dean · Director', 'l'), st('Order', '', 'l'), st('Delivery', '', 'l'), st('Payment', '', 'l'), st('Done', '', 'l')],
      folded: [{ title: 'Request', text: '2 items · estimate ₹2,10,000.00 · approved by the HOD, Dr. P. Varghese, on 27-11-2026' }],
      quotes: [
        q('TechnoLab Instruments, Kochi', 'QT-2026-0040', '04-12-2026', '03-01-2027', '7 days', 'Yes', '₹2,47,800.00', 'Quote.pdf', false),
        q('Rigel Electronics, Chennai', 'QT-2026-0042', '08-12-2026', '07-01-2027', '14 days', 'Yes', '₹2,36,472.00', 'RE-1182.pdf', false),
        q('Scientific Traders, Kochi', 'QT-2026-0037', '28-11-2026', '05-12-2026', '10 days', 'Probes differ', '₹2,30,100.00', 'ST quote.jpg', true)
      ],
      later: [
        { title: 'Approval', text: 'The HOD selects; then the Manager, the Dean and, above ₹1,00,000, the Director.' },
        { title: 'Order and delivery', text: 'PO by the Manager, approved by Accounts; you receive, stock and issue.' },
        { title: 'Payments', text: 'Following the PO’s payment schedule.' }
      ],
      facts: [{ k: 'Estimate', v: '₹2,10,000.00' }, { k: 'Department', v: 'Marine Electrical' }, { k: 'Requester', v: 'Nisha Kurian' }, { k: 'HOD', v: 'Dr. P. Varghese' }, { k: 'Needed by', v: '20-01-2027' }, { k: 'Quotations needed', v: 'At least 2' }],
      history: [
        { what: 'You added a quotation from Rigel Electronics', when: '08-12-2026, 12:14' },
        { what: 'You added a quotation from TechnoLab Instruments', when: '04-12-2026, 17:02' },
        { what: 'You added a quotation from Scientific Traders', when: '28-11-2026, 10:30' },
        { what: 'Dr. P. Varghese approved the need', when: '27-11-2026, 09:12' }
      ]
    };`,
});
