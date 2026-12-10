module.exports = (p) => ({
  title: "Purchase file: Accounts records a payment",
  h: 1460,
  nav: "Payments",
  badge: 2,
  crumb: '<a href="#">Payments</a> › <span class="mono" style="color: #0F172A">REQ-2026-0014</span> · part 2',
  initials: "SF",
  user: "S. Fernandes",
  role: "Accounts",
  body: `    <div style="padding: 24px 28px 48px; display: flex; flex-direction: column; gap: 18px; max-width: 1320px; box-sizing: border-box; width: 100%">
      <div style="display: flex; flex-direction: column; gap: 6px">
        <div style="display: flex; flex-wrap: wrap; gap: 8px; align-items: center">
          <span class="mono" style="font-size: 13px; color: #475569">REQ-2026-0014 · PO-2026-0009</span>
          <span style="font-size: 12px; background: #E7F4EB; color: #14532D; border-radius: 4px; padding: 0 6px; display: inline-flex; gap: 4px; align-items: center">${p.check("#14532D", 12)}Goods issued</span>
          <span style="font-size: 12px; background: #FCF1E3; color: #7C2D12; border-radius: 4px; padding: 0 6px">PO open until paid</span>
        </div>
        <h1 style="margin: 0; font-size: 24px; line-height: 32px; font-weight: 600; letter-spacing: -.01em">Split ACs for the Marine Engineering lab, and 2 more items</h1>
        <div style="color: #475569; font-size: 13.5px">Coolserve Engineers · <b style="color: #0F172A">₹1,42,760.00</b> with tax · ₹42,828.00 paid · <b style="color: #0F172A">₹99,932.00</b> to pay</div>
      </div>
${p.journey}
      <section aria-label="Next step" class="card" style="border: 1.5px solid #1D4ED8; overflow: hidden">
        <div style="background: #EAF0FE; padding: 10px 18px; display: flex; flex-wrap: wrap; gap: 10px; align-items: center">
          <span style="font-weight: 600; color: #1E3A8A">Your turn: record the payment for part 2 (70%)</span>
          <span style="font-size: 12.5px; color: #1E3A8A">Approved by the Dean 23-12 and the Director 24-12 · to be paid by 17-01-2027</span>
        </div>
        <div style="display: flex; flex-wrap: wrap; gap: 24px; padding: 16px 18px">
          <form style="flex: 2 1 480px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px 14px; align-content: start">
            <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Paid on</span><input class="fld" value="26-12-2026"></label>
            <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">How</span><select class="fld"><option>NEFT</option><option>RTGS</option><option>Cheque</option><option>UPI</option></select><span style="font-size: 12px; color: #5F6B7E">From the PO's payment mode</span></label>
            <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Reference (UTR)</span><input class="fld" value="HDFCN26360418833"></label>
            <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Amount paid</span><input class="fld mono" value="₹97,692.00"><span style="font-size: 12px; color: #5F6B7E">At most ₹99,932.00 with TDS</span></label>
            <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">TDS <span style="color: #5F6B7E; font-weight: 400">(optional)</span></span><input class="fld mono" value="₹2,240.00"></label>
            <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Invoice no. <span style="color: #5F6B7E; font-weight: 400">(optional)</span></span><input class="fld" value="CS/2291"></label>
            <div style="grid-column: span 3; display: flex; flex-wrap: wrap; gap: 10px; align-items: center; border-top: 1px solid #EEF1F5; padding-top: 12px">
              <span style="font-size: 13px; color: #334155">This part: ₹97,692.00 paid + ₹2,240.00 TDS = <b>₹99,932.00</b>, fully settled.</span>
              <button type="button" class="btn" style="margin-left: auto">Attach the proof</button>
              <button type="button" class="btn btn-p">Record the payment</button>
            </div>
          </form>
          <div style="flex: 1 1 280px; background: #F6F7F9; border: 1px solid #DCE1E8; border-radius: 8px; padding: 12px 14px; display: flex; flex-direction: column; gap: 6px; font-size: 13px">
            <div style="font-weight: 600">Pay to</div>
            <div>Coolserve Engineers</div>
            <div style="color: #475569">HDFC Bank, Kakkanad · Current account</div>
            <div class="mono">A/c 50200012345678</div>
            <div class="mono">IFSC HDFC0001234</div>
            <div style="font-size: 12px; color: #5F6B7E; border-top: 1px solid #DCE1E8; padding-top: 6px">You didn't ask for or approve this payment, so you can record it.</div>
          </div>
        </div>
      </section>

      <div style="display: flex; flex-wrap: wrap; gap: 18px; align-items: flex-start">
        <div style="flex: 999 1 560px; min-width: 0; display: flex; flex-direction: column; gap: 10px">
          <section class="card" style="padding: 16px 18px; display: flex; flex-direction: column; gap: 10px">
            <div style="display: flex; align-items: center; gap: 10px"><h2 style="margin: 0; font-size: 15px; font-weight: 600">Payments</h2><span style="font-size: 12.5px; color: #5F6B7E">2 parts · set on the PO, approved by Accounts</span></div>
            <div style="overflow-x: auto">
              <table style="width: 100%; border-collapse: collapse; font-size: 13.5px; min-width: 680px">
                <thead><tr style="text-align: left; color: #5F6B7E; font-size: 12px"><th style="padding: 6px 8px">Part</th><th style="padding: 6px 8px; text-align: right">Amount</th><th style="padding: 6px 8px">Approvals</th><th style="padding: 6px 8px">Where it stands</th></tr></thead>
                <tbody>
                  <sc-for list="{{ parts }}" as="r" hint-placeholder-count="2">
                    <tr style="border-top: 1px solid #E6EAF0; vertical-align: top">
                      <td style="padding: 10px 8px"><div style="font-weight: 500">{{ r.part }}</div><div style="font-size: 12px; color: #5F6B7E">{{ r.when }}</div></td>
                      <td class="mono" style="padding: 10px 8px; text-align: right">{{ r.amt }}</td>
                      <td style="padding: 10px 8px; font-size: 13px">{{ r.appr }}</td>
                      <td style="padding: 10px 8px"><span style="font-size: 12.5px; font-weight: 500; color: {{ r.ink }}; background: {{ r.bg }}; border-radius: 4px; padding: 1px 6px">{{ r.state }}</span><div style="font-size: 12px; color: #5F6B7E; margin-top: 4px">{{ r.ref }}</div></td>
                    </tr>
                  </sc-for>
                </tbody>
              </table>
            </div>
            <div style="font-size: 12.5px; color: #5F6B7E">A payment recorded by mistake is reversed with a reason; nothing is deleted.</div>
          </section>
${p.folded}
        </div>
        <aside style="flex: 1 1 300px; display: flex; flex-direction: column; gap: 14px">
${p.facts("The order")}
          <section class="card" style="padding: 14px 16px; display: flex; flex-direction: column; gap: 8px">
            <h2 style="margin: 0; font-size: 14px; font-weight: 600">Files</h2>
            <div style="font-size: 13px; display: flex; flex-direction: column; gap: 6px"><a href="#">PO-2026-0009.pdf</a><a href="#">Invoice CS-2291.pdf</a><a href="#">Proof of part 1 (NEFT).pdf</a><a href="#">GRN-2026-0006 · 3 photos</a></div>
          </section>
${p.history}
        </aside>
      </div>
    </div>`,
  vals: `${p.JOURNEY_JS}
    return {
      steps: [st('Request', 'HOD approved 21-11', 'd'), st('Quotations', 'Coolserve selected 02-12', 'd'), st('Approval', 'Director approved 09-12', 'd'), st('Order', 'Sent to the vendor 12-12', 'd'), st('Delivery', 'Issued 19-12 · documents in 22-12', 'd'), st('Payment', 'Part 2 to record', 'n'), st('Done', 'The PO closes when paid', 'l')],
      parts: [
        { part: 'Part 1 · 30% in advance', when: 'Due when the PO went out', amt: '₹42,828.00', appr: 'Asked by R. Pillai · Dean ✓ · Director ✓', state: 'Paid', ink: '#14532D', bg: '#E7F4EB', ref: '14-12-2026 · NEFT · PAY-2026-0011' },
        { part: 'Part 2 · 70% within 30 days of receipt', when: 'Due since 18-12 · pay by 17-01-2027', amt: '₹99,932.00', appr: 'Asked by R. Pillai 19-12 · Dean ✓ 23-12 · Director ✓ 24-12', state: 'Approved · to record', ink: '#1E3A8A', bg: '#EAF0FE', ref: 'PAY-2026-0016' }
      ],
      folded: [
        { title: 'Delivery', text: 'GRN-2026-0006 · all accepted · issued to Arjun Nair 19-12 · 4 ACs registered 20-12' },
        { title: 'Documents', text: 'Warranty card, user manual, installation report: all received by 22-12-2026' },
        { title: 'Purchase order', text: 'PO-2026-0009 · approved by Accounts (you) 11-12 · sent 12-12' },
        { title: 'Approvals', text: 'HOD · Manager · Dean · Director, 21-11 to 09-12-2026' },
        { title: 'Request', text: '3 items, raised by Arjun Nair, Marine Engineering' }
      ],
      facts: [{ k: 'PO total', v: '₹1,42,760.00' }, { k: 'Paid', v: '₹42,828.00' }, { k: 'To pay', v: '₹99,932.00' }, { k: 'Payment mode', v: 'NEFT' }, { k: 'Vendor GSTIN', v: '32AAKCC4410M1Z6' }, { k: 'Vendor rating', v: '4.3 of 5' }],
      history: [{ what: 'Capt. K. Rao (Director) approved part 2', when: '24-12-2026, 10:20' }, { what: 'Dr. R. Menon (Dean) approved part 2', when: '23-12-2026, 17:45' }, { what: 'R. Pillai asked for part 2 (₹99,932.00)', when: '19-12-2026, 12:05' }, { what: 'M. Thomas issued the goods to Arjun Nair', when: '19-12-2026, 11:30' }]
    };`,
});
