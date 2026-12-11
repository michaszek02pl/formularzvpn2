/* ORLEN VPN form – Express backend with Puppeteer PDF generation. */
'use strict';

const path = require('path');
const fs = require('fs');
const os = require('os');
const express = require('express');
const puppeteer = require('puppeteer');

const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const PDF_DIR = path.join(ROOT, 'generated_pdfs');
const PORT = Number(process.env.PORT || 33001);

const FV = require(path.join(PUBLIC, 'js', 'validator.js'));
const pdfTemplate = require(path.join(ROOT, 'lib', 'pdf-template.js'));

function loadSchema() {
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'form-schema.json'), 'utf8'));
}

const LOGO_URI = 'data:image/png;base64,' + fs.readFileSync(path.join(PUBLIC, 'orlen.png')).toString('base64');

function findSystemChrome() {
  if (process.env.PUPPETEER_EXECUTABLE_PATH && fs.existsSync(process.env.PUPPETEER_EXECUTABLE_PATH)) {
    return process.env.PUPPETEER_EXECUTABLE_PATH;
  }
  const candidates = [
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium'
  ];
  return candidates.find(p => fs.existsSync(p));
}

let browserPromise = null;
let currentBrowser = null;
function getBrowser() {
  if (!browserPromise) {
    const opts = {
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'],
      // puppeteer installs SIGTERM/SIGINT handlers by default; those swallow signals
      // and let the process survive a kill while the HTTP server keeps running.
      // installShutdown() below does the cleanup instead.
      handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false
    };
    const sys = findSystemChrome();
    if (sys) opts.executablePath = sys;
    browserPromise = puppeteer.launch(opts).then(browser => {
      currentBrowser = browser;
      // a crashed/idle-killed Chrome must not poison the server: drop the cache and reconnect lazily
      browser.on('disconnected', () => {
        if (currentBrowser === browser) { currentBrowser = null; browserPromise = null; }
      });
      return browser;
    }).catch(err => {
      browserPromise = null;
      currentBrowser = null;
      throw err;
    });
  }
  return browserPromise;
}

/* filename: [numer umowy]+[nazwa klienta]+[data].pdf with safe members, '+' kept as separator */
function sanitizeMember(s, fallback) {
  let v = String(s || '').trim() || fallback;
  v = v.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-');
  v = v.replace(/\s+/g, '_');
  v = v.replace(/^\.+/, '');
  return v.slice(0, 120) || fallback;
}
function buildFileName(values, when) {
  const contract = sanitizeMember(values.contract_number, 'VPN');
  const client = sanitizeMember(values.company_name, 'Klient');
  const date = when.getFullYear() + '-' +
    String(when.getMonth() + 1).padStart(2, '0') + '-' +
    String(when.getDate()).padStart(2, '0');
  return contract + '+' + client + '+' + date + '.pdf';
}

function plDate(d) {
  const p = n => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}

async function renderOnce(html) {
  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    await page.setContent(html, { waitUntil: 'networkidle0' });
    return await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: { top: '14mm', bottom: '16mm', left: '12mm', right: '12mm' }
    });
  } finally {
    await page.close().catch(() => { });
  }
}

async function generatePdf(payload) {
  const schema = loadSchema();
  const lang = payload.lang === 'en' ? 'en' : 'pl';
  const html = pdfTemplate.render({
    schema,
    payload,
    lang,
    logoDataUri: LOGO_URI,
    generatedLabel: plDate(new Date(payload.generatedAt || Date.now())),
    FV
  });
  try {
    return await renderOnce(html);
  } catch (e) {
    // browser may have died since the last call: close leftovers and retry with a fresh one
    const stale = currentBrowser;
    browserPromise = null;
    currentBrowser = null;
    if (stale) await stale.close().catch(() => { });
    return await renderOnce(html);
  }
}

function createApp() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));
  // schema route must win over static (a stale public/ copy must never shadow the live file)
  app.get('/form-schema.json', (req, res) => res.sendFile(path.join(ROOT, 'form-schema.json')));
  app.use(express.static(PUBLIC));
  app.get('/api/health', (req, res) => res.json({ ok: true }));

  app.post('/api/generate-pdf', async (req, res) => {
    const payload = req.body || {};
    try {
      const check = FV.validate(loadSchema(), payload);
      if (!check.ok) {
        return res.status(422).json({ ok: false, errors: check.errors });
      }
      const buf = await generatePdf(payload);
      const fname = buildFileName(payload.values || {}, new Date());
      fs.mkdirSync(PDF_DIR, { recursive: true });
      fs.writeFileSync(path.join(PDF_DIR, fname), buf);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Length', buf.length);
      res.setHeader('Content-Disposition',
        'attachment; filename="' + fname.replace(/[^\x20-\x7e]/g, '-') + '"; filename*=UTF-8\'\'' + encodeURIComponent(fname));
      return res.end(buf);
    } catch (e) {
      console.error('[generate-pdf]', e);
      return res.status(500).json({ ok: false, error: String(e.message || e) });
    }
  });

  return app;
}

/* ---- screenshot mode for headless checks: node server.js --screenshot file.png ---- */
async function screenshotMode(file) {
  const app = createApp();
  const server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const urlPort = server.address().port;
  try {
    const browser = await getBrowser();
    const page = await browser.newPage();
    await page.setViewport({ width: 1650, height: 900, deviceScaleFactor: 1 });
    await page.goto('http://127.0.0.1:' + urlPort + '/', { waitUntil: 'networkidle0' });
    await page.waitForFunction(() => !document.querySelector('.loading') && document.querySelectorAll('.field').length > 5, { timeout: 15000 });
    fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
    await page.screenshot({ path: file, fullPage: true });
    console.log('screenshot saved:', path.resolve(file));
  } finally {
    await browserPromise.then(b => b.close()).catch(() => { });
    server.close();
  }
  process.exit(0);
}

/* graceful shutdown so a killed server never lingers with the port bound */
function installShutdown(server) {
  let closing = false;
  const shutdown = async () => {
    if (closing) return;
    closing = true;
    const timer = setTimeout(() => process.exit(0), 3000);
    timer.unref();
    try { server.close(); } catch (e) { }
    try { if (currentBrowser) await currentBrowser.close(); } catch (e) { }
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

const args = process.argv.slice(2);
const shotIdx = args.indexOf('--screenshot');
if (shotIdx >= 0) {
  screenshotMode(args[shotIdx + 1] || path.join(ROOT, 'app', 'shots', 'now.png'));
} else if (require.main === module) {
  const srv = createApp().listen(PORT, () => {
    console.log('Formularz VPN: http://localhost:' + PORT + ' (PDFy: ' + PDF_DIR + ')');
  });
  installShutdown(srv);
  srv.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error('Port ' + PORT + ' jest zajety przez inna aplikacje. Zamknij ja lub uruchom serwer z innym portem, np. PORT=33002 npm start');
    } else {
      console.error(err);
    }
    process.exit(1);
  });
}

module.exports = { createApp, generatePdf, buildFileName, sanitizeMember };
