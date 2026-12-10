module.exports = (p) => ({
  title: "Add received goods to the inventory",
  h: 1180,
  nav: "Purchases",
  badge: 4,
  crumb: '<a href="OrdersList.dc.html">Orders</a> › <a href="MarkReceived.dc.html" class="mono">PO-2026-0007</a> › Add to the inventory',
  initials: "MT",
  user: "M. Thomas",
  role: "Procurement Executive",
  body: `    <div style="padding: 20px 28px 48px; display: flex; flex-direction: column; gap: 16px; max-width: 1320px; box-sizing: border-box; width: 100%">
      <a href="MarkReceived.dc.html" style="font-size: 13px; display: inline-flex; align-items: center; gap: 6px"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>Back to REQ-2026-0010</a>
      <div>
        <h1 style="margin: 0; font-size: 24px; line-height: 32px; font-weight: 600">Add to the inventory</h1>
        <div style="color: #475569; font-size: 13.5px">GRN-2026-0008, marked received 21-12-2026 · only accepted goods go in · then you issue them to Dr. L. Mathew</div>
      </div>
      <div style="display: flex; flex-wrap: wrap; gap: 18px; align-items: flex-start">
        <nav aria-label="Items" style="flex: 1 1 260px; display: flex; flex-direction: column; gap: 8px">
          <sc-for list="{{ steps }}" as="s" hint-placeholder-count="3">
            <div style="border: 1px solid {{ s.line }}; background: {{ s.bg }}; border-radius: 8px; padding: 10px 12px; display: flex; gap: 10px">
              <div style="width: 22px; height: 22px; border-radius: 11px; flex: none; display: flex; align-items: center; justify-content: center; background: {{ s.dotBg }}; color: {{ s.dotInk }}; font-size: 11px; font-weight: 600">{{ s.mark }}</div>
              <div style="min-width: 0"><div style="font-weight: 500; font-size: 13.5px">{{ s.title }}</div><div style="font-size: 12.5px; color: #475569">{{ s.sub }}</div></div>
            </div>
          </sc-for>
        </nav>
        <section class="card" style="flex: 999 1 560px; min-width: 0; padding: 18px 20px; display: flex; flex-direction: column; gap: 14px">
          <div style="display: flex; flex-wrap: wrap; gap: 10px; align-items: baseline"><span class="lbl">ITEM 2 OF 2</span><h2 style="margin: 0; font-size: 17px; font-weight: 600">Caster wheel set</h2><span style="font-size: 13px; color: #475569">30 accepted · consumable · ₹380.00 each</span><button class="btn" style="margin-left: auto; height: 30px; font-size: 13px">Same as the previous item</button></div>
          <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 16px">
            <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Category</span><select class="fld"><option>Furniture</option></select><a href="#" style="font-size: 12.5px">+ Add a category</a></label>
            <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Sub-category</span><select class="fld"><option>Furniture spares</option></select><a href="#" style="font-size: 12.5px">+ Add a sub-category</a></label>
          </div>
          <fieldset style="border: 0; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px">
            <legend style="font-size: 13px; font-weight: 500; margin-bottom: 8px">Inventory item</legend>
            <label style="display: flex; gap: 10px; align-items: center; border: 1px solid #DCE1E8; border-radius: 6px; padding: 10px 12px"><input type="radio" name="inv"><span style="flex: 1">INV-0027 · Caster wheel, 50 mm</span><span style="font-size: 12.5px; color: #5F6B7E">4 in stock</span></label>
            <div style="display: flex; flex-direction: column; gap: 10px; border: 1.5px solid #1D4ED8; background: #F3F6FE; border-radius: 6px; padding: 10px 12px"><label style="display: flex; gap: 10px; align-items: center; font-weight: 500"><input type="radio" name="inv" checked>A new inventory item</label>
              <span style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; padding-left: 24px">
                <label style="display: flex; flex-direction: column; gap: 5px; grid-column: span 2"><span style="font-size: 13px; font-weight: 500">Name in the inventory</span><input class="fld" value="Caster wheel set, lab stool"></label>
                <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Wheel size (mm) <span style="color: #5F6B7E; font-weight: 400">sub-category field</span></span><input class="fld" value="60"></label>
                <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Material</span><input class="fld" value="Nylon"></label>
              </span></div>
          </fieldset>
          <div style="display: flex; justify-content: space-between; font-size: 13.5px; background: #F6F7F9; border-radius: 6px; padding: 10px 12px"><span>Stock after this</span><b class="mono" style="font-weight: 600">0 → 30</b></div>
          <div style="display: flex; flex-wrap: wrap; gap: 8px; border-top: 1px solid #EEF1F5; padding-top: 12px">
            <button class="btn">Back</button>
            <button class="btn" title="Leave this item waiting; add it later">Later</button>
            <button class="btn btn-p" style="margin-left: auto">Next: review</button>
          </div>
        </section>
      </div>
      <div style="font-size: 12.5px; color: #5F6B7E">New categories and sub-categories also appear on the Categories page. A line the request already keeps in an item (an earlier delivery) always goes into that item; it can't be changed here.</div>
    </div>`,
  vals: `    const s = (title, sub, k) => ({ title, sub, mark: k === 'd' ? '✓' : k === 'n' ? '2' : '3', dotBg: k === 'd' ? '#E7F4EB' : k === 'n' ? '#1D4ED8' : '#EEF1F5', dotInk: k === 'd' ? '#14532D' : k === 'n' ? '#FFFFFF' : '#475569', line: k === 'n' ? '#1D4ED8' : '#DCE1E8', bg: k === 'n' ? '#F3F6FE' : '#FFFFFF' });
    return {
      steps: [
        s('Lab stool, height adjustable · 10', 'Goes into INV-0031, the item this request already uses · 0 → 10', 'd'),
        s('Caster wheel set · 30', 'Choose where it goes', 'n'),
        s('Review and add', 'Everything once more, then Add to the inventory', 'l')
      ]
    };`,
});
