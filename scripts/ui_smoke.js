/* One-off headless UI smoke test: renders the app in Puppeteer and exercises validation,
   language switching and localStorage. Not part of the runtime. */
'use strict';
const path = require('path');
const fs = require('fs');
const os = require('os');
const puppeteer = require('puppeteer');
const { createApp } = require('../server.js');

const ROOT = path.join(__dirname, '..');

function payloadValid() {
  return {
    values: {
      is_framework_contract: 'TAK', is_annex: 'NIE', is_order_to_framework: 'NIE',
      contract_number: 'UM-2026/15', contract_date: '2026-01-15',
      order_number: '', order_date: '',
      contract_parties: 'ORLEN S.A. i Firma Żabka Żółć Sp. z o.o.',
      contract_subject: 'Usługi serwisowe aplikacji',
      contract_validity_date: '2026-12-31',
      protected_info_access: 'NIE', it_security_opinion: 'TAK', it_security_person: 'Anna Przybylska',
      request_type: 'NOWY DOSTĘP',
      access_until: new Date(Date.now() + 90 * 864e5).toISOString().slice(0, 10),
      purpose: 'Serwis i utrzymanie systemów',
      work_scope: 'Prace diagnostyczne na serwerach aplikacyjnych.',
      company_name: 'Firma Żabka Żółć Sp. z o.o.',
      company_address: 'ul. Wesoła 12, 00-123 Warszawa',
      nip: '1111111111', share_capital: '50 000 PLN',
      krs_number: '0000123456', krs_court: 'Sąd Rejonowy dla m.st. Warszawy, XIII Wydział GW',
      representative: 'Jan Kowalczyk', contact_person: 'Piotr Nowak',
      contact_phone: '+48 600100200', contact_email: 'piotr.nowak@firma-zabka.example',
      applicant_name: 'Marta Wiśniewska', applicant_org_unit: 'Dział IT – Infrastruktura',
      access_acceptance: 'TAK'
    },
    rows: {
      resources: [
        { resource_service: 'BORLAPP01, RDP/3389', os: 'Windows', ip: '10.10.5.21', environment: 'PROD', perm_level: 'Użytkownik', purpose: 'Serwer aplikacyjny Vitay', modification: '' },
        {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}
      ],
      persons: [
        { full_name: 'Piotr Nowak', computer_model: 'Dell Latitude 5540, SN: XYZ789', phone: '600100200', email: 'piotr.nowak@firma-zabka.example', modification: '' },
        {}, {}, {}, {}, {}, {}, {}, {}, {}
      ]
    }
  };
}

(async () => {
  require('fs').mkdirSync(path.join(ROOT, 'app', 'shots'), { recursive: true });
  const app = createApp();
  const server = await new Promise(r => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const port = server.address().port;
  const browser = await puppeteer.launch({ args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage();
  page.on('pageerror', e => console.error('PAGEERROR:', e.message));
  page.on('console', m => { if (m.type() === 'error') console.error('CONSOLE:', m.text()); });

  const fail = [];
  const check = (name, cond) => { console.log((cond ? 'PASS' : 'FAIL') + '  ' + name); if (!cond) fail.push(name); };

  await page.goto('http://127.0.0.1:' + port + '/', { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => document.querySelectorAll('.field').length > 5, { timeout: 10000 });

  const d = payloadValid();

  // 1. field inventory matches schema
  const counts = await page.evaluate(() => ({
    fields: document.querySelectorAll('.field').length,
    tables: document.querySelectorAll('.form-table').length,
    selects: document.querySelectorAll('select').length,
    resRows: document.querySelectorAll('#sec-resources tbody tr:not(.example)').length,
    perRows: document.querySelectorAll('#sec-persons tbody tr:not(.example)').length
  }));
  check('renders all simple fields (30)', counts.fields === 30);
  check('renders both tables', counts.tables === 2);
  check('renders dropdowns', counts.selects >= 8);
  check('one visible row per table by default', counts.resRows === 1 && counts.perRows === 1);

  const isLocked = () => page.evaluate(() => document.getElementById('btn-pdf').classList.contains('btn-locked'));

  // 1b. the PDF button lives in the bottom action bar (user request: button at the very
  //     bottom of the page), never in the top toolbar; toolbar keeps only txt/clear buttons
  check('PDF button is in the bottom action bar', await page.evaluate(() => {
    const b = document.getElementById('btn-pdf');
    return !!b.closest('.form-actions') && !b.closest('.toolbar') &&
      document.querySelectorAll('.toolbar .btn').length === 3;
  }));

  // 2. empty form: PDF button locked (but clickable), required field shows error after blur
  check('PDF locked when empty', await isLocked());
  check('PDF button stays clickable when locked', await page.evaluate(() => !document.getElementById('btn-pdf').disabled));
  check('locked hint counts open items', await page.evaluate(() =>
    /Do uzupełnienia: \d+/.test(document.getElementById('pdf-hint').textContent)));
  await page.evaluate(() => {
    const i = document.getElementById('f_contract_number');
    i.focus(); i.blur();
  });
  check('blur on empty required shows error', await page.evaluate(() =>
    document.querySelector('[data-key="contract_number"]').classList.contains('is-invalid')));

  // 2b. clicking the locked button gives feedback: toast + focus jumps to a problem field
  await page.evaluate(() => document.getElementById('btn-pdf').click());
  await new Promise(r => setTimeout(r, 400));
  check('locked click toasts the reason', await page.evaluate(() =>
    [...document.querySelectorAll('.toast')].some(x => /Uzupełnij|Fill in/i.test(x.textContent))));
  check('locked click focuses first invalid field', await page.evaluate(() =>
    !!document.activeElement.closest && !!document.activeElement.closest('.is-invalid')));

  // 3. fill values programmatically with input events -> live validation
  await page.evaluate(v => {
    Object.keys(v).forEach(k => {
      const el = document.getElementById('f_' + k);
      if (!el) return;
      el.value = v[k];
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }, d.values);
  await page.evaluate(r => {
    ['resources', 'persons'].forEach(sec => r[sec].forEach((row, i) => {
      Object.keys(row).forEach(col => {
        const el = document.querySelector('[data-loc="' + sec + '[' + i + '].' + col + '"]');
        if (el) { el.value = row[col]; el.dispatchEvent(new Event('input', { bubbles: true })); }
      });
    }));
  }, d.rows);

  check('PDF unlocked when all valid', !(await isLocked()));
  check('valid field gets is-valid', await page.evaluate(() =>
    document.querySelector('[data-key="nip"]').classList.contains('is-valid')));

  // 4. break a field -> error appears live during typing
  await page.evaluate(() => {
    const el = document.getElementById('f_contact_email');
    el.value = 'zly-email';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  check('live email error on input', await page.evaluate(() => {
    const w = document.querySelector('[data-key="contact_email"]');
    return w.classList.contains('is-invalid') && /e-mail/.test(w.querySelector('.error').textContent);
  }));
  check('PDF locked again', await isLocked());
  await page.evaluate(() => {
    const el = document.getElementById('f_contact_email');
    el.value = 'piotr.nowak@firma-zabka.example';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });

  // 5. draft persists to localStorage
  await new Promise(r => setTimeout(r, 400));
  check('draft saved', await page.evaluate(() => !!localStorage.getItem('vpn_form_draft')));

  // 6. language switch keeps data, translates labels
  await page.click('#lang-en');
  check('EN keeps contract number', await page.evaluate(() => document.getElementById('f_contract_number').value) === 'UM-2026/15');
  check('EN translates labels', await page.evaluate(() =>
    document.querySelector('[data-key="contract_number"] label').textContent.indexOf('Contract number') >= 0));
  check('EN translates buttons', await page.evaluate(() =>
    document.getElementById('btn-pdf').textContent === 'Generate PDF'));

  // 7. reload restores draft + language
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForFunction(() => document.querySelectorAll('.field').length > 5, { timeout: 10000 });
  check('after F5: value restored', await page.evaluate(() => document.getElementById('f_company_name').value).then(v => v === 'Firma Żabka Żółć Sp. z o.o.'));
  check('after F5: lang restored', await page.evaluate(() => document.getElementById('lang-en').classList.contains('active')));

  // 8. conditional requirement: order fields required when order=TAK
  await page.click('#lang-pl');
  await page.evaluate(() => {
    const el = document.getElementById('f_is_order_to_framework');
    el.value = 'TAK';
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  check('conditional: order_number now required', await isLocked());
  await page.evaluate(() => {
    const el = document.getElementById('f_order_number');
    el.value = 'ZAM-2026-101';
    el.dispatchEvent(new Event('input', { bubbles: true }));
    const d2 = document.getElementById('f_order_date');
    d2.value = '2026-03-02';
    d2.dispatchEvent(new Event('input', { bubbles: true }));
  });
  check('conditional satisfied -> PDF unlocked', !(await isLocked()));

  // 9. TXT export triggers a download
  const dl = await page.evaluate(async () => {
    // spy: app uses <a download>.click(); detect anchor creation with a MutationObserver
    return await new Promise(res => {
      let seen = null;
      const obs = new MutationObserver(muts => muts.forEach(m => m.addedNodes.forEach(n => {
        if (n.tagName === 'A' && n.download) seen = n.download;
      })));
      obs.observe(document.body, { childList: true });
      document.getElementById('btn-export').click();
      setTimeout(() => { obs.disconnect(); res(seen); }, 600);
    });
  });
  check('TXT export filename ' + dl, !!dl && /^formularz_vpn_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}\.txt$/.test(dl));

  // 9b. TXT import round-trip (simulate chosen file via DataTransfer)
  const importTxtContent = [
    '# test',
    'CONTRACT_NUMBER=UM-IMPORT/7',
    'COMPANY_NAME=Import Sp. z o.o.',
    'NIP=1111111111',
    'RESOURCES_1_IP=10.9.9.9',
    'PERSONS_1_FULL_NAME=Adam Testowy',
    'UNKNOWN_KEY=x'
  ].join('\n');
  const imported = await page.evaluate(txt => {
    return new Promise(res => {
      const dt = new DataTransfer();
      dt.items.add(new File([txt], 'import.txt', { type: 'text/plain' }));
      const fi = document.getElementById('file-import');
      fi.files = dt.files;
      fi.dispatchEvent(new Event('change'));
      setTimeout(() => res({
        cn: document.getElementById('f_contract_number').value,
        co: document.getElementById('f_company_name').value,
        ip: document.querySelector('[data-loc="resources[0].ip"]').value,
        pn: document.querySelector('[data-loc="persons[0].full_name"]').value
      }), 700);
    });
  }, importTxtContent);
  check('TXT import fills fields', imported.cn === 'UM-IMPORT/7' && imported.co === 'Import Sp. z o.o.' && imported.ip === '10.9.9.9' && imported.pn === 'Adam Testowy');

  // 9c. generate PDF via UI click -> real browser download lands on disk, client chip appears
  // refill all simple values (import wiped some)
  await page.evaluate(v => {
    Object.keys(v).forEach(k => {
      const el = document.getElementById('f_' + k);
      if (!el) return;
      el.value = v[k];
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }, d.values);
  await page.evaluate(() => {
    document.getElementById('f_contract_number').value = 'UM-UI-7';
    document.getElementById('f_contract_number').dispatchEvent(new Event('input', { bubbles: true }));
    document.getElementById('f_nip').value = '1111111111';
    document.getElementById('f_nip').dispatchEvent(new Event('input', { bubbles: true }));
  });
  check('unlocked hint says ready', await page.evaluate(() =>
    /Gotowe|Ready/.test(document.getElementById('pdf-hint').textContent)));

  const dlDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vpn-dl-'));
  const cdp = await page.createCDPSession();
  await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: dlDir });
  await page.evaluate(() => document.getElementById('btn-pdf').click());

  let downloaded = null;
  for (let i = 0; i < 40 && !downloaded; i++) {
    await new Promise(r => setTimeout(r, 500));
    const pdfs = fs.readdirSync(dlDir).filter(f => f.endsWith('.pdf'));
    if (pdfs.length) downloaded = pdfs[0];
  }
  const dlPath = downloaded && path.join(dlDir, downloaded);
  const dlBuf = dlPath && fs.readFileSync(dlPath);
  check('PDF download reaches disk (' + downloaded + ')', !!dlBuf && dlBuf.length > 1000 && dlBuf.slice(0, 5).toString() === '%PDF-');
  check('downloaded name has contract number', !!downloaded && /^UM-UI-7\+/.test(downloaded));
  await cdp.detach().catch(() => { });

  await new Promise(r => setTimeout(r, 300));
  const st = await page.evaluate(() => ({
    locked: document.getElementById('btn-pdf').classList.contains('btn-locked'),
    invalid: [...document.querySelectorAll('.field.is-invalid')].map(w => w.dataset.key + ':' + w.querySelector('.error').textContent),
    cellInvalid: [...document.querySelectorAll('td.cell-invalid')].length,
    toasts: [...document.querySelectorAll('.toast')].map(x => x.textContent),
    rowInfo: [...document.querySelectorAll('.sec-rows')].map(x => x.textContent)
  }));
  console.log('9c state:', JSON.stringify(st, null, 1));
  await page.waitForFunction(() => {
    try { return (JSON.parse(localStorage.getItem('vpn_saved_clients')) || []).length >= 1; } catch (e) { return false; }
  }, { timeout: 20000 }).catch(() => { });
  const chipOk = await page.evaluate(() => !document.getElementById('clients-card').hidden);
  check('client chip visible after PDF', chipOk);

  // 10. clear resets (clients kept)
  await page.evaluate(() => document.getElementById('btn-clear').click());
  await new Promise(r => setTimeout(r, 400));
  check('clear empties fields', await page.evaluate(() => document.getElementById('f_company_name').value === ''));
  check('clear removes draft', await page.evaluate(() => localStorage.getItem('vpn_form_draft') === null));
  check('clear keeps clients', await page.evaluate(() => !document.getElementById('clients-card').hidden));

  // 10b. table row add / remove
  const rowCount = sec => page.evaluate(s => document.querySelectorAll('#sec-' + s + ' tbody tr:not(.example)').length, sec);
  check('clear leaves a single row per table', (await rowCount('resources')) === 1 && (await rowCount('persons')) === 1);
  await page.evaluate(() => {
    document.getElementById('add-resources').click();
    const set = (loc, v) => {
      const el = document.querySelector('[data-loc="' + loc + '"]');
      el.value = v; el.dispatchEvent(new Event('input', { bubbles: true }));
    };
    set('resources[1].resource_service', 'TESTAPP9, HTTP/80');
    set('resources[1].os', 'Linux');
    set('resources[1].ip', '10.0.0.9');
    set('resources[1].environment', 'TEST');
    set('resources[1].perm_level', 'Użytkownik');
    set('resources[1].purpose', 'Test przesuwania wierszy');
    document.querySelector('#sec-resources tbody tr[data-row="0"] .row-del').click(); // remove the empty first row
  });
  await new Promise(r => setTimeout(r, 400));
  check('add row grows, delete shifts data up', (await rowCount('resources')) === 1 &&
    await page.evaluate(() => document.querySelector('[data-loc="resources[0].ip"]').value) === '10.0.0.9');
  await page.evaluate(() => document.querySelector('#sec-resources tbody tr[data-row="0"] .row-del').click());
  check('cannot delete the last visible row', (await rowCount('resources')) === 1);
  await page.evaluate(() => document.getElementById('add-persons').click());
  await new Promise(r => setTimeout(r, 400));
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForFunction(() => document.querySelectorAll('.field').length > 5, { timeout: 10000 });
  check('visible row count survives F5', (await rowCount('persons')) === 2 && (await rowCount('resources')) === 1);

  await page.screenshot({ path: path.join(ROOT, 'app', 'shots', 'ui.png'), fullPage: true });

  await browser.close();
  server.close();
  console.log(fail.length ? 'SMOKE FAILS: ' + fail.join(' | ') : 'ALL SMOKE CHECKS PASSED');
  process.exit(fail.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
