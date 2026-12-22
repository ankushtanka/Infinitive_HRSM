/* Run with: node --test scripts/test-organization-theme.cjs. Uses no database or network. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { NextRequest, NextResponse } = require('next/server');
const root = path.resolve(__dirname, '..');
function load(file, mocks = {}) {
  const code = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', code)(name => name in mocks ? mocks[name] : require(name), module, module.exports);
  return module.exports;
}
const theme = load('src/lib/organizationTheme.ts');

test('presets are canonical and invalid or old stored themes safely use the original theme', () => {
  for (const preset of theme.THEME_PRESETS) {
    assert.equal(theme.parseTheme({ version: 1, preset: preset.id, primaryColor: '#000000' }).primaryColor, preset.color);
  }
  for (const value of [null, [], {}, { version: 2 }, { version: 1, preset: 'custom', primaryColor: 'red' }]) {
    assert.deepEqual(theme.resolveTheme(value), theme.DEFAULT_THEME);
  }
  assert.equal(theme.themeVariables(theme.DEFAULT_THEME)['--page-bg'], '#FFFBF7');
  assert.equal(theme.themeVariables(theme.DEFAULT_THEME)['--primary'], '#F97316');
});

test('only six-digit hex colours and known fields are accepted', () => {
  for (const color of ['red', '#FFF', '#12345678', '#zzzzzz', 'url(https://example.com)', '#123456; color:red', ' #123456']) {
    assert.throws(() => theme.parseTheme({ version: 1, preset: 'custom', primaryColor: color }));
  }
  assert.throws(() => theme.parseTheme({ ...theme.DEFAULT_THEME, organizationId: 'another-company' }));
  assert.throws(() => theme.parseTheme({ ...theme.DEFAULT_THEME, preset: '__proto__' }));
  assert.equal(theme.parseTheme({ version: 1, preset: 'custom', primaryColor: '#aabbcc' }).primaryColor, '#AABBCC');
});

test('custom colours, including white/black/yellow, retain readable actions, links and navigation', () => {
  for (let r = 0; r <= 255; r += 17) for (let g = 0; g <= 255; g += 17) for (let b = 0; b <= 255; b += 17) {
    const color = '#' + [r, g, b].map(c => c.toString(16).padStart(2, '0')).join('');
    const vars = theme.themeVariables({ version: 1, preset: 'custom', primaryColor: color });
    for (const [background, foreground] of [['--primary', '--on-primary'], ['--primary-hover', '--on-primary-hover'], ['--primary-pressed', '--on-primary-pressed']]) {
      assert.ok(theme.contrastRatio(vars[background], vars[foreground]) >= 4.5, `${color} ${background}`);
    }
    assert.ok(theme.contrastRatio(vars['--brand-link'], '#FFFFFF') >= 4.5, color);
    assert.ok(theme.contrastRatio(vars['--nav-active'], vars['--primary-light']) >= 4.5, color);
    assert.ok(theme.contrastRatio(vars['--nav-inactive'], vars['--primary-pale']) >= 4.5, color);
    assert.match(vars['--brand-500'], /^\d+ \d+ \d+$/);
  }
});

function apiFixture({ role = 'ADMIN', authenticated = true, failWrite = false } = {}) {
  const docs = new Map([
    ['company-a', { organization: { name: 'Company A', logoUrl: '/a.png', companyEmail: 'a@example.com' } }],
    ['company-b', { organization: { name: 'Company B' }, branding: { version: 1, preset: 'blue', primaryColor: '#2563EB' } }],
  ]);
  const calls = [], audits = [];
  const auth = { userId: 'admin-a', organizationId: 'company-a', role, isAuthenticated: authenticated };
  const collection = {
    findOne: async (filter, options) => { calls.push(['read', filter, options]); return docs.get(filter.organizationId) || null; },
    updateOne: async (filter, update) => {
      if (failWrite) throw new Error('Database unavailable');
      calls.push(['write', filter, update]);
      docs.set(filter.organizationId, { ...(docs.get(filter.organizationId) || {}), ...update.$set });
    },
  };
  const route = load('src/app/api/v1/settings/branding/route.ts', {
    'next/server': { NextResponse },
    '@/lib/auth': {
      getAuthContext: async () => auth,
      checkPermissions: (user, roles) => ({ isAllowed: user.isAuthenticated && (!roles || roles.includes(user.role)), statusCode: user.isAuthenticated ? 403 : 401, message: 'Not authorised' }),
    },
    '@/lib/mongodb': { connectToDatabase: async () => ({ db: { collection: name => { assert.equal(name, 'organization_settings'); return collection; } } }) },
    '@/lib/audit': { logAuditEvent: async (_req, action, details) => { audits.push({ action, details }); } },
    '@/lib/organizationTheme': theme,
  });
  const request = (method, body, suffix = '') => new NextRequest(`http://localhost/api/v1/settings/branding${suffix}`, { method, ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body), headers: { 'Content-Type': 'application/json' } } : {}) });
  return { route, request, calls, audits, docs, auth };
}

test('employees can read a minimal branding response, with no writes or private company fields', async () => {
  const f = apiFixture({ role: 'EMPLOYEE' });
  const response = await f.route.GET(f.request('GET', undefined, '?organizationId=company-b'));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.data.organizationId, 'company-a');
  assert.equal(body.data.canManage, false);
  assert.equal(body.data.companyEmail, undefined);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.equal(f.calls.filter(call => call[0] === 'write').length, 0);
});

test('unauthenticated users cannot read or write; employees, managers and HR cannot save', async () => {
  for (const options of [{ authenticated: false }, { role: 'EMPLOYEE' }, { role: 'MANAGER' }, { role: 'HR' }]) {
    const f = apiFixture(options);
    const response = await f.route.PATCH(f.request('PATCH', theme.DEFAULT_THEME));
    assert.equal(response.status, options.authenticated === false ? 401 : 403);
    assert.equal(f.calls.length, 0);
    assert.equal(f.audits.length, 0);
  }
  const f = apiFixture({ authenticated: false });
  assert.equal((await f.route.GET(f.request('GET'))).status, 401);
  assert.equal(f.calls.length, 0);
});

test('admin saves affect only their organisation and preserve company details', async () => {
  for (const role of ['ADMIN', 'SUPER_ADMIN']) {
    const f = apiFixture({ role });
    const originalCompany = structuredClone(f.docs.get('company-a').organization);
    const otherCompany = structuredClone(f.docs.get('company-b'));
    const selection = { version: 1, preset: 'custom', primaryColor: '#12ABEF' };
    const response = await f.route.PATCH(f.request('PATCH', selection, '?organizationId=company-b'));
    assert.equal(response.status, 200);
    assert.deepEqual(f.docs.get('company-a').organization, originalCompany);
    assert.deepEqual(f.docs.get('company-b'), otherCompany);
    const read = await (await f.route.GET(f.request('GET'))).json();
    assert.deepEqual(read.data.theme, selection);
    assert.equal(read.data.canManage, true);
    assert.equal(f.audits[0].action, 'UPDATE_ORGANIZATION_BRANDING');
    assert.equal(f.calls.find(call => call[0] === 'write')[1].organizationId, 'company-a');
  }
});

test('invalid/oversized requests never write; database failures return a safe retryable error', async () => {
  for (const [body, status] of [['{invalid', 400], [{ ...theme.DEFAULT_THEME, organizationId: 'company-b' }, 400], ['x'.repeat(2050), 413], [{ ...theme.DEFAULT_THEME, primaryColor: '#ZZZZZZ' }, 400]]) {
    const f = apiFixture();
    assert.equal((await f.route.PATCH(f.request('PATCH', body))).status, status);
    assert.equal(f.calls.length, 0);
  }
  const f = apiFixture({ failWrite: true });
  const response = await f.route.PATCH(f.request('PATCH', theme.DEFAULT_THEME));
  assert.equal(response.status, 500);
  assert.equal(f.audits.length, 0);
  assert.equal((await response.json()).message.includes('Database unavailable'), false);
});

test('reading a missing organisation uses defaults without inserting a record', async () => {
  const f = apiFixture();
  f.docs.delete('company-a');
  const body = await (await f.route.GET(f.request('GET'))).json();
  assert.deepEqual(body.data.theme, theme.DEFAULT_THEME);
  assert.equal(f.docs.has('company-a'), false);
});
