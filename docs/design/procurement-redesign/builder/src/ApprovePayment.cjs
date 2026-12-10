module.exports = (p) => ({
  title: "Purchase file: the Dean approves a payment",
  h: 1340,
  nav: "Payments",
  badge: 2,
  crumb: '<a href="PaymentsList.dc.html">Payments</a> › <span class="mono" style="color: #0F172A">PAY-2026-0016</span>',
  initials: "RM",
  user: "Dr. R. Menon",
  role: "Dean",
  body: `    <div style="padding: 24px 28px 48px; display: flex; flex-direction: column; gap: 18px; max-width: 1320px; box-sizing: border-box; width: 100%">
      <div style="display: flex; flex-direction: column; gap: 6px">
        <div style="display: flex; flex-wrap: wrap; gap: 8px; align-items: center"><span class="mono" style="font-size: 13px; color: #475569">PAY-2026-0016 · PO-2026-0009 · REQ-2026-0014</span><span style="font-size: 12px; background: #FCF1E3; color: #7C2D12; border-radius: 4px; padding: 0 6px">Waiting for approval</span></div>
        <h1 style="margin: 0; font-size: 24px; line-height: 32px; font-weight: 600; letter-spacing: -.01em">Payment to Coolserve Engineers: part 2 of 2</h1>
        <div style="color: #475569; font-size: 13.5px">For the split ACs, Marine Engineering · asked for by R. Pillai on 19-12-2026</div>
      </div>
${p.journey}
      <section aria-label="Next step" class="card" style="border: 1.5px solid #1D4ED8; overflow: hidden">
        <div style="background: #EAF0FE; padding: 10px 18px; display: flex; flex-wrap: wrap; gap: 10px; align-items: center">
          <span style="font-weight: 600; color: #1E3A8A">Your turn: approve this payment</span>
          <span style="font-size: 12.5px; color: #1E3A8A">Then the Director, then Accounts pays</span>
        </div>
        <div style="display: flex; flex-wrap: wrap; gap: 24px; padding: 16px 18px">
          <div style="flex: 1 1 420px; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 20px; align-content: start">
            <div><div class="lbl">Amount</div><div style="font-weight: 600; font-size: 18px">₹99,932.00</div><div style="font-size: 12.5px; color: #475569">70% of ₹1,42,760.00 · full part</div></div>
            <div><div class="lbl">Invoice</div><div>CS/2291 · 18-12-2026</div><a href="#" style="font-size: 12.5px">Invoice CS-2291.pdf</a></div>
            <div><div class="lbl">Is it due?</div><div style="display: flex; gap: 6px; align-items: center">${p.check()}Goods received 18-12-2026</div><div style="font-size: 12.5px; color: #475569">To be paid by 17-01-2027</div></div>
            <div><div class="lbl">After this payment</div><div>₹1,42,760.00 paid (100%)</div><div style="font-size: 12.5px; color: #475569">Part 1 paid 14-12-2026</div></div>
            <div style="grid-column: span 2"><div class="lbl">R. Pillai's remarks</div><div style="color: #334155">“Installed and working; invoice received with the goods.”</div></div>
          </div>
          <div style="flex: 1 1 320px; display: flex; flex-direction: column; gap: 10px">
            <label style="display: flex; flex-direction: column; gap: 6px"><span style="font-size: 13px; font-weight: 500">Remarks <span style="color: #5F6B7E; font-weight: 400">(needed to send back or reject)</span></span><textarea rows="3" class="fld"></textarea></label>
            <div style="display: flex; flex-wrap: wrap; gap: 8px"><button class="btn btn-p">${p.check("#FFFFFF", 16)}Approve</button><button class="btn">Send back to the Manager</button><button class="btn" style="margin-left: auto; color: #B91C1C; border-color: #DCE1E8">Reject</button></div>
          </div>
        </div>
      </section>
      <div style="display: flex; flex-wrap: wrap; gap: 18px; align-items: flex-start">
        <div style="flex: 999 1 560px; min-width: 0; display: flex; flex-direction: column; gap: 10px">
          <section class="card" style="padding: 16px 18px; display: flex; flex-direction: column; gap: 4px">
            <h2 style="margin: 0 0 8px; font-size: 15px; font-weight: 600">This payment's approvals</h2>
            <sc-for list="{{ chain }}" as="c" hint-placeholder-count="4">
              <div style="display: flex; gap: 12px; padding: 8px 0; border-top: 1px solid #EEF1F5">
                <div style="width: 22px; height: 22px; border-radius: 11px; flex: none; display: flex; align-items: center; justify-content: center; background: {{ c.dotBg }}; color: {{ c.dotInk }}; font-size: 11px; font-weight: 600">{{ c.mark }}</div>
                <div style="flex: 1; min-width: 0"><div style="font-weight: 500">{{ c.step }} <span style="font-weight: 400; color: #475569">· {{ c.who }}</span></div><div style="font-size: 12.5px; color: #5F6B7E">{{ c.note }}</div></div>
                <div style="font-size: 12.5px; color: #475569; white-space: nowrap">{{ c.when }}</div>
              </div>
            </sc-for>
          </section>
${p.folded}
        </div>
        <aside style="flex: 1 1 300px; display: flex; flex-direction: column; gap: 14px">
${p.facts("The order")}
          <section class="card" style="padding: 14px 16px; display: flex; flex-direction: column; gap: 6px">
            <h2 style="margin: 0; font-size: 14px; font-weight: 600">Files</h2>
            <div style="font-size: 13px; display: flex; flex-direction: column; gap: 6px"><a href="#">Invoice CS-2291.pdf</a><a href="#">PO-2026-0009.pdf</a><a href="#">GRN-2026-0006 · 3 photos</a></div>
          </section>
        </aside>
      </div>
    </div>`,
  vals: `${p.JOURNEY_JS}
    const c = (mark, dotBg, dotInk, step, who, note, when) => ({ mark, dotBg, dotInk, step, who, note, when });
    return {
      steps: [st('Request', '', 'd'), st('Quotations', '', 'd'), st('Approval', '', 'd'), st('Order', '', 'd'), st('Delivery', 'Received 18-12', 'd'), st('Payment', 'Part 2 · Dean now, then Director', 'n'), st('Done', '', 'l')],
      chain: [
        c('✓', '#E7F4EB', '#14532D', 'Asked for', 'R. Pillai, Procurement Manager', 'Full part 2, invoice CS/2291', '19-12-2026'),
        c('2', '#1D4ED8', '#FFFFFF', 'Dean', 'you', 'Waiting since 19-12-2026', 'Now'),
        c('3', '#EEF1F5', '#475569', 'Director', 'Capt. K. Rao', 'Every payment, after the Dean', 'Next'),
        c('4', '#EEF1F5', '#475569', 'Paid by Accounts', 'S. Fernandes', 'Someone who didn’t ask for or approve it', 'Then')
      ],
      folded: [
        { title: 'Delivery', text: 'All 3 items accepted 18-12 · documents 3 of 3 by 22-12' },
        { title: 'Part 1', text: '30% in advance, ₹42,828.00 · paid 14-12-2026 · NEFT · PAY-2026-0011' }
      ],
      facts: [{ k: 'Vendor', v: 'Coolserve Engineers' }, { k: 'PO total', v: '₹1,42,760.00' }, { k: 'Paid so far', v: '₹42,828.00' }, { k: 'This payment', v: '₹99,932.00' }, { k: 'Vendor rating', v: '4.3 of 5' }, { k: 'Requester', v: 'Arjun Nair' }]
    };`,
});
