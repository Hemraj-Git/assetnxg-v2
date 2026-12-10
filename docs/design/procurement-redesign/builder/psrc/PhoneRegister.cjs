module.exports = ({ back }) => ({
  title: "Phone: register an asset you received",
  header: back("PhoneRequests.dc.html", "REQ-2026-0014 · unit 1 of 4", "Register: Split AC 1.5 Ton"),
  body: `    <div style="font-size: 13px; color: #475569">Issued to you on 19-12-2026. Say where it is; it becomes an asset with the order's documents and warranty.</div>
    <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Name</span><input class="fld" value="Split AC 1.5 Ton, Marine Engg. lab"></label>
    <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Building or block</span><select class="fld"><option>Engineering Block</option></select></label>
    <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Room or area</span><select class="fld"><option>EB-G04 Marine Engg. Lab</option></select></label>
    <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Serial number</span><input class="fld" value="CS15-88213-A"></label>
    <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Installed on</span><input class="fld" value="20-12-2026"></label>
    <div class="lbl" style="letter-spacing: .04em; padding-top: 2px">SPLIT AC DETAILS</div>
    <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px">
      <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Capacity (ton)</span><input class="fld" value="1.5"></label>
      <label style="display: flex; flex-direction: column; gap: 5px"><span style="font-size: 13px; font-weight: 500">Star rating</span><input class="fld" value="5"></label>
    </div>`,
  footer: `  <div style="background: #fff; border-top: 1px solid #DCE1E8; padding: 10px 12px 14px; display: flex; flex-direction: column; gap: 6px">
    <button class="pb" style="background: #1D4ED8; border-color: #1D4ED8; color: #fff; flex: none; width: 100%">Register the asset</button>
    <div style="font-size: 12px; color: #5F6B7E; text-align: center">3 more to register · reminder after 2 days</div>
  </div>`,
});
