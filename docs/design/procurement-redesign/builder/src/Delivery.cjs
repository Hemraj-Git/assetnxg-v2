module.exports = (p) => ({
  title: "Purchase file: delivered, stock and issue",
  h: 1640,
  nav: "Purchases",
  badge: 4,
  crumb: '<a href="Purchases.dc.html">Purchases</a> › <span class="mono" style="color: #0F172A">REQ-2026-0014</span>',
  initials: "MT",
  user: "M. Thomas",
  role: "Procurement Executive",
  body: `    <div style="padding: 24px 28px 48px; display: flex; flex-direction: column; gap: 18px; max-width: 1320px; box-sizing: border-box; width: 100%">
      <div style="display: flex; flex-direction: column; gap: 6px">
        <div style="display: flex; flex-wrap: wrap; gap: 8px; align-items: center">
          <span class="mono" style="font-size: 13px; color: #475569">REQ-2026-0014</span>
          <span class="mono" style="font-size: 13px; color: #475569">· PO-2026-0009</span>
          <span style="font-size: 12px; border: 1px solid #DCE1E8; border-radius: 4px; padding: 0 6px; color: #334155">Goods</span>
          <span style="font-size: 12px; background: #EAF0FE; color: #1E3A8A; border-radius: 4px; padding: 0 6px; display: inline-flex; gap: 4px; align-items: center">${p.clock("#1E3A8A", 12)}Received · to issue</span>
        </div>
        <h1 style="margin: 0; font-size: 24px; line-height: 32px; font-weight: 600; letter-spacing: -.01em">Split ACs for the Marine Engineering lab, and 2 more items</h1>
        <div style="color: #475569; font-size: 13.5px">Marine Engineering · Raised by Arjun Nair · Coolserve Engineers · <b style="color: #0F172A">₹1,42,760.00</b> with tax</div>
      </div>
${p.journey}
      <section aria-label="Next step" class="card" style="border: 1.5px solid #1D4ED8; overflow: hidden">
        <div style="background: #EAF0FE; padding: 10px 18px; display: flex; flex-wrap: wrap; gap: 10px; align-items: center">
          <span style="font-weight: 600; color: #1E3A8A">Your turn: issue the goods to Arjun Nair</span>
          <span style="font-size: 12.5px; color: #1E3A8A">Everything received is in the inventory</span>
        </div>
        <div style="padding: 12px 18px 16px; display: flex; flex-direction: column; gap: 12px">
          <div style="overflow-x: auto">
            <table style="width: 100%; border-collapse: collapse; font-size: 13.5px; min-width: 700px">
              <thead><tr style="text-align: left; color: #5F6B7E; font-size: 12px"><th style="padding: 6px 8px">Item</th><th style="padding: 6px 8px">Kept in the inventory as</th><th style="padding: 6px 8px; text-align: right">In stock</th><th style="padding: 6px 8px; text-align: right">Issued</th><th style="padding: 6px 8px; width: 120px">Issue now</th></tr></thead>
              <tbody>
                <sc-for list="{{ issue }}" as="i" hint-placeholder-count="3">
                  <tr style="border-top: 1px solid #E6EAF0">
                    <td style="padding: 8px"><div style="font-weight: 500">{{ i.name }}</div><div style="font-size: 12px; color: #5F6B7E">{{ i.kind }}</div></td>
                    <td style="padding: 8px"><span class="mono" style="font-size: 12.5px">{{ i.inv }}</span> {{ i.invName }}</td>
                    <td class="mono" style="padding: 8px; text-align: right">{{ i.stock }}</td>
                    <td class="mono" style="padding: 8px; text-align: right">{{ i.issued }}</td>
                    <td style="padding: 8px"><input class="fld" aria-label="Issue now" value="{{ i.now }}" style="text-align: right"></td>
                  </tr>
                </sc-for>
              </tbody>
            </table>
          </div>
          <div style="display: flex; flex-wrap: wrap; gap: 12px; align-items: center">
            <div style="flex: 1 1 360px; font-size: 13px; color: #475569">The 4 ACs then wait for Arjun Nair to register them as assets (room, serial number, installation date).</div>
            <button class="btn btn-p">Issue to Arjun Nair</button>
          </div>
        </div>
      </section>

      <div style="display: flex; flex-wrap: wrap; gap: 18px; align-items: flex-start">
        <div style="flex: 999 1 560px; min-width: 0; display: flex; flex-direction: column; gap: 10px">
${p.folded}
          <section class="card" style="padding: 16px 18px; display: flex; flex-direction: column; gap: 10px">
            <div style="display: flex; align-items: center; gap: 10px"><h2 style="margin: 0; font-size: 15px; font-weight: 600">Delivery and inventory</h2><a href="#" style="margin-left: auto; font-size: 13px">Record another delivery</a></div>
            <sc-for list="{{ recv }}" as="r" hint-placeholder-count="4">
              <div style="display: flex; gap: 12px; padding: 8px 0; border-top: 1px solid #EEF1F5">
                <div style="width: 22px; height: 22px; border-radius: 11px; flex: none; display: flex; align-items: center; justify-content: center; background: {{ r.dotBg }}; color: {{ r.dotInk }}; font-size: 11px; font-weight: 600">{{ r.mark }}</div>
                <div style="flex: 1; min-width: 0"><div style="font-weight: 500">{{ r.step }}</div><div style="font-size: 12.5px; color: #5F6B7E">{{ r.note }}</div></div>
                <div style="font-size: 12.5px; color: #475569; white-space: nowrap">{{ r.when }}</div>
              </div>
            </sc-for>
          </section>
          <section class="card" style="padding: 16px 18px; display: flex; flex-direction: column; gap: 8px">
            <div style="display: flex; align-items: center; gap: 10px"><h2 style="margin: 0; font-size: 15px; font-weight: 600">Documents from the vendor</h2><span style="font-size: 12.5px; color: #5F6B7E">2 of 3 received · the request completes when all are in</span></div>
            <sc-for list="{{ docs }}" as="d" hint-placeholder-count="3">
              <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 8px 0; border-top: 1px solid #EEF1F5">
                <sc-if value="{{ d.got }}" hint-placeholder-val="{{ true }}">${p.check()}</sc-if>
                <sc-if value="{{ d.wait }}" hint-placeholder-val="{{ false }}">${p.clock("#B45309")}</sc-if>
                <div style="flex: 1 1 200px; font-weight: 500">{{ d.name }}</div>
                <div style="font-size: 12.5px; color: #5F6B7E">{{ d.note }}</div>
                <sc-if value="{{ d.wait }}" hint-placeholder-val="{{ false }}"><div style="display: flex; gap: 8px"><button class="btn" style="height: 30px; font-size: 13px">Mark received</button><button class="btn" style="height: 30px; font-size: 13px; border-color: #DCE1E8; color: #475569" title="Only the Procurement Manager can waive">Waive…</button></div></sc-if>
              </div>
            </sc-for>
          </section>
          <section class="card" style="padding: 16px 18px; display: flex; flex-direction: column; gap: 8px">
            <div style="display: flex; align-items: center; gap: 10px"><h2 style="margin: 0; font-size: 15px; font-weight: 600">Payments</h2><span style="font-size: 12.5px; color: #5F6B7E">₹42,828.00 of ₹1,42,760.00 paid</span></div>
            <div style="height: 8px; border-radius: 4px; background: #EEF1F5; overflow: hidden; display: flex"><div style="width: 30%; background: #15803D"></div><div style="width: 70%; background: repeating-linear-gradient(135deg, #FCF1E3 0 6px, #F6DDBA 6px 12px)"></div></div>
            <sc-for list="{{ pays }}" as="y" hint-placeholder-count="2">
              <div style="display: flex; flex-wrap: wrap; gap: 10px; font-size: 13px; padding-top: 6px"><span style="font-weight: 500; flex: 1 1 260px">{{ y.part }}</span><span class="mono">{{ y.amt }}</span><span style="color: {{ y.ink }}; font-weight: 500; width: 230px">{{ y.state }}</span></div>
            </sc-for>
          </section>
${p.later}
        </div>
        <aside style="flex: 1 1 300px; display: flex; flex-direction: column; gap: 14px">
${p.facts()}
          <section class="card" style="padding: 14px 16px; display: flex; flex-direction: column; gap: 8px">
            <div style="display: flex; align-items: center"><h2 style="margin: 0; font-size: 14px; font-weight: 600">From the vendor</h2><a href="#" style="margin-left: auto; font-size: 13px">+ Update</a></div>
            <sc-for list="{{ vendor }}" as="v" hint-placeholder-count="3">
              <div style="font-size: 12.5px; line-height: 18px"><div>{{ v.what }}</div><div style="color: #5F6B7E">{{ v.when }}</div></div>
            </sc-for>
          </section>
${p.history}
        </aside>
      </div>
    </div>`,
  vals: `${p.JOURNEY_JS}
    const dot = (k) => k === 'd' ? { mark: '✓', dotBg: '#E7F4EB', dotInk: '#14532D' } : { mark: '4', dotBg: '#1D4ED8', dotInk: '#FFFFFF' };
    return {
      steps: [st('Request', 'HOD approved 21-11', 'd'), st('Quotations', 'Coolserve selected 02-12', 'd'), st('Approval', 'Director approved 09-12', 'd'), st('Order', 'Sent to the vendor 12-12', 'd'), st('Delivery', 'Received 18-12 · issue now', 'n'), st('Payment', '1 of 2 parts paid', 'l'), st('Done', 'When issued and documents in', 'l')],
      folded: [
        { title: 'Request', text: '3 items · approved by the HOD on 21-11-2026' },
        { title: 'Quotations', text: '3 received · Coolserve Engineers selected by the HOD' },
        { title: 'Approvals', text: 'Manager 03-12 · Dean 08-12 · Director 09-12-2026' },
        { title: 'Purchase order', text: 'PO-2026-0009 · approved by Accounts 11-12 · sent 12-12 · vendor ref CS/PO/882' }
      ],
      issue: [
        { name: 'Split AC 1.5 Ton, 5-star, inverter', kind: 'Asset · 4 ordered', inv: 'INV-0021', invName: 'Split AC 1.5 Ton (Coolserve)', stock: '4', issued: '0', now: '4' },
        { name: 'Copper piping and installation kit', kind: 'Consumable · 4 ordered', inv: 'INV-0008', invName: 'AC installation kit', stock: '9', issued: '0', now: '4' },
        { name: 'Wall stabiliser 4 kVA', kind: 'Consumable · 1 ordered', inv: 'INV-0015', invName: 'Stabiliser 4 kVA', stock: '2', issued: '0', now: '1' }
      ],
      recv: [
        Object.assign({ step: 'Delivery recorded: GRN-2026-0006', note: 'All accepted, none rejected · delivery note DN-5531 · 3 photos', when: '18-12-2026' }, dot('d')),
        Object.assign({ step: 'Marked received', note: 'Arjun Nair was told', when: '18-12-2026' }, dot('d')),
        Object.assign({ step: 'Added to the inventory', note: 'Each line into the item this request already uses (it can\\u2019t go into another)', when: '18-12-2026' }, dot('d')),
        Object.assign({ step: 'Issue to the requester', note: 'Now, above', when: '' }, dot('n'))
      ],
      docs: [
        { name: 'Warranty card', note: 'Received 18-12-2026 · Warranty.pdf', got: true, wait: false },
        { name: 'User manual', note: 'Received 18-12-2026 · Manual.pdf', got: true, wait: false },
        { name: 'Installation report', note: 'Vendor says by 22-12-2026', got: false, wait: true }
      ],
      pays: [
        { part: 'Part 1 · 30% in advance', amt: '₹42,828.00', state: 'Paid 14-12-2026 · PAY-2026-0011', ink: '#15803D' },
        { part: 'Part 2 · 70% within 30 days of receipt', amt: '₹99,932.00', state: 'Due · the Manager asks for it', ink: '#B45309' }
      ],
      later: [{ title: 'Vendor rating', text: 'Once the request completes: quality, price, delivery, support, documents, past orders.' }],
      facts: [{ k: 'PO', v: 'PO-2026-0009' }, { k: 'Vendor', v: 'Coolserve Engineers' }, { k: 'Deliver by', v: '20-12-2026' }, { k: 'Delivered', v: '18-12-2026' }, { k: 'Paid', v: '30%' }, { k: 'Requester', v: 'Arjun Nair' }],
      vendor: [{ what: 'Delivered (GRN-2026-0006)', when: '18-12-2026' }, { what: 'Dispatched, LR 44821', when: '16-12-2026' }, { what: 'Confirmed the order, ref CS/PO/882', when: '12-12-2026' }],
      history: [{ what: 'You added 3 lines to the inventory', when: '18-12-2026, 15:40' }, { what: 'You marked GRN-2026-0006 received', when: '18-12-2026, 15:31' }, { what: 'Accounts paid part 1 (₹42,828.00)', when: '14-12-2026, 11:02' }, { what: 'R. Pillai sent the PO to the vendor', when: '12-12-2026, 10:15' }]
    };`,
});
