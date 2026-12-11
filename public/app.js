/* Formularz zdalnego dostępu – frontend (vanilla JS, schema-driven). */
(function () {
  'use strict';

  var LS_DRAFT = 'vpn_form_draft';
  var LS_LANG = 'vpn_form_lang';
  var LS_CLIENTS = 'vpn_saved_clients';

  var UI = {
    pl: {
      exportTxt: 'Eksportuj do TXT', importTxt: 'Importuj z TXT', clear: 'Wyczyść pola', genPdf: 'Generuj PDF',
      savedClients: 'Zapamiętani klienci', pdfNote: 'PDF zapisywany jest na serwerze w katalogu generated_pdfs/ oraz pobierany automatycznie przez przeglądarkę.',
      loading: 'Ładowanie formularza…', example: 'PRZYKŁAD', rowsFilled: 'wypełnione wiersze',
      tPdfOk: 'PDF wygenerowany: ', tPdfErr: 'Błąd serwera podczas generowania PDF.',
      tInvalid: 'Uzupełnij wymagane pola — przejdź do wskazanych pól.',
      pdfHintMissing: function (n) { return 'Do uzupełnienia: ' + n; },
      pdfHintReady: '✓ Gotowe — kliknij, aby pobrać PDF',
      tImportOk: function (n) { return 'Zaimportowano ' + n + ' pól z pliku.'; },
      tImportBad: 'Nie rozpoznano żadnego pola — sprawdź format pliku (KLUCZ=WARTOŚĆ).',
      tClear: 'Formularz wyczyszczony (lista klientów zachowana).',
      tClientFilled: 'Wypełniono formularz danymi klienta.', tClientSaved: 'Klient dodany do listy zapamiętanych.',
      tRestored: 'Przywrócono dane z poprzedniej sesji.',
      choose: '— wybierz —',
      legendTitle: 'Objaśnienia',
      secResource: 'Zasób', secPerson: 'Osoba',
      exportHdr: 'Formularz zdalnego dostępu do zasobów teleinformatycznych',
      del: 'Usuń klienta z listy',
      addRow: 'Dodaj wiersz', delRow: 'Usuń wiersz',
      rowsCount: function (n, max) { return 'Wiersze: ' + n + ' z ' + max; },
      rowsLimit: function (max) { return 'Osiągnięto limit ' + max + ' wierszy (jak w oryginalnym formularzu).' }
    },
    en: {
      exportTxt: 'Export to TXT', importTxt: 'Import from TXT', clear: 'Clear form', genPdf: 'Generate PDF',
      savedClients: 'Saved clients', pdfNote: 'The PDF is stored on the server in generated_pdfs/ and downloaded automatically by the browser.',
      loading: 'Loading form…', example: 'EXAMPLE', rowsFilled: 'filled rows',
      tPdfOk: 'PDF generated: ', tPdfErr: 'Server error while generating the PDF.',
      tInvalid: 'Fill in the required fields — go to the highlighted fields.',
      pdfHintMissing: function (n) { return 'To complete: ' + n + (n === 1 ? ' field' : ' fields'); },
      pdfHintReady: '✓ Ready — click to download the PDF',
      tImportOk: function (n) { return 'Imported ' + n + ' fields from the file.'; },
      tImportBad: 'No fields recognised — check the file format (KEY=VALUE).',
      tClear: 'Form cleared (client list kept).',
      tClientFilled: 'Form filled with client data.', tClientSaved: 'Client added to the saved list.',
      tRestored: 'Restored data from the previous session.',
      choose: '— choose —',
      legendTitle: 'Notes',
      secResource: 'Resource', secPerson: 'Person',
      exportHdr: 'Remote IT resources access request form',
      del: 'Remove client from the list',
      addRow: 'Add row', delRow: 'Remove row',
      rowsCount: function (n, max) { return 'Rows: ' + n + ' of ' + max; },
      rowsLimit: function (max) { return 'Row limit of ' + max + ' reached (same as the original form).' }
    }
  };

  var schema = null, lang = 'pl', FV = window.FormValidator;
  var els = {};              // field.key -> {input,label,hint,err,wrap}
  var tableCells = {};       // loc -> {input,err,cell,field,col} (only visible rows)
  var rowModel = {};         // table section id -> [{col: value}] — visible rows, add/remove
  var tableRefs = {};        // table section id -> {table, tbody, add, count, sec}
  var secHead = {};          // section id -> {h2, rowsInfo}
  var showAll = false;
  var saveTimer = null;
  var pdfOk = false, pdfErrCount = 0;   // last validation result, for the lock/hint repaint on language switch

  function $(id) { return document.getElementById(id); }
  function t(obj) { return obj && obj[lang] !== undefined ? obj[lang] : (obj && obj.pl) || ''; }
  function U() { return UI[lang]; }

  /* ---------------- toasts ---------------- */
  function toast(msg, kind) {
    var el = document.createElement('div');
    el.className = 'toast' + (kind ? ' ' + kind : '');
    el.textContent = msg;
    $('toasts').appendChild(el);
    setTimeout(function () { el.classList.add('hide'); setTimeout(function () { el.remove(); }, 350); }, 3800);
  }

  /* ---------------- build DOM ---------------- */
  function buildForm() {
    var root = $('form-root');
    root.innerHTML = '';

    var gnote = document.createElement('p');
    gnote.className = 'table-note'; gnote.id = 'global-note';
    gnote.textContent = t(schema.meta.rightColumnNote);
    root.appendChild(gnote);

    schema.sections.forEach(function (sec) {
      if (sec.type === 'table') rowModel[sec.id] = [{}]; // one visible row by default
      var box = document.createElement('section');
      box.className = 'section'; box.id = 'sec-' + sec.id;
      var h2 = document.createElement('h2');
      var info = document.createElement('span'); info.className = 'sec-rows';
      h2.appendChild(document.createTextNode(t(sec.title)));
      if (sec.type === 'table') h2.appendChild(info);
      box.appendChild(h2);
      secHead[sec.id] = { h2: h2, info: info };

      if (sec.id === 'resources') {
        var imp = document.createElement('p'); imp.className = 'note'; imp.id = 'scope-note';
        imp.textContent = t(schema.meta.scopeImportant);
        box.appendChild(imp);
      }
      if (sec.type === 'table') {
        box.appendChild(renderTable(sec));
        if (sec.id === 'resources') {
          var lg = document.createElement('div'); lg.className = 'legend'; lg.id = 'legend-box';
          box.appendChild(lg);
        }
      } else {
        var grid = document.createElement('div'); grid.className = 'grid';
        sec.fields.forEach(function (f) { grid.appendChild(renderField(f)); });
        box.appendChild(grid);
      }
      root.appendChild(box);
    });
  }

  function fieldRequired(f) { return !!f.required || !!f.requiredWhen; }

  function renderField(f) {
    var wrap = document.createElement('div');
    wrap.className = 'field ' + (f.width === 'full' ? 'w-full' : 'w-half');
    wrap.dataset.key = f.key;

    var label = document.createElement('label');
    label.setAttribute('for', 'f_' + f.key);
    var lt = document.createElement('span'); lt.textContent = t(f.label);
    label.appendChild(lt);
    var star = document.createElement('span'); star.className = 'req-star';
    star.textContent = ' *';
    label.appendChild(star);
    wrap.appendChild(label);

    var control = document.createElement('div'); control.className = 'control';
    var input;
    if (f.type === 'select') {
      input = document.createElement('select');
      fillSelectOptions(input, f);
    } else if (f.type === 'textarea') {
      input = document.createElement('textarea'); input.rows = 3;
    } else {
      input = document.createElement('input');
      input.type = f.type === 'date' ? 'date' : f.type === 'number' ? 'number' : f.type === 'email' ? 'email' : f.type === 'tel' ? 'tel' : 'text';
    }
    input.id = 'f_' + f.key;
    input.name = f.key;
    control.appendChild(input);
    var dot = document.createElement('span'); dot.className = 'ok-dot'; dot.textContent = '✓';
    control.appendChild(dot);
    wrap.appendChild(control);

    var err = document.createElement('div'); err.className = 'error';
    wrap.appendChild(err);

    var hint = null;
    if (f.hint) { hint = document.createElement('div'); hint.className = 'hint'; hint.textContent = t(f.hint); wrap.appendChild(hint); }

    els[f.key] = { input: input, label: label, labelSpan: lt, star: star, hint: hint, err: err, wrap: wrap, field: f };
    input.addEventListener('input', function () { onFieldInput(f.key); });
    input.addEventListener('blur', function () { onFieldBlur(f.key); });
    input.addEventListener('change', function () { onFieldInput(f.key); });
    return wrap;
  }

  function fillSelectOptions(sel, f) {
    var L = schema.lists[f.list];
    sel.innerHTML = '';
    var o0 = document.createElement('option'); o0.value = ''; o0.textContent = U().choose; sel.appendChild(o0);
    L.values.forEach(function (val, i) {
      var o = document.createElement('option'); o.value = val; o.textContent = L[lang][i]; sel.appendChild(o);
    });
  }

  function renderTable(sec) {
    var note = document.createElement('p');
    note.className = 'table-note';
    note.textContent = t(sec.note);
    var holder = document.createElement('div');
    if (sec.id === 'resources') {
      var tn = document.createElement('p'); tn.className = 'table-note'; tn.id = 'tables-note';
      tn.textContent = t(schema.meta.tablesNote);
      holder.appendChild(tn);
    }
    holder.appendChild(note);

    var wrap = document.createElement('div'); wrap.className = 'tbl-wrap';
    var table = document.createElement('table'); table.className = 'form-table';
    var thead = document.createElement('thead');
    var trh = document.createElement('tr');
    var lp = document.createElement('th'); lp.textContent = 'Lp.'; trh.appendChild(lp);
    sec.columns.forEach(function (c) {
      var th = document.createElement('th'); th.dataset.col = c.key; th.textContent = t(c.label); trh.appendChild(th);
    });
    var top = document.createElement('th'); top.className = 'row-op'; trh.appendChild(top);
    thead.appendChild(trh); table.appendChild(thead);
    var tbody = document.createElement('tbody');
    table.appendChild(tbody);
    wrap.appendChild(table);
    holder.appendChild(wrap);

    // row tools: add / remove rows (one visible row by default, like an editable Excel sheet)
    var tools = document.createElement('div'); tools.className = 'row-tools';
    var add = document.createElement('button');
    add.type = 'button'; add.className = 'btn btn-sm btn-add-row'; add.id = 'add-' + sec.id;
    add.dataset.role = 'add-row';
    add.addEventListener('click', function () { addRow(sec.id); });
    var cnt = document.createElement('span'); cnt.className = 'row-count';
    tools.appendChild(add); tools.appendChild(cnt);
    holder.appendChild(tools);

    tableRefs[sec.id] = { table: table, tbody: tbody, add: add, count: cnt, sec: sec };

    table.addEventListener('input', function (e) { if (e.target.dataset.loc) onCellChange(e.target.dataset.loc); });
    table.addEventListener('blur', function (e) { if (e.target.dataset.loc) onCellChange(e.target.dataset.loc, true); }, true);
    table.addEventListener('change', function (e) { if (e.target.dataset.loc) onCellChange(e.target.dataset.loc); });
    renderRows(sec);
    return holder;
  }

  /* Rebuild the visible rows of a table from rowModel (keeps typed values and touched flags). */
  function renderRows(sec) {
    var ref = tableRefs[sec.id];
    if (!ref) return;
    if (!rowModel[sec.id] || !rowModel[sec.id].length) rowModel[sec.id] = [{}];

    var touched = {};
    Object.keys(tableCells).forEach(function (loc) {
      var c = tableCells[loc];
      if (c.sec.id === sec.id && c.input.dataset.touched === '1') touched[c.row + '|' + c.col.key] = '1';
    });
    Object.keys(tableCells).forEach(function (loc) {
      if (loc.indexOf(sec.id + '[') === 0) delete tableCells[loc];
    });

    ref.tbody.innerHTML = '';

    // example row (mirrors Excel row 56)
    if (sec.example) {
      var tre = document.createElement('tr'); tre.className = 'example';
      var td0 = document.createElement('td');
      var tag = document.createElement('span'); tag.className = 'ex-tag'; tag.dataset.role = 'example-tag'; tag.textContent = U().example;
      td0.appendChild(tag); tre.appendChild(td0);
      sec.columns.forEach(function (c) {
        var td = document.createElement('td');
        td.textContent = c.type === 'autodate' ? '' : (sec.example[c.key] || '');
        tre.appendChild(td);
      });
      var tpe = document.createElement('td'); tpe.className = 'row-op'; tre.appendChild(tpe);
      ref.tbody.appendChild(tre);
    }

    rowModel[sec.id].forEach(function (row, ri) {
      var tr = document.createElement('tr'); tr.dataset.row = ri;
      var tlp = document.createElement('td'); tlp.className = 'lp'; tlp.textContent = ri + 1; tr.appendChild(tlp);
      sec.columns.forEach(function (c) {
        var td = document.createElement('td');
        if (c.type === 'autodate') {
          td.className = 'auto-date';
          var sp = document.createElement('span'); sp.dataset.auto = '1'; sp.textContent = '—';
          td.appendChild(sp);
        } else {
          var cellWrap = document.createElement('div'); cellWrap.className = 'cell';
          var input;
          if (c.type === 'select') { input = document.createElement('select'); fillSelectOptions(input, c); }
          else { input = document.createElement('input'); input.type = c.type === 'date' ? 'date' : c.type === 'email' ? 'email' : c.type === 'tel' ? 'tel' : 'text'; }
          if (c.placeholder) input.placeholder = t(c.placeholder);
          var loc = sec.id + '[' + ri + '].' + c.key;
          input.dataset.loc = loc;
          input.value = row[c.key] == null ? '' : row[c.key];
          if (touched[ri + '|' + c.key]) input.dataset.touched = '1';
          cellWrap.appendChild(input);
          var err = document.createElement('div'); err.className = 'error cell-error';
          cellWrap.appendChild(err);
          td.appendChild(cellWrap);
          tableCells[loc] = { input: input, err: err, cell: cellWrap, td: td, col: c, sec: sec, row: ri };
        }
        tr.appendChild(td);
      });
      var top2 = document.createElement('td'); top2.className = 'row-op';
      var del = document.createElement('button');
      del.type = 'button'; del.className = 'row-del'; del.textContent = '✕';
      del.title = U().delRow; del.setAttribute('aria-label', U().delRow);
      del.dataset.role = 'del-row';
      del.addEventListener('click', function () { removeRow(sec.id, ri); });
      top2.appendChild(del); tr.appendChild(top2);
      ref.tbody.appendChild(tr);
    });

    updateRowTools(sec);
    updateAutoDates();
  }

  function updateRowTools(sec) {
    var ref = tableRefs[sec.id];
    if (!ref) return;
    var n = rowModel[sec.id].length;
    ref.add.disabled = n >= sec.maxRows;
    ref.add.title = n >= sec.maxRows ? U().rowsLimit(sec.maxRows) : '';
    ref.count.textContent = U().rowsCount(n, sec.maxRows);
    ref.count.title = U().rowsLimit(sec.maxRows);
  }

  function addRow(secId) {
    var sec = secById(secId), m = rowModel[secId];
    if (!sec || m.length >= sec.maxRows) return;
    m.push({});
    renderRows(sec);
    validateAll(showAll);
    saveDraft();
    var inp = tableRefs[secId].tbody.querySelector('tr[data-row="' + (m.length - 1) + '"] input, tr[data-row="' + (m.length - 1) + '"] select');
    if (inp) inp.focus();
  }

  function removeRow(secId, ri) {
    var sec = secById(secId), m = rowModel[secId];
    if (!sec || m.length <= 1 || ri < 0 || ri >= m.length) return;
    m.splice(ri, 1);
    renderRows(sec);
    validateAll(showAll);
    saveDraft();
  }

  function secById(id) { return schema.sections.find(function (s) { return s.id === id; }); }

  /* ---------------- data access ---------------- */
  function collect() {
    var values = {};
    Object.keys(els).forEach(function (k) { values[k] = els[k].input.value.trim(); });
    var rows = {};
    schema.sections.forEach(function (sec) {
      if (sec.type !== 'table') return;
      var m = rowModel[sec.id];
      rows[sec.id] = m.map(function (row) {
        var copy = {}; Object.keys(row || {}).forEach(function (k) { copy[k] = row[k]; }); return copy;
      });
    });
    // DOM is authoritative for visible cells (guards against edits without events)
    Object.keys(tableCells).forEach(function (loc) {
      var c = tableCells[loc];
      if (rows[c.sec.id][c.row]) rows[c.sec.id][c.row][c.col.key] = c.input.value.trim();
    });
    return { values: values, rows: rows };
  }

  function ensureRow(secId, ri) {
    var m = rowModel[secId];
    while (m.length <= ri) m.push({});
  }

  /**
   * Apply values/rows to the form. d.rowCounts ({secId: n}, from the draft) sets the exact
   * number of visible rows; d.trimTrailing (legacy draft saved with all 15/10 rows) drops
   * empty trailing rows; otherwise existing rows are kept and the data merges into them.
   */
  function applyData(d, silent) {
    if (d.values) Object.keys(d.values).forEach(function (k) { if (els[k]) els[k].input.value = d.values[k]; });
    if (d.rows) Object.keys(d.rows).forEach(function (secId) {
      var sec = secById(secId);
      if (!sec || !rowModel[secId]) return;
      var arr = d.rows[secId] || [];
      if (d.rowCounts && d.rowCounts[secId]) {
        var n = Math.max(1, Math.min(sec.maxRows, Number(d.rowCounts[secId]) || 1));
        while (rowModel[secId].length > n) rowModel[secId].pop();
        while (rowModel[secId].length < n) rowModel[secId].push({});
      }
      for (var ri = 0; ri < arr.length; ri++) {
        var rv = arr[ri];
        if (!rv) continue;
        var hasData = Object.keys(rv).some(function (k) { return String(rv[k] == null ? '' : rv[k]).trim() !== ''; });
        if (!hasData && ri >= rowModel[secId].length) continue; // legacy empty tail
        ensureRow(secId, ri);
        Object.keys(rv).forEach(function (col) { rowModel[secId][ri][col] = rv[col]; });
      }
      if (d.trimTrailing && !d.rowCounts) {
        var last = rowModel[secId].length - 1;
        while (last > 0 && !rowHasValue(secId, last)) last--;
        rowModel[secId].length = last + 1;
        if (!rowModel[secId].length) rowModel[secId] = [{}];
      }
      renderRows(sec);
    });
    if (!silent) validateAll(true);
  }

  /* ---------------- validation UI ---------------- */
  function validateAll(show) {
    var d = collect();
    var res = FV.validate(schema, d);
    var byKey = {}, byLoc = {};
    Object.keys(res.errors).forEach(function (loc) {
      if (loc.indexOf('[') > 0) byLoc[loc] = res.errors[loc];
      else if (loc.indexOf('.') > 0) byLoc[loc] = res.errors[loc];
      else byKey[loc] = res.errors[loc];
    });

    Object.keys(els).forEach(function (k) {
      var e = els[k];
      var val = e.input.value.trim();
      var msg = byKey[k];
      var touched = e.input.dataset.touched === '1';
      e.wrap.classList.remove('is-invalid', 'is-valid');
      e.star.style.visibility = fieldRequired(e.field) ? 'visible' : 'hidden';
      if (msg) {
        e.err.textContent = msgText(msg, e.field.requiredWhen);
        if (show || touched || (val !== '' && msg !== 'required')) e.wrap.classList.add('is-invalid');
        else { e.wrap.classList.add(val !== '' ? 'is-valid' : 'is-neutral'); if (val === '') e.err.textContent = ''; }
      } else {
        e.err.textContent = '';
        if (val !== '') e.wrap.classList.add('is-valid');
      }
    });

    Object.keys(tableCells).forEach(function (loc) {
      var c = tableCells[loc];
      var msg = byLoc[loc];
      var rowFilled = rowHasValue(c.sec.id, c.row);
      var touched = c.input.dataset.touched === '1';
      c.td.classList.remove('cell-invalid');
      var tr = c.input.closest('tr');
      if (tr) tr.classList.toggle('row-active', rowFilled);
      if (msg && (show || touched || rowFilled)) {
        c.td.classList.add('cell-invalid');
        c.err.textContent = msgText(msg, c.col.requiredInActiveRowWhen);
      } else c.err.textContent = '';
    });

    var tableErr = {};
    Object.keys(res.errors).forEach(function (loc) {
      if (loc.indexOf('[') === -1 && loc.indexOf('.') === -1 && !els[loc]) tableErr[loc] = res.errors[loc];
    });
    schema.sections.forEach(function (sec) {
      if (sec.type !== 'table') return;
      var info = secHead[sec.id].info;
      var n = countActiveRows(sec.id);
      info.textContent = '(' + n + ' ' + U().rowsFilled + (tableErr[sec.id] ? ' — ' + msgText('sectionNeedsRow') : '') + ')';
      if (tableErr[sec.id] && show) info.style.color = 'var(--err)'; else info.style.color = '';
    });

    setPdfState(res.ok, Object.keys(res.errors).length);
    return res;
  }

  /* The PDF button sits at the very bottom of the form and stays clickable: locked
     (muted) until every rule passes, so a click can toast the reason and focus
     the first problem instead of doing nothing. */
  function setPdfState(ok, count) {
    pdfOk = ok; pdfErrCount = count;
    var btn = $('btn-pdf');
    btn.disabled = false;
    btn.classList.toggle('btn-locked', !ok);
    btn.setAttribute('aria-disabled', ok ? 'false' : 'true');
    btn.title = ok ? '' : U().tInvalid;
    var hint = $('pdf-hint');
    if (hint) {
      hint.textContent = ok ? U().pdfHintReady : U().pdfHintMissing(count);
      hint.classList.toggle('ok', ok);
    }
  }

  function rowHasValue(secId, ri) {
    var sec = secById(secId);
    var row = sec && rowModel[secId] && rowModel[secId][ri];
    if (!row) return false;
    return sec.columns.some(function (c) {
      return c.type !== 'autodate' && String(row[c.key] == null ? '' : row[c.key]).trim() !== '';
    });
  }
  function countActiveRows(secId) {
    var m = rowModel[secId] || [];
    var n = 0;
    for (var i = 0; i < m.length; i++) if (rowHasValue(secId, i)) n++;
    return n;
  }

  function msgText(key, when) {
    var m = schema.messages[key] || {};
    var s = t(m);
    if (key === 'requiredWhen' && when) {
      var dep = els[when.key];
      var depLabel = dep ? t(dep.field.label) : when.key;
      s += (lang === 'pl' ? ' (gdy „' : " (when '") + depLabel + (lang === 'pl' ? '” = TAK).' : "' = YES).");
    }
    return s;
  }

  function onFieldInput(k) {
    els[k].input.dataset.touched = '1';
    validateAll(showAll);
    saveDraft();
  }
  function onFieldBlur(k) {
    els[k].input.dataset.touched = '1';
    validateAll(showAll);
    saveDraft();
  }
  function onCellChange(loc, blur) {
    var c = tableCells[loc];
    if (!c) return;
    if (blur) c.input.dataset.touched = '1';
    var row = rowModel[c.sec.id][c.row];
    if (row) row[c.col.key] = c.input.value; // keep the model in sync with the DOM
    validateAll(showAll);
    saveDraft();
  }

  /* ---------------- draft / clients / lang ---------------- */
  function saveDraft() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      var d = collect();
      var rc = {};
      Object.keys(rowModel).forEach(function (secId) { rc[secId] = rowModel[secId].length; });
      try { localStorage.setItem(LS_DRAFT, JSON.stringify({ v: d.values, r: d.rows, rc: rc, lang: lang, ts: Date.now() })); } catch (e) { }
    }, 250);
  }

  function loadDraft() {
    try {
      var raw = localStorage.getItem(LS_DRAFT);
      if (!raw) return false;
      var d = JSON.parse(raw);
      // drafts saved before the add/remove feature listed all static rows: trim them
      applyData({ values: d.v, rows: d.r, rowCounts: d.rc, trimTrailing: !d.rc }, true);
      return true;
    } catch (e) { return false; }
  }

  function clearForm() {
    Object.keys(els).forEach(function (k) { els[k].input.value = ''; els[k].input.dataset.touched = ''; });
    schema.sections.forEach(function (sec) {
      if (sec.type !== 'table') return;
      rowModel[sec.id] = [{}];
      renderRows(sec);
    });
    showAll = false;
    try { localStorage.removeItem(LS_DRAFT); } catch (e) { }
    validateAll(false);
    toast(U().tClear, 'ok');
  }

  function getClients() { try { return JSON.parse(localStorage.getItem(LS_CLIENTS)) || []; } catch (e) { return []; } }
  function setClients(list) { try { localStorage.setItem(LS_CLIENTS, JSON.stringify(list)); } catch (e) { } renderClients(); }

  function clientFromForm() {
    var v = collect().values;
    return {
      name: v.company_name || '', nip: v.nip || '',
      fields: {
        company_name: v.company_name, company_address: v.company_address, nip: v.nip,
        krs_number: v.krs_number, krs_court: v.krs_court, share_capital: v.share_capital,
        representative: v.representative, contact_person: v.contact_person,
        contact_phone: v.contact_phone, contact_email: v.contact_email,
        applicant_name: v.applicant_name, applicant_org_unit: v.applicant_org_unit
      }
    };
  }

  function saveClientFromForm() {
    var c = clientFromForm();
    if (!c.name && !c.nip) return;
    var list = getClients();
    var dup = list.find(function (x) { return x.name === c.name && x.nip === c.nip; });
    if (dup) dup.fields = c.fields; else list.push(c);
    setClients(list);
    toast(U().tClientSaved, 'ok');
  }

  function renderClients() {
    var list = getClients();
    var card = $('clients-card');
    card.hidden = list.length === 0;
    $('clients-title').textContent = U().savedClients;
    var box = $('clients-chips');
    box.innerHTML = '';
    list.forEach(function (c, i) {
      var chip = document.createElement('button');
      chip.type = 'button'; chip.className = 'chip';
      var name = document.createElement('span'); name.textContent = c.name || c.nip || '—';
      var nip = document.createElement('span'); nip.className = 'chip-nip'; nip.textContent = c.nip ? 'NIP ' + c.nip : '';
      var del = document.createElement('span');
      del.className = 'chip-del'; del.textContent = '×'; del.title = U().del;
      del.addEventListener('click', function (e) {
        e.stopPropagation();
        var l = getClients(); l.splice(i, 1); setClients(l);
      });
      chip.appendChild(name); chip.appendChild(nip); chip.appendChild(del);
      chip.addEventListener('click', function () {
        applyData({ values: c.fields }, true);
        validateAll(true); showAll = true;
        saveDraft();
        toast(U().tClientFilled, 'ok');
      });
      box.appendChild(chip);
    });
  }

  function setLang(next) {
    lang = next;
    try { localStorage.setItem(LS_LANG, lang); } catch (e) { }
    document.documentElement.lang = lang;
    $('lang-pl').classList.toggle('active', lang === 'pl');
    $('lang-en').classList.toggle('active', lang === 'en');
    applyI18n();
    validateAll(showAll);
    saveDraft();
  }

  function applyI18n() {
    var m = schema.meta;
    $('doc-title').textContent = t(m.docTitle) + ' ' + m.version;
    $('doc-subtitle').textContent = U().pdfNote;
    $('info-important').textContent = t(m.important);
    $('info-conditions-title').textContent = t(m.conditionsTitle);
    var ol = $('info-conditions'); ol.innerHTML = '';
    m.conditions.forEach(function (c) { var li = document.createElement('li'); li.textContent = t(c); ol.appendChild(li); });
    $('info-nextfile').textContent = t(m.important) + ' — ' + t(m.nextFileNote);
    $('btn-export').textContent = U().exportTxt;
    $('btn-import').textContent = U().importTxt;
    $('btn-clear').textContent = U().clear;
    $('btn-pdf').textContent = U().genPdf;
    setPdfState(pdfOk, pdfErrCount);
    $('pdf-note').textContent = U().pdfNote;
    $('foot').textContent = t(m.docTitle) + ' ' + m.version;
    $('global-note').textContent = t(m.rightColumnNote);

    Object.keys(els).forEach(function (k) {
      var e = els[k];
      e.labelSpan.textContent = t(e.field.label);
      if (e.field.placeholder) e.input.placeholder = t(e.field.placeholder);
      if (e.hint) e.hint.textContent = t(e.field.hint);
      if (e.field.type === 'select') {
        var cur = e.input.value;
        fillSelectOptions(e.input, e.field);
        e.input.value = cur;
      }
    });
    Object.keys(tableCells).forEach(function (loc) {
      var c = tableCells[loc];
      if (c.col.type === 'select') { var cur = c.input.value; fillSelectOptions(c.input, c.col); c.input.value = cur; }
      if (c.col.placeholder) c.input.placeholder = t(c.col.placeholder);
    });
    Object.keys(tableRefs).forEach(function (secId) {
      var ref = tableRefs[secId];
      ref.add.textContent = '＋ ' + U().addRow;
      updateRowTools(ref.sec);
    });
    document.querySelectorAll('.row-del').forEach(function (b) { b.title = U().delRow; b.setAttribute('aria-label', U().delRow); });
    schema.sections.forEach(function (sec) {
      if (secHead[sec.id]) secHead[sec.id].h2.firstChild.textContent = t(sec.title);
      if (sec.type === 'table') {
        var tbl = $('sec-' + sec.id);
        var ths = tbl.querySelectorAll('th[data-col]');
        ths.forEach(function (th) {
          var col = sec.columns.find(function (c) { return c.key === th.dataset.col; });
          if (col) th.textContent = t(col.label);
        });
        var exTag = tbl.querySelector('.ex-tag'); if (exTag) exTag.textContent = U().example;
        var nt = tbl.querySelectorAll('.table-note');
        if (nt.length === 1) nt[0].textContent = t(sec.note);
        if (nt.length === 2) { nt[0].textContent = lang ? t(schema.meta.tablesNote) : ''; nt[1].textContent = t(sec.note); }
      }
    });
    var lg = $('legend-box');
    if (lg) {
      lg.innerHTML = '';
      var h = document.createElement('strong'); h.textContent = U().legendTitle; lg.appendChild(h);
      m.legend.forEach(function (l) { var p = document.createElement('p'); p.textContent = t(l); lg.appendChild(p); });
    }
    var sn = $('scope-note'); if (sn) sn.textContent = t(schema.meta.scopeImportant);
    renderClients();
  }

  /* ---------------- TXT export / import ---------------- */
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function stampDate() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }

  function exportTxt() {
    var d = collect();
    var lines = [];
    lines.push('# ' + t(schema.meta.docTitle) + ' ' + schema.meta.version);
    lines.push('# ' + (lang === 'pl' ? 'Data eksportu' : 'Export date') + ': ' + new Date().toISOString());
    schema.sections.forEach(function (sec) {
      lines.push('');
      lines.push('## ' + t(sec.title));
      if (sec.type === 'table') {
        var rows = d.rows[sec.id] || [];
        rows.forEach(function (row, i) {
          if (!rowHasValue(sec.id, i)) return;
          lines.push('# --- ' + t(sec.id === 'resources' ? { pl: 'Zasób', en: 'Resource' } : { pl: 'Osoba', en: 'Person' }) + ' ' + (i + 1) + ' ---');
          sec.columns.forEach(function (c) {
            if (c.type === 'autodate') return;
            lines.push('# ' + t(c.label));
            lines.push(sec.id.toUpperCase() + '_' + (i + 1) + '_' + c.key.toUpperCase() + '=' + (row[c.key] || ''));
          });
        });
      } else {
        sec.fields.forEach(function (f) {
          lines.push('# ' + t(f.label));
          lines.push(f.key.toUpperCase() + '=' + (d.values[f.key] || ''));
        });
      }
    });
    var blob = new Blob(['\ufeff' + lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    var now = new Date();
    var fname = 'formularz_vpn_' + stampDate() + '_' + pad(now.getHours()) + '-' + pad(now.getMinutes()) + '.txt';
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = fname;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 300);
    toast((lang === 'pl' ? 'Wyeksportowano do pliku: ' : 'Exported to file: ') + fname, 'ok');
  }

  function importTxt(text) {
    var map = {};
    schema.sections.forEach(function (sec) {
      if (sec.type === 'table') {
        sec.columns.forEach(function (c) { if (c.type !== 'autodate') map[(sec.id.toUpperCase() + '_N_' + c.key.toUpperCase())] = { sec: sec.id, col: c.key }; });
      } else {
        sec.fields.forEach(function (f) { map[f.key.toUpperCase()] = { key: f.key }; });
      }
    });
    var n = 0, bad = 0;
    var values = {}, rows = {};
    text.split(/\r?\n/).forEach(function (line) {
      line = line.trim();
      if (!line || line.charAt(0) === '#') return;
      var eq = line.indexOf('=');
      if (eq < 0) { bad++; return; }
      var k = line.slice(0, eq).trim().toUpperCase();
      var v = line.slice(eq + 1).trim().replace(/^\ufeff/, '');
      var m = map[k];
      if (!m) {
        var rm = k.match(/^(RESOURCES|PERSONS)_(\d+)_(\w+)$/);
        if (rm) m = map[rm[1] + '_N_' + rm[3]];
        if (m && rm) {
          rows[m.sec] = rows[m.sec] || [];
          rows[m.sec][Number(rm[2]) - 1] = rows[m.sec][Number(rm[2]) - 1] || {};
          rows[m.sec][Number(rm[2]) - 1][m.col] = v;
          n++;
        } else bad++;
        return;
      }
      if (m.key) { values[m.key] = v; n++; }
      else bad++;
    });
    if (!n) { toast(U().tImportBad, 'warn'); return; }
    applyData({ values: values, rows: rows }, true);
    showAll = true;
    validateAll(true);
    saveDraft();
    toast(U().tImportOk(n) + (bad ? ' (' + (lang === 'pl' ? 'pominięto' : 'skipped') + ' ' + bad + ')' : ''), bad ? 'warn' : 'ok');
  }

  /* ---------------- PDF ---------------- */
  function generatePdf() {
    var res = validateAll(true);
    showAll = true;
    if (!res.ok) {
      toast(U().tInvalid, 'warn');
      var firstErr = document.querySelector('.is-invalid, .cell-invalid');
      if (firstErr) { firstErr.scrollIntoView({ behavior: 'smooth', block: 'center' }); var inp = firstErr.querySelector('input,select,textarea'); if (inp) inp.focus({ preventScroll: true }); }
      return;
    }
    var btn = $('btn-pdf'); btn.disabled = true;
    var d = collect();
    fetch('/api/generate-pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lang: lang, values: d.values, rows: d.rows, generatedAt: new Date().toISOString() })
    }).then(function (resp) {
      if (resp.status === 422) {
        return resp.json().then(function (j) {
          showAll = true; validateAll(true);
          toast(U().tInvalid, 'warn');
          var firstErr = document.querySelector('.is-invalid, .cell-invalid');
          if (firstErr) firstErr.scrollIntoView({ behavior: 'smooth', block: 'center' });
          throw new Error('invalid');
        });
      }
      if (!resp.ok) return resp.text().then(function (x) { throw new Error(x); });
      var cd = resp.headers.get('Content-Disposition') || '';
      var fu = cd.match(/filename\*=UTF-8''([^;]+)/i);
      var fm = cd.match(/filename="([^"]*)"/);
      return resp.blob().then(function (blob) {
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = fu ? decodeURIComponent(fu[1]) : (fm ? decodeURIComponent(fm[1]) : 'formularz_vpn.pdf');
        document.body.appendChild(a); a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 800);
        toast(U().tPdfOk + a.download, 'ok');
        saveClientFromForm();
      });
    }).catch(function (e) {
      if (e && e.message === 'invalid') return;
      toast(U().tPdfErr, 'warn');
    }).finally(function () {
      validateAll(true);
    });
  }

  /* ---------------- boot ---------------- */
  function boot() {
    try { lang = localStorage.getItem(LS_LANG) || 'pl'; } catch (e) { }
    fetch('form-schema.json').then(function (r) {
      if (!r.ok) throw new Error('schema ' + r.status);
      return r.json();
    }).then(function (s) {
      schema = s;
      buildForm();
      $('lang-pl').addEventListener('click', function () { setLang('pl'); });
      $('lang-en').addEventListener('click', function () { setLang('en'); });
      $('btn-clear').addEventListener('click', clearForm);
      $('btn-export').addEventListener('click', exportTxt);
      $('btn-import').addEventListener('click', function () { $('file-import').click(); });
      $('file-import').addEventListener('change', function (e) {
        var f = e.target.files[0]; if (!f) return;
        var reader = new FileReader();
        reader.onload = function () { importTxt(String(reader.result).replace(/^\ufeff/, '')); };
        reader.readAsText(f, 'utf-8');
        e.target.value = '';
      });
      $('btn-pdf').addEventListener('click', generatePdf);

      var had = loadDraft();
      $('lang-pl').classList.toggle('active', lang === 'pl');
      $('lang-en').classList.toggle('active', lang === 'en');
      document.documentElement.lang = lang;
      applyI18n();
      showAll = had;
      validateAll(had);
      renderClients();
      if (had) toast(U().tRestored, 'ok');

      // live "okres ważności" auto-column mirrors Excel formula =B26
      if (els.access_until) els.access_until.input.addEventListener('change', function () { updateAutoDates(); });
      updateAutoDates();
    }).catch(function (err) {
      $('form-root').innerHTML = '<p class="loading">Blad: ' + err.message + '</p>';
    });
  }

  function updateAutoDates() {
    var v = els.access_until ? els.access_until.input.value : '';
    document.querySelectorAll('.form-table').forEach(function (tbl) {
      var secId = tbl.closest('.section').id.replace('sec-', '');
      var sec = schema.sections.find(function (s) { return s.id === secId; });
      if (!sec) return;
      sec.columns.forEach(function (c, ci) {
        if (c.type !== 'autodate') return;
        tbl.querySelectorAll('tbody tr:not(.example) td:nth-child(' + (ci + 2) + ') span[data-auto]').forEach(function (sp) {
          var tr = sp.closest('tr');
          var ri = Number(tr.dataset.row);
          var active = rowHasValue(secId, ri);
          sp.textContent = active && v ? FV.fmtDate(v, lang) : '—';
        });
      });
    });
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
