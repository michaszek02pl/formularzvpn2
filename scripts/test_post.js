/* One-off backend test: POST /api/generate-pdf (valid + invalid), verify response and file. */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const PORT = process.env.PORT || 33001;
const BASE = 'http://127.0.0.1:' + PORT;

function payload() {
  return {
    lang: 'pl',
    values: {
      is_framework_contract: 'TAK', is_annex: 'NIE', is_order_to_framework: 'TAK',
      contract_number: 'UM/2026 15', contract_date: '2026-01-15',
      order_number: 'ZAM-2026-101', order_date: '2026-03-02',
      contract_parties: 'ORLEN S.A. i „Żółć i Wspólnicy” Sp. z o.o.',
      contract_subject: 'Serwis systemów teleinformatycznych — utrzymanie ciągłości',
      contract_validity_date: '2026-12-31',
      protected_info_access: 'TAK', it_security_opinion: 'TAK', it_security_person: 'Anna Przybylska-Łąk',
      request_type: 'MODYFIKACJA DOSTĘPU',
      access_until: new Date(Date.now() + 120 * 864e5).toISOString().slice(0, 10),
      purpose: 'Przegląd i modernizacja środowiska testerskiego',
      work_scope: 'Prace diagnostyczne na serwerach aplikacyjnych;\nmigracja kont pocztowych;\nrównoległe testy obciążeniowe.',
      company_name: 'Żółć i Wspólnicy Sp. z o.o.',
      company_address: 'ul. Wesoła 12, 00-123 Warszawa',
      nip: '1111111111', share_capital: '50 000 PLN',
      krs_number: '0000123456', krs_court: 'Sąd Rejonowy dla m.st. Warszawy, XIII Wydział Gospodarczy KRS',
      representative: 'Jan Kowalczyk', contact_person: 'Piotr Nowak-Ślązak',
      contact_phone: '+48 600100200', contact_email: 'piotr.nowak@zolc.example',
      applicant_name: 'Marta Wiśniewska', applicant_org_unit: 'Dział IT – Infrastruktura',
      access_acceptance: 'TAK'
    },
    rows: {
      resources: [
        { resource_service: 'BORLAPP01, RDP/3389', os: 'Windows', ip: '10.10.5.21', environment: 'PROD', perm_level: 'Użytkownik', purpose: 'Serwer aplikacyjny „Witaj”', modification: 'Dodanie' },
        { resource_service: 'BORLORACLE02, SQL/1521', os: 'Linux', ip: '172.16.4.9/24', environment: 'TEST', perm_level: 'Administrator', purpose: 'Baza danych Oracle', modification: 'Bez zmian' },
        {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}, {}
      ],
      persons: [
        { full_name: 'Piotr Nowak-Ślązak', computer_model: 'Dell Latitude 5540, SN: ŻĄB123', phone: '+48 600100200', email: 'piotr.nowak@zolc.example', modification: 'Dodanie' },
        {}, {}, {}, {}, {}, {}, {}, {}, {}
      ]
    },
    generatedAt: new Date().toISOString()
  };
}

(async () => {
  // 1. invalid payload -> 422 with field errors
  const bad = payload();
  bad.values.nip = '1234567890';
  bad.values.contract_number = '';
  let resp = await fetch(BASE + '/api/generate-pdf', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(bad)
  });
  const j = await resp.json();
  console.log('invalid:', resp.status, JSON.stringify(j.errors));
  if (resp.status !== 422 || !j.errors.nip || !j.errors.contract_number) { console.error('EXPECTED 422 with nip+contract errors'); process.exit(1); }

  // 2. valid PL payload with diacritics -> PDF saved + served
  const p = payload();
  resp = await fetch(BASE + '/api/generate-pdf', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p)
  });
  const ct = resp.headers.get('content-type');
  const cd = resp.headers.get('content-disposition');
  const buf = Buffer.from(await resp.arrayBuffer());
  console.log('valid:', resp.status, ct);
  console.log('content-disposition:', cd);
  if (resp.status !== 200 || !buf.subarray(0, 5).toString().includes('%PDF') || buf.length < 5000) {
    console.error('BAD PDF RESPONSE'); process.exit(1);
  }
  // 3. file on disk
  const dir = path.join(ROOT, 'generated_pdfs');
  const files = fs.readdirSync(dir);
  console.log('generated_pdfs:', JSON.stringify(files));
  const match = cd && cd.match(/filename\*=UTF-8''([^;]+)/);
  const fname = decodeURIComponent(match[1]);
  const fpath = path.join(dir, fname);
  if (!fs.existsSync(fpath)) { console.error('FILE NOT ON DISK:', fname); process.exit(1); }
  const disk = fs.readFileSync(fpath);
  console.log('disk file:', fname, disk.length, 'bytes',
    'name-rule ok:', /^\S+\+\S+\+\d{4}-\d{2}-\d{2}\.pdf$/.test(fname) && !/[/\\\s]/.test(fname));
  if (!/^\S+\+\S+\+\d{4}-\d{2}-\d{2}\.pdf$/.test(fname)) process.exit(1);

  // 4. English variant renders too
  p.lang = 'en';
  resp = await fetch(BASE + '/api/generate-pdf', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p)
  });
  const b2 = Buffer.from(await resp.arrayBuffer());
  console.log('EN pdf:', resp.status, b2.length, 'bytes');

  console.log('BACKEND TESTS OK');
})().catch(e => { console.error(e); process.exit(1); });
