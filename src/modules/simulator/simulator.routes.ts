// Smart Pay phone simulator - a web page that plays the patient's phone,
// the same way the Africa's Talking sandbox has a web "phone simulator".
// Open https://<backend>/simulator in any phone browser, type the
// patient's number, and payment prompts sent from reception (mobile money
// or bank) pop up there: the patient enters a PIN and gets an SMS-style
// confirmation. No real money moves.
//
// The script is served as its own file (/simulator/app.js) because the
// security headers (helmet) block inline scripts.

import { Router } from 'express';

const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<meta name="theme-color" content="#111827">
<title>Smart Pay Phone Simulator</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; background: #0b1220; color: #0f172a; min-height: 100vh; display: flex; justify-content: center; }
  .phone { width: 100%; max-width: 420px; min-height: 100vh; background: #f1f5f9; display: flex; flex-direction: column; }
  .status { background: #111827; color: #cbd5e1; font-size: 12px; padding: 8px 16px; display: flex; justify-content: space-between; }
  .top { background: #111827; color: #fff; padding: 6px 18px 18px; }
  .top h1 { margin: 0; font-size: 20px; }
  .top p { margin: 4px 0 0; font-size: 12px; color: #94a3b8; }
  main { padding: 16px; display: flex; flex-direction: column; gap: 14px; }
  .card { background: #fff; border-radius: 14px; padding: 18px; display: flex; flex-direction: column; gap: 10px; }
  .card h2 { margin: 0; font-size: 17px; }
  .muted { color: #475569; font-size: 13px; line-height: 1.45; margin: 0; }
  input { font: inherit; font-size: 17px; border: 1px solid #cbd5e1; border-radius: 10px; padding: 12px; width: 100%; color: #0f172a; background: #fff; }
  button { font: inherit; font-weight: 700; font-size: 15px; border-radius: 10px; min-height: 48px; border: 0; cursor: pointer; padding: 0 16px; }
  .primary { background: #2563eb; color: #fff; }
  .row { display: flex; align-items: center; justify-content: space-between; background: #fff; border-radius: 12px; padding: 0 14px; min-height: 52px; font-weight: 700; }
  .link { background: none; color: #2563eb; min-height: 40px; padding: 0 6px; }
  .waiting { background: #fff; border-radius: 14px; padding: 24px; text-align: center; color: #475569; font-size: 14px; }
  .waiting.ok { background: #ecfdf5; color: #065f46; border: 1px solid #a7f3d0; }
  .waiting.bad { background: #fef2f2; color: #991b1b; border: 1px solid #fecaca; }
  .waiting .big { font-size: 30px; line-height: 1; margin-bottom: 8px; }
  #statusTitle { font-weight: 600; }
  .spinner { width: 26px; height: 26px; border: 3px solid #dbeafe; border-top-color: #2563eb; border-radius: 50%; margin: 0 auto 10px; animation: spin 0.9s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  .overlay { position: fixed; inset: 0; background: rgba(15,23,42,.55); display: none; align-items: center; justify-content: center; padding: 18px; }
  .overlay.show { display: flex; }
  .prompt { width: 100%; max-width: 380px; background: #fff; border-radius: 16px; overflow: hidden; box-shadow: 0 12px 40px rgba(0,0,0,.35); animation: pop .18s ease-out; }
  @keyframes pop { from { transform: scale(.92); opacity: 0; } to { transform: scale(1); opacity: 1; } }
  .prompt header { padding: 14px 16px; font-weight: 800; font-size: 16px; }
  .prompt .body { padding: 16px; display: flex; flex-direction: column; gap: 10px; }
  .prompt .q { font-size: 16px; font-weight: 600; line-height: 1.45; margin: 0; }
  .pin { font-size: 26px; letter-spacing: 14px; text-align: center; }
  .actions { display: flex; gap: 10px; }
  .actions button { flex: 1; }
  .cancel { background: #fff; color: #334155; border: 1px solid #cbd5e1; }
  .error { color: #b91c1c; font-size: 13px; text-align: center; margin: 0; min-height: 1em; }
  h3 { margin: 6px 0 0; font-size: 13px; color: #475569; }
  .sms { background: #dcfce7; border-radius: 14px; border-top-left-radius: 4px; padding: 12px; max-width: 92%; }
  .sms.failed { background: #fee2e2; }
  .sms small { display: block; font-weight: 700; color: #475569; margin-bottom: 4px; font-size: 11px; }
  .sms div { font-size: 14px; line-height: 1.45; }
  .hidden { display: none !important; }
</style>
</head>
<body>
<div class="phone">
  <div class="status"><span id="clock"></span><span>Smart Pay ▮▮▮ 4G</span></div>
  <div class="top">
    <h1>Phone simulator</h1>
    <p>Smart Pay demo gateway · no real money moves</p>
  </div>
  <main>
    <section id="setup" class="card">
      <h2>Which phone is this?</h2>
      <p class="muted">Type the patient's phone number, the same one reception enters at the hospital when sending a payment.</p>
      <input id="phoneInput" type="tel" inputmode="tel" placeholder="e.g. 0971234567" autocomplete="off">
      <button id="useNumber" class="primary">Use this number</button>
      <p id="setupError" class="error"></p>
    </section>

    <section id="home" class="hidden">
      <div class="row"><span id="phoneLabel"></span><button id="change" class="link">Change</button></div>
      <div id="statusBox" class="waiting" style="margin-top:14px"><div id="statusIcon" class="spinner"></div><div id="statusTitle">Waiting for a payment request…</div><div id="statusSub" class="muted" style="font-size:12px;margin-top:4px"></div></div>
      <p id="homeError" class="error"></p>
      <h3 id="msgTitle" class="hidden">Messages</h3>
      <div id="messages" style="display:flex;flex-direction:column;gap:10px"></div>
    </section>
  </main>
</div>

<div id="overlay" class="overlay">
  <div class="prompt">
    <header id="brand"></header>
    <div class="body">
      <p id="question" class="q"></p>
      <label class="muted" for="pin">Enter PIN</label>
      <input id="pin" class="pin" type="password" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="••••">
      <p id="promptError" class="error"></p>
      <div class="actions">
        <button id="cancelBtn" class="cancel">Cancel</button>
        <button id="sendBtn">Send</button>
      </div>
    </div>
  </div>
</div>
<script src="/simulator/app.js"></script>
</body>
</html>`;

const SCRIPT = `(function () {
  var API = '/api/v1/payment-gateway/phone';
  var KEY = 'smartPaySimulatorPhone';
  var BRANDS = {
    AIRTEL_MONEY: { name: 'Airtel Money', bg: '#E30613', fg: '#ffffff' },
    MTN_MONEY: { name: 'MTN MoMo', bg: '#FFCB05', fg: '#1a1a1a' },
    BANK: { name: 'Bank approval', bg: '#0f3d91', fg: '#ffffff' }
  };
  var phone = '';
  var current = null;
  var shown = {};
  var timer = null;
  var $ = function (id) { return document.getElementById(id); };

  function brand(p) { return p.method === 'CARD' ? BRANDS.BANK : (p.network === 'MTN_MONEY' ? BRANDS.MTN_MONEY : BRANDS.AIRTEL_MONEY); }
  function money(n) { return 'K' + Number(n).toFixed(2); }
  function tick() { $('clock').textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }
  tick(); setInterval(tick, 30000);

  function store(v) { try { v ? localStorage.setItem(KEY, v) : localStorage.removeItem(KEY); } catch (e) {} }
  function saved() { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } }

  function showHome() {
    $('setup').classList.add('hidden');
    $('home').classList.remove('hidden');
    $('phoneLabel').textContent = '📱 0' + phone.slice(-9);
    poll();
    clearInterval(timer);
    timer = setInterval(poll, 3000);
  }

  function showSetup() {
    clearInterval(timer);
    $('home').classList.add('hidden');
    $('setup').classList.remove('hidden');
    $('overlay').classList.remove('show');
  }

  function render(list) {
    var box = $('messages');
    box.innerHTML = '';
    var done = list.filter(function (p) { return p.status !== 'PENDING' && p.message; });
    $('msgTitle').classList.toggle('hidden', done.length === 0);
    done.forEach(function (p) {
      var el = document.createElement('div');
      el.className = 'sms' + (p.status === 'FAILED' ? ' failed' : '');
      var s = document.createElement('small');
      s.textContent = brand(p).name + ' · ' + new Date(p.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      var d = document.createElement('div');
      d.textContent = p.message;
      el.appendChild(s); el.appendChild(d); box.appendChild(el);
    });

    var pending = list.filter(function (p) { return p.status === 'PENDING'; })[0];
    var last = done[done.length - 1];
    var newest = done.reduce(function (a, p) { return !a || new Date(p.updatedAt || p.createdAt) > new Date(a.updatedAt || a.createdAt) ? p : a; }, null);
    last = newest || last;
    var recent = last && (Date.now() - new Date(last.updatedAt || last.createdAt).getTime() < 2 * 60 * 1000);
    var sb = $('statusBox'), si = $('statusIcon');
    if (pending) {
      sb.className = 'waiting'; si.className = 'spinner'; si.textContent = '';
      $('statusTitle').textContent = 'Payment request received - enter your PIN';
      $('statusSub').textContent = '';
    } else if (recent && last.status === 'SUCCESS') {
      sb.className = 'waiting ok'; si.className = 'big'; si.textContent = '\u2705';
      $('statusTitle').textContent = 'Payment confirmed';
      $('statusSub').textContent = money(last.amount) + ' paid. See the message below. Ready for the next request.';
    } else if (recent) {
      sb.className = 'waiting bad'; si.className = 'big'; si.textContent = '\u274C';
      $('statusTitle').textContent = 'Payment not completed';
      $('statusSub').textContent = 'Nothing was taken from this phone. Ready for the next request.';
    } else {
      sb.className = 'waiting'; si.className = 'spinner'; si.textContent = '';
      $('statusTitle').textContent = 'Waiting for a payment request…';
      $('statusSub').textContent = '';
    }
    if (pending && (!current || current.id !== pending.id)) openPrompt(pending);
    if (!pending && current) closePrompt();
  }

  function openPrompt(p) {
    current = p;
    var b = brand(p);
    $('brand').textContent = b.name;
    $('brand').style.background = b.bg;
    $('brand').style.color = b.fg;
    $('sendBtn').style.background = b.bg;
    $('sendBtn').style.color = b.fg;
    $('question').textContent = p.method === 'CARD'
      ? 'Approve payment of ' + money(p.amount) + ' from account ****' + (p.accountLast4 || '') + ' to ' + p.merchant + '?'
      : 'Pay ' + money(p.amount) + ' to ' + p.merchant + '?';
    $('pin').value = '';
    $('promptError').textContent = '';
    $('overlay').classList.add('show');
    if (!shown[p.id] && navigator.vibrate) navigator.vibrate([300, 120, 300]);
    shown[p.id] = true;
    setTimeout(function () { $('pin').focus(); }, 150);
  }

  function closePrompt() { current = null; $('overlay').classList.remove('show'); }

  function poll() {
    if (!phone) return;
    fetch(API + '/' + encodeURIComponent(phone) + '/prompts', { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (j) { $('homeError').textContent = ''; render(j.data || []); })
      .catch(function () { $('homeError').textContent = 'No network. Retrying…'; });
  }

  function respond(approve) {
    if (!current) return;
    var pin = $('pin').value;
    if (approve && !/^\\d{4}$/.test(pin)) { $('promptError').textContent = 'Enter your 4-digit PIN.'; return; }
    $('sendBtn').disabled = $('cancelBtn').disabled = true;
    fetch(API + '/prompts/' + current.id + '/respond', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: phone, approve: approve, pin: approve ? pin : undefined })
    })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (res) {
        if (!res.ok) { $('promptError').textContent = (res.j.error && res.j.error.message) || 'Something went wrong.'; return; }
        closePrompt();
        poll();
      })
      .catch(function () { $('promptError').textContent = 'No network. Try again.'; })
      .then(function () { $('sendBtn').disabled = $('cancelBtn').disabled = false; });
  }

  $('useNumber').addEventListener('click', function () {
    var digits = $('phoneInput').value.replace(/\\D/g, '');
    if (digits.length < 9) { $('setupError').textContent = 'Enter the full phone number, e.g. 0971234567'; return; }
    $('setupError').textContent = '';
    phone = digits; store(digits); showHome();
  });
  $('change').addEventListener('click', function () { phone = ''; store(''); showSetup(); });
  $('sendBtn').addEventListener('click', function () { respond(true); });
  $('cancelBtn').addEventListener('click', function () { respond(false); });
  $('pin').addEventListener('input', function () { this.value = this.value.replace(/\\D/g, '').slice(0, 4); });
  $('pin').addEventListener('keydown', function (e) { if (e.key === 'Enter') respond(true); });

  var start = new URLSearchParams(location.search).get('phone') || saved();
  if (start && start.replace(/\\D/g, '').length >= 9) { phone = start.replace(/\\D/g, ''); showHome(); }
})();`;

const router = Router();

router.get('/simulator', (_req, res) => {
  res.type('html').set('Cache-Control', 'no-store').send(PAGE);
});

router.get('/simulator/app.js', (_req, res) => {
  res.type('application/javascript').set('Cache-Control', 'no-store').send(SCRIPT);
});

export default router;
