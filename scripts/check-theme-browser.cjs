/* Chrome smoke checks against a LOCAL production build, with every API request mocked.
 * Run `npm run build` first, then `node scripts/check-theme-browser.cjs` (Node 22+).
 * No production database, accounts, credentials, or browser profile are used.
 */
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const base = 'http://127.0.0.1:3117';
const chromePath = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ems-theme-browser-'));
const reportDir = path.join(root, 'reports', 'theme-validation');
fs.mkdirSync(reportDir, { recursive: true });
const serverLog = fs.openSync(path.join(reportDir, 'local-server.log'), 'w');
const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', '3117'], {
  cwd: root, windowsHide: true, stdio: ['ignore', serverLog, serverLog],
  env: { ...process.env, NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1', MONGODB_URI: 'mongodb://127.0.0.1:1/theme_validation', DATABASE_URL: 'mongodb://127.0.0.1:1/theme_validation', MONGODB_ALLOW_LOCAL_FALLBACK: 'false', ALLOW_DEMO_SEED: 'false' },
});
let chrome, socket, seedId;
let sequence = 0;
const pending = new Map(), errors = [], checks = [], requests = [];
let user = { id: 'theme-test-admin', employeeId: 'TEST001', name: 'Theme Review', email: 'review@example.test', avatar: '/infinitive-cloud-icon.png', role: 'ADMIN', organizationId: 'company-a' };
let savedTheme = { version: 1, preset: 'orange', primaryColor: '#F97316' };
let failSave = false, failLoad = false, loggedOut = false;
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++sequence;
    const timeout = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, 30000);
    pending.set(id, { resolve, reject, timeout });
    socket.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text + ': ' + result.exceptionDetails.exception?.description);
  return result.result.value;
}
async function waitFor(expression, label, timeout = 30000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { if (await evaluate(expression)) return; await delay(150); }
  throw new Error(`Timed out: ${label}. Page: ${await evaluate('document.body.innerText.slice(0,1200)')}`);
}
async function click(text) {
  const found = await evaluate(`(() => { const button = [...document.querySelectorAll('button')].find(el => el.textContent.includes(${JSON.stringify(text)})); if (!button || button.disabled) return false; button.click(); return true; })()`);
  assert.ok(found, `Enabled button: ${text}`);
  await delay(150);
}
async function setHex(value) {
  await evaluate(`(() => { const input = document.querySelector('#brand-hex'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(value)}); input.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await delay(150);
}
async function seed() {
  loggedOut = false;
  if (seedId) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: seedId });
  const result = await send('Page.addScriptToEvaluateOnNewDocument', { source: `if (location.origin === ${JSON.stringify(base)}) localStorage.setItem('ems_hrms_auth_state_v1', JSON.stringify(${JSON.stringify({ user, isAuthenticated: true, loginAttempts: 0, isLockedOut: false, lockoutUntil: null, authActivityLogs: [] })}));` });
  seedId = result.identifier;
}
async function navigate(route) {
  await send('Page.navigate', { url: base + route });
  await waitFor('document.readyState === "complete"', 'page load');
}
async function appearance() {
  await navigate('/admin/settings/appearance');
  await waitFor('!!document.querySelector("#brand-hex")', 'appearance controls');
}
async function screenshot(name) {
  const result = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(path.join(reportDir, name), Buffer.from(result.data, 'base64'));
}
function passed(name) { checks.push(name); console.log(`PASS ${name}`); }

async function intercept(event) {
  const url = new URL(event.request.url);
  if (url.origin !== base && /^https?:/.test(url.protocol)) return send('Fetch.failRequest', { requestId: event.requestId, errorReason: 'BlockedByClient' });
  if (!url.pathname.startsWith('/api/')) return send('Fetch.continueRequest', { requestId: event.requestId });
  requests.push({ method: event.request.method, path: url.pathname });
  let body = { success: true, data: [], notifications: [], unreadCount: 0, pagination: { total: 0, page: 1, pages: 1 } }, status = 200;
  if (url.pathname === '/api/v1/auth/me') { if (loggedOut) { status = 401; body = { success: false }; } else body = { success: true, user }; }
  if (url.pathname === '/api/v1/layout/badges') body = { success: true, data: { unreadNotifications: 0, pendingLeaves: 0, openHelpdesk: 0 } };
  if (url.pathname === '/api/v1/settings/profile') body = { success: true, data: { fullName: user.name, email: user.email, role: user.role, avatar: user.avatar } };
  if (url.pathname === '/api/v1/manager/settings') body = { success: true, data: { profile: { ...user, userId: user.id, phone: '', department: 'Operations', designation: 'Manager', organization: 'Acme Enterprises', joiningDate: '2026-01-01' } } };
  if (url.pathname === '/api/v1/auth/logout') { loggedOut = true; body = { success: true, message: 'Signed out' }; }
  if (url.pathname === '/api/v1/settings/branding') {
    if (event.request.method === 'PATCH') {
      if (failSave) { status = 500; body = { success: false, message: 'Test save failure. Please try again.' }; }
      else { savedTheme = JSON.parse(event.request.postData); body = { success: true, data: savedTheme }; }
    } else if (failLoad) { status = 503; body = { success: false, message: 'Test branding service unavailable.' }; }
    else body = { success: true, data: { organizationId: user.organizationId, name: user.organizationId === 'company-a' ? 'Acme Enterprises' : 'Second Company', logoUrl: '', theme: savedTheme, canManage: ['ADMIN', 'SUPER_ADMIN'].includes(user.role) } };
  }
  return send('Fetch.fulfillRequest', { requestId: event.requestId, responseCode: status, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Cache-Control', value: 'no-store' }], body: Buffer.from(JSON.stringify(body)).toString('base64') });
}

(async () => {
  try {
    for (let i = 0; i < 90; i++) { try { if ((await fetch(base + '/login')).ok) break; } catch {} await delay(500); }
    chrome = spawn(chromePath, ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-extensions', '--disable-background-networking', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=9227', `--user-data-dir=${profile}`, '--window-size=1440,1000', 'about:blank'], { windowsHide: true, stdio: 'ignore' });
    let targets;
    for (let i = 0; i < 60; i++) { try { targets = await (await fetch('http://127.0.0.1:9227/json')).json(); if (targets.length) break; } catch {} await delay(250); }
    assert.ok(targets?.length, 'Chrome debugging target available');
    socket = new WebSocket(targets.find(target => target.type === 'page').webSocketDebuggerUrl);
    await new Promise(resolve => socket.addEventListener('open', resolve, { once: true }));
    socket.addEventListener('message', event => {
      const data = JSON.parse(event.data);
      if (data.id) {
        const entry = pending.get(data.id); if (!entry) return;
        clearTimeout(entry.timeout); pending.delete(data.id);
        if (data.error) entry.reject(new Error(data.error.message)); else entry.resolve(data.result);
      } else if (data.method === 'Fetch.requestPaused') intercept(data.params).catch(error => {
        // Navigation may cancel a paused request before Chrome receives our response.
        if (!error.message.includes('Invalid InterceptionId')) errors.push(error.message);
      });
      else if (data.method === 'Runtime.exceptionThrown') errors.push(data.params.exceptionDetails.exception?.description || data.params.exceptionDetails.text);
      else if (data.method === 'Runtime.consoleAPICalled' && data.params.type === 'error') errors.push(data.params.args.map(arg => arg.description || arg.value || '').join(' '));
    });
    await send('Page.enable'); await send('Runtime.enable');
    await send('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    await seed(); await navigate('/admin/settings');
    await waitFor(`!!document.querySelector('a[href="/admin/settings/appearance"]')`, 'settings entry');
    await evaluate(`document.querySelector('a[href="/admin/settings/appearance"]').click()`);
    await waitFor('!!document.querySelector("#brand-hex")', 'appearance from settings');
    passed('Appearance & Branding is reachable from Settings');
    assert.equal(await evaluate('document.documentElement.dataset.orgTheme'), 'orange');
    assert.ok(await evaluate('document.querySelector("aside").textContent.includes("Acme Enterprises")'));
    passed('Default theme and organisation name load');
    await click('Ocean Blue');
    assert.equal(await evaluate('document.querySelector("[data-theme-preview]").style.getPropertyValue("--primary")'), '#2563EB');
    assert.equal(await evaluate('document.documentElement.dataset.orgTheme'), 'orange');
    assert.equal(requests.filter(request => request.method === 'PATCH').length, 0);
    await click('Cancel changes');
    assert.equal(await evaluate('document.querySelector("#brand-hex").value'), '#F97316');
    passed('Preview is private; cancel restores saved colours without a write');
    await click('Ocean Blue'); await click('Save organisation theme');
    await waitFor('document.documentElement.dataset.orgTheme === "blue"', 'saved blue theme');
    await waitFor('getComputedStyle(document.querySelector("aside")).backgroundColor === "rgb(246, 249, 254)"', 'sidebar colour transition');
    const sidebarBlue = await evaluate('getComputedStyle(document.querySelector("aside")).backgroundColor');
    await appearance();
    await waitFor('document.documentElement.dataset.orgTheme === "blue"', 'theme after reload');
    assert.equal(await evaluate('getComputedStyle(document.querySelector("aside")).backgroundColor'), sidebarBlue);
    await screenshot('saved-blue-workspace.png');
    passed('Save updates the workspace and survives a reload');
    await setHex('#ZZZZZZ');
    assert.equal(await evaluate('document.querySelector("#brand-hex").getAttribute("aria-invalid")'), 'true');
    assert.ok(await evaluate('[...document.querySelectorAll("button")].find(el => el.textContent.includes("Save organisation theme")).disabled'));
    await setHex('#FFFFFF');
    assert.equal(await evaluate('document.querySelector("[data-theme-preview]").style.getPropertyValue("--on-primary")'), '#000000');
    await click('Save organisation theme');
    await waitFor('document.documentElement.style.getPropertyValue("--primary") === "#FFFFFF"', 'white custom theme');
    passed('Invalid HEX is blocked; pale custom colours use readable text');
    await click('Violet');
    await screenshot('desktop-preview.png');
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await delay(300);
    assert.ok(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'), 'No mobile horizontal overflow');
    await screenshot('mobile-preview.png');
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    passed('Desktop and mobile layouts render without horizontal overflow');
    await click('Reset to default'); await click('Save organisation theme');
    await waitFor('document.documentElement.dataset.orgTheme === "orange"', 'reset saved');
    failSave = true;
    await click('Ocean Blue'); await click('Save organisation theme');
    await waitFor('document.body.innerText.includes("Test save failure")', 'save failure feedback');
    assert.equal(await evaluate('document.documentElement.dataset.orgTheme'), 'orange');
    failSave = false;
    passed('Reset restores the original; failed saves leave the workspace unchanged');
    savedTheme = { version: 1, preset: 'emerald', primaryColor: '#059669' };
    await evaluate('window.dispatchEvent(new StorageEvent("storage", { key: "ems-branding-change-v1", newValue: "updated" }))');
    await waitFor('document.documentElement.dataset.orgTheme === "emerald"', 'cross-tab refresh');
    assert.equal(await evaluate('document.querySelector("#brand-hex").value'), '#2563EB');
    await click('Cancel changes');
    assert.equal(await evaluate('document.querySelector("#brand-hex").value'), '#059669');
    passed('Other-tab changes refresh the saved theme without overwriting a draft');
    const bodyPortalColor = await evaluate('(() => { const el = document.createElement("button"); el.className = "bg-orange-500"; document.body.appendChild(el); const result = getComputedStyle(el).backgroundColor; el.remove(); return result; })()');
    assert.equal(bodyPortalColor, 'rgb(5, 150, 105)');
    passed('Body-mounted dialog content inherits brand colours');
    for (const [role, route] of [['EMPLOYEE', '/employee/settings'], ['MANAGER', '/manager/settings'], ['SUPER_ADMIN', '/super-admin/settings/appearance']]) {
      user = { ...user, id: `theme-test-${role}`, role };
      await seed(); await navigate(route);
      await waitFor('document.documentElement.dataset.orgTheme === "emerald" && !!document.querySelector("aside")', `${role} branding`);
      assert.ok(await evaluate('document.querySelector("aside").textContent.includes("Acme Enterprises")'));
      passed(`${role} workspace uses saved organisation branding`);
    }
    user = { ...user, id: 'theme-test-hr', role: 'HR' };
    await seed(); await appearance(); await click('Ocean Blue');
    assert.ok(await evaluate('[...document.querySelectorAll("button")].find(el => el.textContent.includes("Save organisation theme")).disabled'));
    passed('HR can preview but cannot save organisation branding');
    user = { ...user, id: 'theme-test-b', role: 'ADMIN', organizationId: 'company-b' };
    savedTheme = { version: 1, preset: 'slate', primaryColor: '#475569' };
    await seed(); await appearance();
    await waitFor('document.documentElement.dataset.orgTheme === "slate"', 'different organisation');
    assert.ok(await evaluate('document.querySelector("aside").textContent.includes("Second Company")'));
    passed('Another account receives its own organisation theme');
    failLoad = true;
    user = { ...user, id: 'theme-test-unavailable' };
    await seed(); await navigate('/admin/settings/appearance');
    await waitFor('document.body.innerText.includes("Test branding service unavailable")', 'branding error state');
    failLoad = false;
    await click('Try again');
    await waitFor('!!document.querySelector("#brand-hex")', 'branding retry');
    passed('An unavailable branding service shows a retry and recovers');
    // Real user sign-out: confirmation follows the saved palette, revokes the session,
    // and lands on the unauthed login page with the saved decorative preference.
    savedTheme = { version: 1, preset: 'blue', primaryColor: '#2563EB' };
    user = { ...user, id: 'theme-test-logout', role: 'ADMIN', organizationId: 'company-a' };
    await seed(); await navigate('/admin/settings');
    await waitFor('!!document.querySelector("#brand-hex") || document.body.innerText.includes("System & Admin Settings")', 'admin workspace loaded');
    // Select the profile trigger by its rendered user name (stable across header variants).
    await click('Theme Review');
    await waitFor('document.body.innerText.includes("Sign Out")', 'profile menu');
    await click('Sign Out');
    await waitFor('!!document.querySelector("[aria-labelledby=logout-dialog-title]")', 'logout confirmation');
    assert.equal(await evaluate('getComputedStyle([...document.querySelectorAll("[aria-labelledby=logout-dialog-title] button")].find(el => el.textContent.includes("Yes, Logout")).closest("button")).backgroundColor'), 'rgb(37, 99, 235)');
    passed('Logout confirmation uses the saved organisation theme');
    if (seedId) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: seedId });
    await click('Yes, Logout');
    await waitFor('location.pathname === "/login" && !!document.querySelector("#login-identifier")', 'login after sign-out');
    await waitFor('document.documentElement.dataset.orgTheme === "blue"', 'saved theme on login screen');
    await waitFor('(() => { const button = document.querySelector("form button[type=submit]"); return !!button && getComputedStyle(button).backgroundColor === "rgb(37, 99, 235)"; })()', 'login button colour transition');
    assert.equal(await evaluate('Boolean(JSON.parse(localStorage.getItem("ems_hrms_auth_state_v1") || "{}").isAuthenticated)'), false);
    passed('Logout reaches login and keeps branding without restoring auth data');
    for (const route of ['/forgot-password', '/reset-password', '/verify-otp', '/verify-email', '/complete-account']) {
      await navigate(route);
      assert.equal(await evaluate('document.documentElement.dataset.orgTheme'), 'blue', `Saved theme on ${route}`);
    }
    passed('Login and account recovery screens use the saved theme');
    assert.deepEqual(errors, [], 'No browser runtime exceptions');
    fs.writeFileSync(path.join(reportDir, 'browser-results.json'), JSON.stringify({ checks, errors, apiRequests: requests.length, note: 'All API responses were local fixtures; no live data used.' }, null, 2));
    console.log(`Completed ${checks.length} browser checks.`);
  } catch (error) {
    console.error('Browser exceptions:', errors);
    fs.writeFileSync(path.join(reportDir, 'browser-results.json'), JSON.stringify({ checks, errors, failure: error.message }, null, 2));
    throw error;
  } finally {
    if (socket) {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ id: ++sequence, method: 'Browser.close' }));
      socket.close();
    }
    chrome?.kill(); server.kill(); fs.closeSync(serverLog);
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
