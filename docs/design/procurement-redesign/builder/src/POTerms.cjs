module.exports = (p) => ({
  title: "Setup: PO terms",
  h: 1500,
  nav: "PO terms",
  badge: 0,
  setup: true,
  crumb: "Setup › PO terms",
  initials: "KV",
  user: "K. Varma",
  role: "Admin",
  body: `    <div style="padding: 24px 28px 48px; display: flex; flex-direction: column; gap: 16px; max-width: 1320px; box-sizing: border-box; width: 100%">
      <div><h1 style="margin: 0; font-size: 24px; line-height: 32px; font-weight: 600">PO terms</h1><div style="color: #475569; font-size: 13.5px">What a new purchase order starts from. The Procurement Manager can still change the text on each draft order; Admins change the lists.</div></div>
      <nav aria-label="On this page" style="display: flex; flex-wrap: wrap; gap: 6px"><a href="#d" class="btn" style="height: 30px; font-size: 13px; text-decoration: none">Your details</a><a href="#t" class="btn" style="height: 30px; font-size: 13px; text-decoration: none">Terms templates</a><a href="#p" class="btn" style="height: 30px; font-size: 13px; text-decoration: none">Payment plans</a><a href="#c" class="btn" style="height: 30px; font-size: 13px; text-decoration: none">What the vendor must provide</a></nav>

      <section id="d" class="card" style="padding: 16px 18px; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 16px">
        <h2 style="margin: 0; font-size: 15px; font-weight: 600; grid-column: span 2">Your details on the purchase order</h2>
        <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Address</span><textarea class="fld" rows="2" placeholder="[Client address]"></textarea></label>
        <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Invoice to</span><textarea class="fld" rows="2" placeholder="[Invoice address]"></textarea></label>
        <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">GST number</span><input class="fld" placeholder="[GSTIN]"></label>
        <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Phone for deliveries</span><input class="fld" placeholder="[Phone]"></label>
        <div style="grid-column: span 2; display: flex; justify-content: flex-end"><button class="btn btn-p">Save details</button></div>
      </section>

      <div id="t" style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px">
        <sc-for list="{{ groups }}" as="g" hint-placeholder-count="2">
          <section class="card" style="padding: 14px 16px; display: flex; flex-direction: column; gap: 6px">
            <div style="display: flex; align-items: center"><h2 style="margin: 0; font-size: 15px; font-weight: 600">{{ g.title }}</h2><button class="btn" style="margin-left: auto; height: 30px; font-size: 13px">+ Add</button></div>
            <sc-for list="{{ g.rows }}" as="r" hint-placeholder-count="2">
              <div style="display: flex; gap: 10px; align-items: center; border-top: 1px solid #EEF1F5; padding: 8px 0; font-size: 13.5px"><span style="flex: 1"><span style="font-weight: 500">{{ r.name }}</span><br><span style="font-size: 12.5px; color: #5F6B7E">{{ r.text }}</span></span><span style="font-size: 12px; font-weight: 500; color: {{ r.ink }}; background: {{ r.bg }}; border-radius: 4px; padding: 1px 6px">{{ r.tag }}</span><a href="#" style="font-size: 13px">Change</a></div>
            </sc-for>
          </section>
        </sc-for>
      </div>

      <section id="p" class="card" style="padding: 14px 16px; display: flex; flex-direction: column; gap: 6px">
        <div style="display: flex; align-items: center"><h2 style="margin: 0; font-size: 15px; font-weight: 600">Payment plans</h2><span style="font-size: 12.5px; color: #5F6B7E; margin-left: 10px">A PO's payment schedule starts from one; its Payment terms text is written from the parts</span><button class="btn" style="margin-left: auto; height: 30px; font-size: 13px">+ Add</button></div>
        <sc-for list="{{ plans }}" as="r" hint-placeholder-count="3">
          <div style="display: flex; gap: 10px; align-items: center; border-top: 1px solid #EEF1F5; padding: 8px 0; font-size: 13.5px"><span style="flex: 1"><span style="font-weight: 500">{{ r.name }}</span><br><span style="font-size: 12.5px; color: #5F6B7E">{{ r.text }}</span></span><span style="font-size: 12px; font-weight: 500; color: {{ r.ink }}; background: {{ r.bg }}; border-radius: 4px; padding: 1px 6px">{{ r.tag }}</span><a href="#" style="font-size: 13px">Change</a></div>
        </sc-for>
      </section>

      <section id="c" class="card" style="padding: 14px 16px; display: flex; flex-direction: column; gap: 8px">
        <div style="display: flex; align-items: center"><h2 style="margin: 0; font-size: 15px; font-weight: 600">What the vendor must provide</h2><span style="font-size: 12.5px; color: #5F6B7E; margin-left: 10px">Ticked on each PO; the request completes when each ticked one is received or marked not needed</span><button class="btn" style="margin-left: auto; height: 30px; font-size: 13px">+ Add</button></div>
        <div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px">
          <sc-for list="{{ checks }}" as="g" hint-placeholder-count="3">
            <div style="display: flex; flex-direction: column; gap: 4px"><div class="lbl" style="letter-spacing: .04em">{{ g.head }}</div>
              <sc-for list="{{ g.items }}" as="i" hint-placeholder-count="3"><div style="display: flex; gap: 8px; align-items: center; font-size: 13.5px; border-top: 1px solid #EEF1F5; padding: 6px 0"><span style="flex: 1">{{ i.name }}</span><span style="font-size: 11.5px; color: {{ i.ink }}">{{ i.tag }}</span></div></sc-for>
            </div>
          </sc-for>
        </div>
      </section>
    </div>`,
  vals: `    const R = (name, text, k) => ({ name, text, tag: k === 'def' ? 'Default' : k === 'off' ? 'Not used' : 'In use', ink: k === 'def' ? '#1E3A8A' : k === 'off' ? '#475569' : '#14532D', bg: k === 'def' ? '#EAF0FE' : k === 'off' ? '#EEF1F5' : '#E7F4EB' });
    const I = (name, k) => ({ name, tag: k === 'tick' ? 'Ticked on new POs' : k === 'off' ? 'Not used' : 'In use', ink: k === 'tick' ? '#1E3A8A' : '#5F6B7E' });
    return {
      groups: [
        { title: 'Delivery terms', rows: [R('Free to the campus', 'Delivered and unloaded at our store by the vendor, at their cost…', 'def'), R('Installed on site', 'Delivered, installed and demonstrated at the place named…', ''), R('Ex-works', 'Collected by us from the vendor…', 'off')] },
        { title: 'Terms and conditions', rows: [R('Standard, 9 clauses', 'Goods as per the quotation; rejection at our cost to the vendor; GST invoice in duplicate…', 'def'), R('Service contract', 'Work as per the scope; completion report signed by the requester…', '')] }
      ],
      plans: [R('30% advance, 70% after receipt', '30% in advance; 70% after receipt of the goods, within 30 days', 'def'), R('100% after receipt', '100% after receipt of the goods, within 30 days', ''), R('50% on delivery, 50% after 30 days', '50% on delivery; 50% on a date', '')],
      checks: [
        { head: 'DELIVERY REQUIREMENT', items: [I('Delivery note (challan)', 'tick'), I('Warranty card', 'tick'), I('User manual', ''), I('Installation report', '')] },
        { head: 'INVOICE REQUIREMENT', items: [I('GST invoice in duplicate', 'tick'), I('E-way bill copy', '')] },
        { head: 'SERVICE REQUIREMENT', items: [I('Work completion report', 'tick'), I('Test certificate', ''), I('Old parts returned', 'off')] }
      ]
    };`,
});
