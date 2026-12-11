// One-off inspection script for Formularz_VPN.xlsx (run once, output reviewed then kept for reference).
// Dumps every sheet: merged cells, values, comments, data validations, dropdowns, fonts, formats.
const ExcelJS = require('exceljs');
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'Formularz_VPN.xlsx');

function cellValue(v) {
  if (v === null || v === undefined) return null;
  const t = typeof v;
  if (t === 'string' || t === 'number' || t === 'boolean') return v;
  if (v instanceof Date) return { date: v.toISOString() };
  if (v.richText) return v.richText.map(r => r.text).join('');
  if (v.formula !== undefined) return { formula: v.formula, result: v.result !== undefined ? cellValue(v.result) : undefined };
  if (v.text !== undefined) return { text: v.text, hyperlink: v.hyperlink };
  if (v.sharedFormula !== undefined) return { sharedFormula: v.sharedFormula, result: v.result };
  if (v.error !== undefined) return { error: v.error };
  return String(v);
}

(async () => {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(SRC);
  const out = {
    props: { creator: wb.creator, created: wb.created, title: wb.title },
    sheets: []
  };

  wb.eachSheet((ws) => {
    const sheet = {
      name: ws.name,
      state: ws.state,
      rowCount: ws.rowCount,
      columnCount: ws.columnCount,
      merges: [],
      colWidths: {},
      rowHeights: {},
      cells: {}
    };

    // column widths
    ws.columns.forEach((c, i) => {
      if (c && c.width) sheet.colWidths[c.letter || ExcelJS.utils.getColumnName(i + 1)] = c.width;
    });

    ws.eachRow({ includeEmpty: false }, (row, r) => {
      if (row.height) sheet.rowHeights[r] = row.height;
      row.eachCell({ includeEmpty: false }, (cell, col) => {
        const addr = cell.address || (ExcelJS.utils.getColumnName ? ExcelJS.utils.getColumnName(col) : '') + r;
        const info = { v: cellValue(cell.value) };
        if (cell.type !== undefined) info.t = cell.type;
        if (cell.master && cell.address !== cell.master.address) info.mergedInto = cell.master.address;
        if (cell.isMerged && cell.rowSpan) info.span = [cell.rowSpan, cell.colSpan];
        if (cell.numFmt) info.fmt = cell.numFmt;
        const f = cell.font || {};
        if (f.bold || f.size || f.name) info.font = { bold: !!f.bold, sz: f.size, name: f.name };
        if (cell.comment) info.comment = (cell.comment.text || cell.comment.note || String(cell.comment)).trim();
        if (cell.note && typeof cell.note === 'object' && !cell.comment) info.comment = (cell.note.text || cell.note.note || '').trim();
        if (cell.dataValidation) info.dv = cell.dataValidation;
        if (cell.hyperlink) info.link = cell.hyperlink;
        const al = cell.alignment || {};
        if (al.horizontal || al.wrapText) info.al = { h: al.horizontal, wrap: !!al.wrapText };
        const fill = cell.fill || {};
        if (fill.type === 'pattern' && fill.pattern === 'solid') {
          const c = fill.fgColor || {};
          if (c.argb) info.fill = c.argb;
        }
        if (cell.protect !== undefined && !cell.protect.locked !== true) info.unlocked = !cell.protect.locked;
        sheet.cells[addr] = info;
      });
    });

    // collect merged ranges from masters
    Object.values(sheet.cells).forEach(c => {
      if (c.span) { /* master cells recorded */ }
    });
    if (ws.model && ws.model.merges) sheet.merges = ws.model.merges;
    out.sheets.push(sheet);
  });

  fs.writeFileSync(path.join(__dirname, 'xlsx_dump.json'), JSON.stringify(out, null, 1));

  // human-readable digest
  for (const s of out.sheets) {
    console.log(`\n=== SHEET "${s.name}" rows=${s.rowCount} cols=${s.columnCount} state=${s.state}`);
    console.log(`merges(${s.merges.length}): ${s.merges.slice(0, 60).join(' ')}`);
    const rows = {};
    for (const [addr, c] of Object.entries(s.cells)) {
      const m = addr.match(/^([A-Z]+)(\d+)$/);
      if (!m) continue;
      (rows[m[2]] = rows[m[2]] || []).push([m[1], c]);
    }
    for (const r of Object.keys(rows).map(Number).sort((a, b) => a - b)) {
      const parts = rows[r].sort((a, b) => a[0].localeCompare(b[0], 'en', { numeric: true }))
        .filter(([, c]) => c.v !== null && c.v !== '')
        .map(([col, c]) => {
          let s2 = typeof c.v === 'object' ? JSON.stringify(c.v) : String(c.v);
          if (s2.length > 90) s2 = s2.slice(0, 90) + '…';
          let flags = '';
          if (c.span) flags += ` span${c.span.join('x')}`;
          if (c.mergedInto) flags += ` ->${c.mergedInto}`;
          if (c.fmt) flags += ` fmt:${c.fmt}`;
          if (c.dv) flags += ` DV:${JSON.stringify(c.dv)}`;
          if (c.comment) flags += ` CM:${JSON.stringify(c.comment).slice(0, 120)}`;
          if (c.font && c.font.bold) flags += ' B';
          return `${col}${r}[${s2}]${flags}`;
        });
      if (parts.length) console.log(`R${r}: ` + parts.join(' | '));
    }
  }
})().catch(e => { console.error(e); process.exit(1); });
