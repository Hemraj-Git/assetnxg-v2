# Procurement redesign: the approved design

Approved by the owner on 10-12-2026, with two additions: the HOD can change items before approving, and the Manager can ask for several payments at once.

- **What to build:** [`../../context/procurement/redesign-prompt.md`](../../context/procurement/redesign-prompt.md) has the flow, the rules, the design direction, every current feature that must be kept (§7), the owner's additions (§8) and the screens (§9).
- **The canvas:** "AssetNXG Procurement Redesign", https://claude.ai/artifact/RUF5GZatQk4MRj2DrzhGKc. It is private to the Claude account that made it, so other accounts need it shared from claude.ai.
- **Its source is in this folder,** so the design survives without that account:
  - `canvas/`: the 36 artboards (`*.dc.html`, plain HTML; open the markup to read the layout, text and sample data) and `canvas.json` (pages and positions).
  - `builder/`: the scripts that made them. `node builder/build.cjs <Name>` builds desktop screens from `builder/src/<Name>.cjs`; `node builder/phone.cjs <Name>` builds phone screens from `builder/psrc/`. Both write to a `project/` folder next to the scripts.

Start with `canvas/Coverage.dc.html`: it lists every feature and the screen that shows it.

**Database:** the redesign needs no database change, except one migration for the HOD changing items (an atomic "change and approve" function).

**Build order:**
1. The purchase file page.
2. The actions inside its Next step panel.
3. The full-page tasks.
4. The lists and Home.
5. Setup and the phone.
6. Removing the old wide window and drawers.
