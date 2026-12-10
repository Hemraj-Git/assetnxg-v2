module.exports = ({ back }) => ({
  title: "Phone: new purchase request",
  header: back("PhoneHome.dc.html", "Marine Engineering", "New purchase request"),
  body: `    <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Title</span><input class="fld" placeholder="e.g. Two digital multimeters for the electrical lab"></label>
    <fieldset style="border: 0; margin: 0; padding: 0"><legend style="font-size: 13px; font-weight: 500; margin-bottom: 6px">What is it for?</legend>
      <div style="display: flex; gap: 6px"><label style="flex: 1; display: flex; gap: 8px; align-items: center; justify-content: center; min-height: 44px; border: 1.5px solid #1D4ED8; background: #F3F6FE; border-radius: 6px; font-weight: 500"><input type="radio" name="k" checked>Goods</label><label style="flex: 1; display: flex; gap: 8px; align-items: center; justify-content: center; min-height: 44px; border: 1px solid #DCE1E8; background: #fff; border-radius: 6px"><input type="radio" name="k">A service</label></div>
    </fieldset>
    <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Needed by</span><input class="fld" placeholder="DD-MM-YYYY"></label>
    <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Why it is needed</span><textarea class="fld" rows="2"></textarea></label>
    <div style="display: flex; align-items: center"><span style="font-size: 13px; font-weight: 600; flex: 1">Items</span><span style="font-size: 12.5px; color: #475569">Estimate <b class="mono" style="color: #0F172A">₹9,600.00</b></span></div>
    <section class="card" style="padding: 10px 12px; display: flex; flex-direction: column; gap: 8px">
      <div style="display: flex; align-items: center"><span class="lbl" style="flex: 1">ITEM 1</span><a href="#" style="font-size: 13px; color: #B91C1C">Remove</a></div>
      <input class="fld" aria-label="What is needed" value="Safety goggles, anti-fog">
      <input class="fld" aria-label="Specification" value="EN166, clear lens">
      <div style="display: grid; grid-template-columns: 1.3fr 0.8fr 0.9fr; gap: 6px"><select class="fld" aria-label="Asset or consumable"><option>Consumable</option><option>Asset</option></select><input class="fld mono" aria-label="Quantity" value="40"><input class="fld" aria-label="Unit" value="Nos"></div>
      <label style="display: flex; align-items: center; gap: 8px; font-size: 13px"><span style="white-space: nowrap">Est. cost each</span><input class="fld mono" value="240.00" style="text-align: right"></label>
    </section>
    <button class="pb" style="flex: none; border-style: dashed">+ Add item</button>
    <label style="display: flex; gap: 10px; align-items: flex-start; font-size: 13px"><input type="checkbox" style="margin-top: 3px"><span><b style="font-weight: 600">Urgent</b><br><span style="color: #475569">Asks why (a critical item, or asked for by the Dean or Director) and what happens if it isn't bought now.</span></span></label>`,
  footer: `  <div style="background: #fff; border-top: 1px solid #DCE1E8; padding: 10px 12px 14px; display: flex; gap: 8px">
    <button class="pb">Save draft</button>
    <button class="pb" style="background: #1D4ED8; border-color: #1D4ED8; color: #fff; flex: 1.4">Send for approval</button>
  </div>`,
});
