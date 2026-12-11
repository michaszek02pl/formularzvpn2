/* Shared schema-driven validator (UMD: browser + Node). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FormValidator = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/;
  var HOSTNAME_RE = /^(?=.{1,253}$)([a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;
  var NIP_WEIGHTS = [6, 5, 7, 2, 3, 4, 5, 6, 7];

  function digits(v) { return String(v).replace(/[^\d]/g, ''); }

  function isIPv4(s) {
    var p = s.split('.');
    if (p.length !== 4) return false;
    return p.every(function (x) { return /^\d{1,3}$/.test(x) && Number(x) <= 255 && String(Number(x)) === x; });
  }

  var rules = {
    email: function (v) { return EMAIL_RE.test(v); },
    phone: function (v) {
      var d = digits(v);
      if (/^\s*\+/.test(v)) return d.length === 11 && d.slice(0, 2) === '48';
      return d.length === 9 || (d.length === 11 && d.slice(0, 2) === '48');
    },
    nip: function (v) {
      var d = digits(v);
      if (d.length !== 10) return false;
      var sum = 0;
      for (var i = 0; i < 9; i++) sum += NIP_WEIGHTS[i] * Number(d[i]);
      var chk = sum % 11;
      if (chk === 10) return false;
      return chk === Number(d[9]);
    },
    krs: function (v) { return digits(v).length === 10; },
    ip: function (v) {
      var s = v.trim();
      var cidr = s.split('/');
      if (isIPv4(cidr[0])) return cidr.length === 1 || (/^\d{1,2}$/.test(cidr[1]) && Number(cidr[1]) <= 32);
      if (cidr.length > 1) return false;
      if (/^[0-9.]+$/.test(s)) return false; // numeric-looking, not a valid IPv4
      return s.length <= 253 && HOSTNAME_RE.test(s);
    },
    contractNo: function (v) { return v.length >= 3 && /[A-Za-z0-9]/.test(v) && /^[A-Za-z0-9À-żąćęłńóśźżĄĆĘŁŃÓŚŹŻ\s\/\-\.,]*$/.test(v); },
    personName: function (v) { return v.trim().length >= 3 && /\S+\s+\S+/.test(v.trim()); },
    money: function (v) { return /\d/.test(v) && /^[0-9\s\u00a0.,\u00a0]*[A-Za-z]{0,4}[0-9\s.,]*$/.test(v.trim()); },
    dateMin2000: function (v) { return !isNaN(Date.parse(v)) && Date.parse(v) >= Date.parse('2000-01-01'); },
    accessUntil: function (v) {
      var t = new Date(); var today = new Date(t.getFullYear(), t.getMonth(), t.getDate());
      var max = new Date(today.getTime() + 366 * 86400000);
      var d = new Date(v + 'T00:00:00');
      return !isNaN(d.getTime()) && d > today && d <= max;
    }
  };

  function empty(v) { return v === undefined || v === null || String(v).trim() === ''; }

  function fmtDate(v, lang) {
    if (empty(v)) return '';
    var d = new Date(v + 'T00:00:00');
    if (isNaN(d.getTime())) return v;
    var p = function (n) { return n < 10 ? '0' + n : '' + n; };
    return lang === 'en'
      ? d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate())
      : d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  function listLabel(schema, field, value, lang) {
    if (empty(value)) return '';
    var L = schema.lists[field.list];
    if (!L) return value;
    var i = L.values.indexOf(value);
    return i >= 0 ? L[lang][i] : value;
  }

  function displayValue(schema, field, value, lang, allValues) {
    if (field.type === 'select') return listLabel(schema, field, value, lang);
    if (field.type === 'date' || field.type === 'autodate') {
      var v = field.type === 'autodate' ? (allValues && allValues.access_until) : value;
      return fmtDate(v, lang);
    }
    return String(value == null ? '' : value);
  }

  /**
   * Validate a single simple field against its schema entry.
   * Returns null when OK, or a message key when invalid.
   */
  function fieldError(schema, field, value, allValues) {
    var v = empty(value) ? '' : String(value).trim();
    if (field.required && v === '') return 'required';
    if (field.requiredWhen && v === '') {
      var dep = String(allValues[field.requiredWhen.key] || '');
      if (dep === field.requiredWhen.equals) return 'requiredWhen';
    }
    if (v === '') return null;
    if (field.validation === 'accessUntil' || field.validation === 'dateMin2000') {
      if (isNaN(Date.parse(v))) return 'date';
    }
    if (field.validation && rules[field.validation] && !rules[field.validation](v)) return field.validation;
    return null;
  }

  /** Validate full payload {values:{}, rows:{sectionId:[{col:''}]}}. Returns {ok, errors:{loc:msgKey}} */
  function validate(schema, payload) {
    var values = (payload && payload.values) || {};
    var rows = (payload && payload.rows) || {};
    var errors = {};
    schema.sections.forEach(function (sec) {
      if (sec.type === 'table') {
        var list = rows[sec.id] || [];
        var anyActive = false;
        list.forEach(function (row, ri) {
          if (!row) return;
          var filled = sec.columns.some(function (c) {
            return c.type !== 'autodate' && !empty(row[c.key]);
          });
          if (!filled) return;
          anyActive = true;
          sec.columns.forEach(function (c) {
            var v = empty(row[c.key]) ? '' : String(row[c.key]).trim();
            if (c.requiredInActiveRow && v === '') errors[sec.id + '[' + ri + '].' + c.key] = 'requiredInRow';
            if (c.requiredInActiveRowWhen && v === '') {
              if (String(values[c.requiredInActiveRowWhen.key] || '') === c.requiredInActiveRowWhen.equals) {
                errors[sec.id + '[' + ri + '].' + c.key] = 'requiredWhen';
              }
            }
            if (v !== '' && c.validation && rules[c.validation] && !rules[c.validation](v)) {
              errors[sec.id + '[' + ri + '].' + c.key] = c.validation;
            }
          });
        });
        if (!anyActive && (sec.minActiveRows || 0) > 0) errors[sec.id] = 'sectionNeedsRow';
      } else {
        (sec.fields || []).forEach(function (f) {
          var e = fieldError(schema, f, values[f.key], values);
          if (e) errors[f.key] = e;
        });
      }
    });
    return { ok: Object.keys(errors).length === 0, errors: errors };
  }

  return {
    validate: validate,
    fieldError: fieldError,
    displayValue: displayValue,
    listLabel: listLabel,
    fmtDate: fmtDate,
    empty: empty,
    rules: rules
  };
});
