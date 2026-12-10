module.exports = (p) => ({
  title: "Write the purchase order",
  h: 1500,
  nav: "Purchases",
  badge: 7,
  crumb: '<a href="Purchases.dc.html">Purchases</a> › <a href="Main.dc.html" class="mono">REQ-2026-0014</a> › Write the purchase order',
  initials: "RP",
  user: "R. Pillai",
  role: "Procurement Manager",
  body: `    <div style="padding: 20px 28px 48px; display: flex; flex-direction: column; gap: 16px; max-width: 1320px; box-sizing: border-box; width: 100%">
      <a href="Main.dc.html" style="font-size: 13px; display: inline-flex; align-items: center; gap: 6px"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>Back to REQ-2026-0014</a>
      <div>
        <h1 style="margin: 0; font-size: 24px; line-height: 32px; font-weight: 600">Write the purchase order</h1>
        <div style="color: #475569; font-size: 13.5px">Coolserve Engineers · approved by the Director on 09-12-2026 · the PO number is given when you send it to Accounts</div>
      </div>
      <div style="display: flex; flex-wrap: wrap; gap: 18px; align-items: flex-start">
        <div style="flex: 999 1 560px; min-width: 0; display: flex; flex-direction: column; gap: 14px">

          <section class="card" style="padding: 16px 18px; display: flex; flex-direction: column; gap: 10px">
            <h2 style="margin: 0; font-size: 15px; font-weight: 600">1 · Items <span style="font-weight: 400; color: #5F6B7E; font-size: 13px">from the selected quotation QT-2026-0031</span></h2>
            <sc-for list="{{ items }}" as="i" hint-placeholder-count="3">
              <div style="display: flex; gap: 12px; font-size: 13.5px; padding: 6px 0; border-top: 1px solid #EEF1F5"><span style="flex: 1">{{ i.name }}</span><span class="mono" style="width: 60px; text-align: right">{{ i.qty }}</span><span class="mono" style="width: 130px; text-align: right">{{ i.total }}</span></div>
            </sc-for>
            <div style="display: flex; gap: 12px; font-weight: 600; padding-top: 6px; border-top: 1px solid #DCE1E8"><span style="flex: 1">Total with tax</span><span class="mono">₹1,42,760.00</span></div>
          </section>

          <section class="card" style="padding: 16px 18px; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 16px">
            <h2 style="margin: 0; font-size: 15px; font-weight: 600; grid-column: span 2">2 · Delivery</h2>
            <label style="display: flex; flex-direction: column; gap: 5px; grid-column: span 2"><span style="font-size: 13px; font-weight: 500">Deliver to</span><input class="fld" value="Marine Engineering block, ground floor lab · [Client address]"></label>
            <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Deliver by</span><input class="fld" value="20-12-2026"><span style="font-size: 12px; color: #5F6B7E">The vendor quoted 10 days</span></label>
            <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">How it's delivered</span><select class="fld"><option>The vendor delivers and installs</option><option>The vendor delivers</option><option>We collect</option></select></label>
          </section>

          <section class="card" style="padding: 16px 18px; display: flex; flex-direction: column; gap: 12px">
            <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 10px"><h2 style="margin: 0; font-size: 15px; font-weight: 600">3 · How it is paid</h2><label style="margin-left: auto; display: flex; align-items: center; gap: 8px; font-size: 13px">Start from a plan<select class="fld" style="width: 270px"><option>30% advance, 70% after receipt</option><option>100% after receipt</option><option>50% on delivery, 50% after 30 days</option></select></label></div>
            <div style="display: grid; grid-template-columns: 34px minmax(0, 2.2fr) 110px 90px minmax(0, 1fr) 34px; gap: 8px; font-size: 12px; color: #5F6B7E"><span>Part</span><span>When it's due</span><span>Pay within</span><span>Share</span><span style="text-align: right">Amount</span><span></span></div>
            <sc-for list="{{ parts }}" as="r" hint-placeholder-count="2">
              <div style="display: grid; grid-template-columns: 34px minmax(0, 2.2fr) 110px 90px minmax(0, 1fr) 34px; gap: 8px; align-items: center">
                <span style="font-weight: 600; text-align: center">{{ r.n }}</span>
                <select class="fld" aria-label="When it's due" value="{{ r.when }}" onChange="{{ r.setWhen }}"><option>In advance</option><option>On dispatch</option><option>On delivery</option><option>After everything is received</option><option>On a date</option></select>
                <label style="display: flex; align-items: center; gap: 6px; font-size: 13px"><input class="fld" aria-label="Days" value="{{ r.days }}" onChange="{{ r.setDays }}" style="width: 56px; text-align: right">days</label>
                <label style="display: flex; align-items: center; gap: 4px; font-size: 13px"><input class="fld mono" aria-label="Share in percent" value="{{ r.pct }}" onChange="{{ r.setPct }}" style="width: 60px; text-align: right">%</label>
                <span class="mono" style="text-align: right; font-size: 13.5px">{{ r.amt }}</span>
                <button class="btn" aria-label="Remove this part" onClick="{{ r.remove }}" style="width: 34px; height: 34px; padding: 0; justify-content: center; border-color: #DCE1E8; color: #5F6B7E">×</button>
              </div>
            </sc-for>
            <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 12px">
              <button class="btn" onClick="{{ addPart }}" style="height: 32px; font-size: 13px">+ Add a part</button>
              <div style="flex: 1 1 200px; height: 8px; border-radius: 4px; background: #EEF1F5; overflow: hidden"><div style="height: 8px; width: {{ barW }}; background: {{ barC }}"></div></div>
              <span style="font-size: 13px; font-weight: 600; color: {{ sumInk }}">{{ sumText }}</span>
            </div>
            <div style="background: #F6F7F9; border: 1px solid #DCE1E8; border-radius: 6px; padding: 10px 12px; font-size: 13px"><div class="lbl" style="margin-bottom: 2px">Payment terms, as printed on the PO (written from the parts)</div>{{ terms }}</div>
            <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Other payment notes <span style="font-weight: 400; color: #5F6B7E">(optional)</span></span><input class="fld" placeholder="e.g. Pay against the original invoice"></label>
            <div style="font-size: 12.5px; color: #5F6B7E">The vendor quoted “30% advance, balance within 30 days”. Payment mode: NEFT.</div>
          </section>

          <section class="card" style="padding: 16px 18px; display: flex; flex-direction: column; gap: 8px">
            <h2 style="margin: 0 0 4px; font-size: 15px; font-weight: 600">4 · Documents the vendor must send</h2>
            <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; font-size: 13.5px">
              <label style="display: flex; gap: 8px; align-items: center"><input type="checkbox" checked>Warranty card</label>
              <label style="display: flex; gap: 8px; align-items: center"><input type="checkbox" checked>User manual</label>
              <label style="display: flex; gap: 8px; align-items: center"><input type="checkbox" checked>Installation report</label>
              <label style="display: flex; gap: 8px; align-items: center"><input type="checkbox">Test certificate</label>
            </div>
            <div style="font-size: 12.5px; color: #5F6B7E">The request completes only when each ticked document is received (or you waive it, with a reason).</div>
          </section>

          <section class="card" style="padding: 16px 18px; display: flex; flex-direction: column; gap: 4px">
            <h2 style="margin: 0 0 6px; font-size: 15px; font-weight: 600">5 · Terms</h2>
            <div style="display: flex; gap: 10px; padding: 8px 0; border-top: 1px solid #EEF1F5; font-size: 13.5px"><span style="flex: 1"><b style="font-weight: 500">Delivery terms</b> · Standard delivery (free to the campus, unloading by the vendor)</span><a href="#">Change</a></div>
            <div style="display: flex; gap: 10px; padding: 8px 0; border-top: 1px solid #EEF1F5; font-size: 13.5px"><span style="flex: 1"><b style="font-weight: 500">Terms and conditions</b> · Standard, 9 clauses</span><a href="#">Change</a></div>
          </section>
        </div>

        <aside style="flex: 1 1 300px; position: sticky; top: 16px; display: flex; flex-direction: column; gap: 12px">
          <section class="card" style="padding: 16px; display: flex; flex-direction: column; gap: 10px">
            <h2 style="margin: 0; font-size: 14px; font-weight: 600">Before it goes to Accounts</h2>
            <div style="display: flex; gap: 8px; font-size: 13px; align-items: center">${p.check()}Items and prices from the quotation</div>
            <div style="display: flex; gap: 8px; font-size: 13px; align-items: center">${p.check()}Delivery address and date</div>
            <div style="display: flex; gap: 8px; font-size: 13px; align-items: center; color: {{ sumInk }}"><sc-if value="{{ ok }}" hint-placeholder-val="{{ true }}">${p.check()}</sc-if><sc-if value="{{ notOk }}" hint-placeholder-val="{{ false }}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#B45309" stroke-width="2" aria-hidden="true"><path d="M12 9v4M12 17h.01"/><circle cx="12" cy="12" r="9"/></svg></sc-if>Payment parts: {{ sumShort }}</div>
            <div style="display: flex; gap: 8px; font-size: 13px; align-items: center">${p.check()}3 documents asked for</div>
            <div style="border-top: 1px solid #EEF1F5; padding-top: 10px; display: flex; justify-content: space-between; font-weight: 600"><span>PO total</span><span class="mono">₹1,42,760.00</span></div>
            <button class="btn btn-p" style="justify-content: center; opacity: {{ sendOpacity }}">Send to Accounts for approval</button>
            <div style="display: flex; gap: 8px"><button class="btn" style="flex: 1; justify-content: center">Save the draft</button><a class="btn" href="#" style="flex: 1; justify-content: center; text-decoration: none">Preview PDF</a></div>
            <div style="font-size: 12px; color: #5F6B7E">Accounts approves the PO with its payment parts; after that the parts can't change. Until then the PDF says “Draft, not approved”.</div>
          </section>
        </aside>
      </div>
    </div>`,
  vals: `    const TOTAL = 142760;
    const inr = (n) => { const [i, d] = n.toFixed(2).split('.'); const l3 = i.slice(-3), rest = i.slice(0, -3); return '₹' + (rest ? rest.replace(/\\B(?=(\\d{2})+(?!\\d))/g, ',') + ',' + l3 : l3) + '.' + d; };
    const parts = (this.state && this.state.parts) || [{ when: 'In advance', days: '', pct: '30' }, { when: 'After everything is received', days: '30', pct: '70' }];
    const set = (i, k) => (e) => { const next = parts.map((x, j) => j === i ? { ...x, [k]: e.target.value } : x); this.setState({ parts: next }); };
    const sum = parts.reduce((a, x) => a + (parseFloat(x.pct) || 0), 0);
    const ok = Math.abs(sum - 100) < 0.001;
    const phrase = (x) => x.pct + '% ' + ({ 'In advance': 'in advance', 'On dispatch': 'on dispatch', 'On delivery': 'on delivery', 'After everything is received': 'after receipt of the goods', 'On a date': 'on the agreed date' })[x.when] + (x.days ? ', within ' + x.days + ' days' : '');
    return {
      items: [
        { name: 'Split AC 1.5 Ton, 5-star, inverter', qty: '4', total: '₹1,35,680.00' },
        { name: 'Copper piping and installation kit', qty: '4', total: '₹5,900.00' },
        { name: 'Wall stabiliser 4 kVA', qty: '1', total: '₹1,180.00' }
      ],
      parts: parts.map((x, i) => ({ ...x, n: String(i + 1), amt: inr(TOTAL * (parseFloat(x.pct) || 0) / 100), setWhen: set(i, 'when'), setDays: set(i, 'days'), setPct: set(i, 'pct'), remove: () => this.setState({ parts: parts.filter((_, j) => j !== i) }) })),
      addPart: () => this.setState({ parts: parts.concat([{ when: 'On delivery', days: '', pct: String(Math.max(0, 100 - sum)) }]) }),
      barW: Math.min(100, sum) + '%',
      barC: ok ? '#15803D' : sum > 100 ? '#B91C1C' : '#B45309',
      sumInk: ok ? '#14532D' : '#7C2D12',
      sumText: ok ? 'Adds up to 100%' : sum > 100 ? 'Adds up to ' + sum + '%: ' + (sum - 100) + '% too much' : 'Adds up to ' + sum + '%: ' + (100 - sum) + '% still to place',
      sumShort: ok ? '100%' : sum + '%, must be 100%',
      ok, notOk: !ok,
      sendOpacity: ok ? '1' : '.45',
      terms: parts.map(phrase).join('; ') + '.'
    };`,
});
