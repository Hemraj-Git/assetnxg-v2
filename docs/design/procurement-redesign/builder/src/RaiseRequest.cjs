module.exports = (p) => ({
  title: "New purchase request",
  h: 1300,
  nav: "Purchases",
  badge: 0,
  hide: ["Payments", "Reports", "ASSETS", "Assets", "Spares &amp; inventory"],
  crumb: '<a href="Purchases.dc.html">Purchases</a> › New purchase request',
  initials: "AN",
  user: "Arjun Nair",
  role: "Faculty · Marine Engineering",
  body: `    <div style="padding: 20px 28px 48px; display: flex; flex-direction: column; gap: 16px; max-width: 1320px; box-sizing: border-box; width: 100%">
      <div><h1 style="margin: 0; font-size: 24px; line-height: 32px; font-weight: 600">New purchase request</h1><div style="color: #475569; font-size: 13.5px">For Marine Engineering. Save a draft any time; nothing moves until you send it for approval.</div></div>
      <div style="display: flex; flex-wrap: wrap; gap: 18px; align-items: flex-start">
        <form style="flex: 999 1 560px; min-width: 0; display: flex; flex-direction: column; gap: 14px">
          <section class="card" style="padding: 16px 18px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px 16px">
            <label style="display: flex; flex-direction: column; gap: 5px; grid-column: span 2"><span style="font-size: 13px; font-weight: 500">Title</span><input class="fld" placeholder="e.g. Two digital multimeters for the electrical lab" value="Split ACs for the Marine Engineering lab"></label>
            <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Needed by</span><input class="fld" value="15-12-2026"></label>
            <fieldset style="border: 0; padding: 0; margin: 0; grid-column: span 3; display: flex; flex-direction: column; gap: 6px"><legend style="font-size: 13px; font-weight: 500; margin-bottom: 6px">What is it for?</legend>
              <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px">
                <label style="display: flex; gap: 10px; border: 1.5px solid #1D4ED8; background: #F3F6FE; border-radius: 8px; padding: 10px 12px"><input type="radio" name="kind" checked><span><b style="font-weight: 600">Goods</b><br><span style="font-size: 12.5px; color: #475569">Things to receive: assets (an AC, a table) or consumables (toner, diesel)</span></span></label>
                <label style="display: flex; gap: 10px; border: 1px solid #DCE1E8; border-radius: 8px; padding: 10px 12px"><input type="radio" name="kind"><span><b style="font-weight: 600">A service</b><br><span style="font-size: 12.5px; color: #475569">Work done by a vendor, e.g. painting or servicing. You check it when it's done.</span></span></label>
              </div>
            </fieldset>
            <label style="display: flex; flex-direction: column; gap: 5px; grid-column: span 3"><span style="font-size: 13px; font-weight: 500">Why it is needed</span><textarea class="fld" rows="2" placeholder="Lab is at 34 °C in the afternoon; the new batch starts in January."></textarea></label>
          </section>

          <section class="card" style="padding: 16px 18px; display: flex; flex-direction: column; gap: 10px">
            <h2 style="margin: 0; font-size: 15px; font-weight: 600">Items</h2>
            <div style="display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 2fr) 130px 70px 80px 120px 34px; gap: 8px; font-size: 12px; color: #5F6B7E"><span>What is needed</span><span>Specification</span><span>Asset or consumable</span><span>Qty</span><span>Unit</span><span>Est. cost each</span><span></span></div>
            <sc-for list="{{ items }}" as="i" hint-placeholder-count="3">
              <div style="display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 2fr) 130px 70px 80px 120px 34px; gap: 8px; align-items: center">
                <input class="fld" aria-label="What is needed" value="{{ i.what }}">
                <input class="fld" aria-label="Specification" value="{{ i.spec }}">
                <select class="fld" aria-label="Asset or consumable" value="{{ i.type }}"><option>Asset</option><option>Consumable</option></select>
                <input class="fld mono" aria-label="Quantity" value="{{ i.qty }}" style="text-align: right">
                <input class="fld" aria-label="Unit" value="{{ i.unit }}">
                <input class="fld mono" aria-label="Estimated cost each" value="{{ i.cost }}" style="text-align: right">
                <button type="button" class="btn" aria-label="Remove item" style="width: 34px; height: 34px; padding: 0; justify-content: center; border-color: #DCE1E8; color: #5F6B7E">×</button>
              </div>
            </sc-for>
            <div style="display: flex; align-items: center; gap: 12px"><button type="button" class="btn" style="height: 32px; font-size: 13px">+ Add item</button><span style="margin-left: auto; font-size: 13.5px">Estimate <b class="mono" style="font-weight: 600">₹1,13,000.00</b></span></div>
            <div style="font-size: 12.5px; color: #5F6B7E">Asset: installed and tracked; you register each one when you get it. Consumable: used up. Consumables and services take up to 2 decimals (150.5 L); assets are whole units.</div>
          </section>

          <section class="card" style="padding: 16px 18px; display: flex; flex-direction: column; gap: 10px">
            <label style="display: flex; gap: 10px; align-items: flex-start"><input type="checkbox" checked style="margin-top: 3px"><span><b style="font-weight: 600">Urgent</b><br><span style="font-size: 12.5px; color: #475569">Still goes to the HOD first; then the Procurement Manager picks the vendor, without a quotation round. Aim: closed within 48 hours.</span></span></label>
            <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 16px; padding-left: 26px">
              <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Why is it urgent?</span><select class="fld"><option>A critical item</option><option>Asked for by the Dean or Director</option></select></label>
              <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">What happens if it isn't bought now?</span><input class="fld" placeholder="e.g. Practicals for 60 cadets stop"></label>
            </div>
          </section>

        </form>

        <aside style="flex: 1 1 300px; position: sticky; top: 16px; display: flex; flex-direction: column; gap: 12px">
          <section class="card" style="padding: 16px; display: flex; flex-direction: column; gap: 10px">
            <h2 style="margin: 0; font-size: 14px; font-weight: 600">What happens next</h2>
            <sc-for list="{{ route }}" as="r" hint-placeholder-count="5">
              <div style="display: flex; gap: 10px; font-size: 13px"><span style="width: 20px; height: 20px; border-radius: 10px; background: #EEF1F5; color: #475569; font-size: 11px; font-weight: 600; display: flex; align-items: center; justify-content: center; flex: none">{{ r.n }}</span><span><b style="font-weight: 500">{{ r.who }}</b> <span style="color: #475569">{{ r.what }}</span></span></div>
            </sc-for>
            <div style="font-size: 12px; color: #5F6B7E; border-top: 1px solid #EEF1F5; padding-top: 8px">From Who approves what, for an urgent request of about ₹1,13,000. You head your department? It goes to the head above.</div>
            <button type="button" class="btn btn-p" style="justify-content: center">Send for approval</button>
            <button type="button" class="btn" style="justify-content: center">Save draft</button>
          </section>
        </aside>
      </div>
    </div>`,
  vals: `    return {
      items: [
        { what: 'Split AC 1.5 Ton', spec: '5-star, inverter, copper coil', type: 'Asset', qty: '4', unit: 'Nos', cost: '25,000.00' },
        { what: 'Copper piping and installation kit', spec: '3 m per unit', type: 'Consumable', qty: '4', unit: 'Set', cost: '2,500.00' },
        { what: 'Wall stabiliser', spec: '4 kVA', type: 'Consumable', qty: '1', unit: 'Nos', cost: '3,000.00' }
      ],
      route: [
        { n: '1', who: 'Dr. S. Iyer, HOD', what: 'approves the need' },
        { n: '2', who: 'R. Pillai, Procurement Manager', what: 'chooses the vendor (urgent: no quotation round)' },
        { n: '3', who: 'Dean', what: 'approves' },
        { n: '4', who: 'Director', what: 'also approves, above ₹1,00,000' },
        { n: '5', who: 'Manager → Accounts', what: 'purchase order, then the vendor' }
      ]
    };`,
});
