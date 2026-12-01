import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { serviceFixture } from './jerry-fixture.mjs';
import { jerryWebsite } from '../../workers/aircraft-sale/jerry-service.mjs';
import { listingCategories } from '../../lib/marketplace/schema.mjs';
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ||
    '/Users/rwas/Documents/ChatGPT/New Project/node_modules/playwright/index.mjs'
);
const moduleSource = await readFile(
  new URL('../../public/jerry-account-chat.mjs', import.meta.url),
  'utf8',
);
const widgetSource = await readFile(
  new URL('../../public/jerry-widget.js', import.meta.url),
  'utf8',
);
const publicSource = await readFile(
  new URL('../../public/jerry-public-chat.mjs', import.meta.url),
  'utf8',
);
async function fixture(run) {
  const f = await serviceFixture(),
    browser = await chromium.launch({ headless: true }),
    context = await browser.newContext({
      viewport: { width: 393, height: 850 },
    });
  const errors = [],
    requests = [];
  await context.addInitScript(() => {
    sessionStorage.setItem(
      'jerry-chat-history',
      JSON.stringify([
        { role: 'assistant', content: 'LEGACY PRIVATE MUST NOT IMPORT' },
      ]),
    );
    window.rwasSellerRequestHeaders = async () => ({
      Authorization: 'Bearer fixture-token',
    });
  });
  await context.route('**/*', async (route) => {
    const req = route.request(),
      url = new URL(req.url());
    requests.push(url.pathname);
    if (url.pathname === '/jerry-account-chat.mjs')
      return route.fulfill({
        contentType: 'application/javascript',
        body: moduleSource,
      });
    if (url.pathname === '/jerry-widget.js')
      return route.fulfill({
        contentType: 'application/javascript',
        body: widgetSource,
      });
    if (
      url.pathname === '/api/jerry/context' ||
      url.pathname === '/api/jerry/website'
    ) {
      try {
        const data = url.pathname.endsWith('/context')
          ? { operation: 'context' }
          : JSON.parse(req.postData());
        const result = await jerryWebsite(f.env, { ...data, proof: f.proof });
        await route.fulfill({ json: result });
      } catch (error) {
        try {
          await route.fulfill({
            status: error.status || 503,
            json: { error: error.message, code: error.code },
          });
        } catch {}
      }
      return;
    }
    if (url.pathname === '/aircraft-for-sale' || url.pathname === '/')
      return route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><html><body><script src="/jerry-widget.js"></script></body></html>',
      });
    return route.fulfill({
      status: 404,
      body: 'Synthetic fixture route unavailable',
    });
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  try {
    await run({ f, page, context, requests });
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
const open = async (page) => {
  await page.goto('http://localhost/aircraft-for-sale');
  await page.waitForSelector('.jerry-account-chat', { state: 'attached' });
  await page.locator('.jerry-widget-bubble').click();
};
test('signed-out visitors keep public chat while signing in switches to the account service without sending private history publicly', async () =>
  fixture(async ({ f, page }) => {
    f.env.JERRY_ACCOUNT_CHAT_ONLY = 'true';
    f.signedIn(false);
    await page.route('**/jerry-public-chat.mjs*', (route) =>
      route.fulfill({
        contentType: 'application/javascript',
        body: publicSource,
      }),
    );
    let publicCalls = 0;
    await page.route(
      'https://rogerwilcoaviation.com/api/chat',
      async (route) => {
        publicCalls++;
        const body = JSON.parse(route.request().postData());
        assert.equal(body.state, null);
        assert.equal(body.listingUi, false);
        assert.ok(!JSON.stringify(body).includes('PRIVATE ACCOUNT QUESTION'));
        assert.ok(!route.request().headers().authorization);
        return route.fulfill({
          json: { publicFaqOnly: true, reply: 'Synthetic public OAuth answer' },
        });
      },
    );
    await open(page);
    await send(page, 'Public guest question');
    await page
      .getByText('Synthetic public OAuth answer', { exact: true })
      .waitFor();
    assert.equal(publicCalls, 1);
    assert.equal(f.relayCalls(), 0);
    f.signedIn(true);
    await page.evaluate(() =>
      document.dispatchEvent(new CustomEvent('rwas:session-changed')),
    );
    await page.getByText('Seller account', { exact: true }).waitFor();
    await send(page, 'PRIVATE ACCOUNT QUESTION');
    await page
      .getByText('Synthetic reply N123AB, 145.', { exact: true })
      .waitFor();
    assert.equal(publicCalls, 1);
    assert.equal(f.relayCalls(), 1);
  }));
const send = async (page, text) => {
  await page
    .locator('.jerry-widget-text-input,.jerry-widget-input input')
    .fill(text);
  await page.locator('.jerry-widget-input button').click();
};
for (const role of ['seller', 'admin', 'super-admin']) {
  test(`account chat preserves history and exposes only ${role} controls`, async () =>
    fixture(async ({ f, page }) => {
      f.identity.isAdministrator = role === 'admin';
      if (role === 'super-admin')
        f.env.BETTER_AUTH_ADMIN_USER_IDS = f.identity.subject;
      await open(page);
      await page
        .getByText(
          role === 'seller'
            ? 'Seller account'
            : role === 'admin'
              ? 'Administrator'
              : 'Super administrator',
          { exact: true },
        )
        .waitFor();
      const status =
        role === 'seller' ? 'My saved work' : 'Administration overview';
      await page.getByRole('button', { name: status, exact: true }).click();
      await page
        .getByText(
          role === 'seller'
            ? /You have no saved draft/
            : /moderation queue contains/,
        )
        .waitFor();
      assert.equal(f.relayCalls(), 0);
      assert.equal(
        await page
          .getByRole('button', { name: 'Resume saved draft', exact: true })
          .isVisible(),
        role === 'seller',
      );
      assert.equal(
        await page
          .getByRole('button', { name: 'Continue manually', exact: true })
          .isVisible(),
        role === 'seller',
      );
      await page.reload();
      await page.locator('.jerry-widget-bubble').click();
      await page
        .getByText(
          role === 'seller'
            ? /You have no saved draft/
            : /moderation queue contains/,
        )
        .waitFor();
      assert.equal(Object.keys(f.f.state().drafts).length, 0);
      assert.equal(Object.keys(f.f.state().listings).length, 0);
    }));
}
test('guest retry keeps its operation ID across reload and only an explicit resend starts new work', async () =>
  fixture(async ({ f, page }) => {
    f.signedIn(false);
    const respond = f.env.JERRY_WEBSITE_TRANSPORT.respond,
      seen = new Set();
    f.env.JERRY_WEBSITE_TRANSPORT.respond = async (payload) => {
      const id = payload.admission.operationId;
      if (seen.has(id))
        return {
          error: 'The earlier reply is not retained.',
          status: 409,
          code: 'JERRY_ATTEMPT_COMPLETED',
        };
      seen.add(id);
      return respond(payload);
    };
    let drop = true;
    await page.route('**/api/jerry/website', async (route) => {
      const data = JSON.parse(route.request().postData());
      if (drop && data.operation === 'message') {
        drop = false;
        await jerryWebsite(f.env, { ...data, proof: f.proof });
        return route.fulfill({
          status: 503,
          json: { error: 'Synthetic lost reply' },
        });
      }
      return route.fallback();
    });
    await open(page);
    await send(page, 'Guest recovery question');
    await page
      .getByRole('button', { name: 'Retry this message', exact: true })
      .waitFor();
    assert.equal(f.relayCalls(), 1);
    await page.reload();
    await page.locator('.jerry-widget-bubble').click();
    await page
      .getByRole('button', { name: 'Retry this message', exact: true })
      .click();
    await page
      .getByRole('button', { name: 'Send as a new request', exact: true })
      .waitFor();
    assert.equal(f.relayCalls(), 1);
    assert.equal(seen.size, 1);
    await page
      .getByRole('button', { name: 'Send as a new request', exact: true })
      .click();
    await page
      .getByText('Synthetic reply N123AB, 145.', { exact: true })
      .waitFor();
    assert.equal(f.relayCalls(), 2);
    assert.equal(seen.size, 2);
    const saved = await page.evaluate(() =>
      JSON.parse(
        sessionStorage.getItem('rwas-jerry-v1:guest:exchange:history'),
      ),
    );
    assert.equal(saved.filter((m) => m.role === 'user').length, 1);
    assert.equal(
      await page.evaluate(() =>
        sessionStorage.getItem('rwas-jerry-v1:guest:exchange:pending'),
      ),
      null,
    );
    assert.ok(
      !JSON.stringify(f.f.durable.get('exchange-activity')).includes(
        'Guest recovery question',
      ),
    );
    assert.equal(Object.keys(f.f.state().drafts).length, 0);
  }));
test('long guest replies stay complete in the tab while the next inference context remains bounded', async () =>
  fixture(async ({ f, page }) => {
    f.signedIn(false);
    let count = 0;
    f.relay(async (payload) => {
      count++;
      if (count === 1) return Response.json({ reply: 'S'.repeat(6000) });
      assert.ok(payload.history.every((m) => m.content.length <= 4055));
      return Response.json({ reply: 'Second reply' });
    });
    await open(page);
    await send(page, 'First guest question');
    await page.getByText('S'.repeat(6000), { exact: true }).waitFor();
    await send(page, 'Second guest question');
    await page.getByText('Second reply', { exact: true }).waitFor();
    const history = await page.evaluate(() =>
      JSON.parse(
        sessionStorage.getItem('rwas-jerry-v1:guest:exchange:history'),
      ),
    );
    assert.equal(history[1].content.length, 6000);
    assert.equal(f.relayCalls(), 2);
  }));
test('feature-off widget closes the old relay path and preserves manual listing access', async () =>
  fixture(async ({ f, page, requests }) => {
    await page.route('**/api/jerry/context', (route) =>
      route.fulfill({ json: { enabled: false } }),
    );
    await page.addInitScript(() =>
      sessionStorage.setItem(
        'rwas-jerry-v1:guest:exchange:history',
        JSON.stringify([
          {
            role: 'assistant',
            content: 'CANONICAL HISTORY MUST STAY SEPARATE',
          },
        ]),
      ),
    );
    await page.goto('http://localhost/aircraft-for-sale');
    await page.locator('.jerry-widget-bubble').click();
    await page
      .getByText('CHAT TEMPORARILY UNAVAILABLE', { exact: true })
      .waitFor();
    assert.equal(
      await page
        .getByText('LEGACY PRIVATE MUST NOT IMPORT', { exact: true })
        .count(),
      0,
    );
    assert.equal(
      await page
        .getByText('CANONICAL HISTORY MUST STAY SEPARATE', { exact: true })
        .count(),
      0,
    );
    assert.ok(!requests.includes('/jerry-account-chat.mjs'));
    await page.evaluate(() => {
      window.manualOpens = 0;
      document.addEventListener(
        'rwas:open-manual-form',
        () => window.manualOpens++,
      );
      window.jerryChat('DO NOT SEND THIS');
    });
    await page
      .getByRole('button', { name: 'Continue listing manually' })
      .click();
    assert.equal(await page.evaluate(() => window.manualOpens), 1);
    assert.ok(!requests.includes('/api/chat'));
    assert.equal(
      await page.evaluate(
        () =>
          JSON.parse(sessionStorage.getItem('jerry-chat-history'))[0].content,
      ),
      'LEGACY PRIVATE MUST NOT IMPORT',
    );
    assert.equal(f.relayCalls(), 0);
  }));
for (const unavailable of ['missing', 'network failure']) {
  test(`unavailable account service (${unavailable}) cannot fall back to the old relay`, async () =>
    fixture(async ({ f, page, requests }) => {
      await page.route('**/api/jerry/context', (route) =>
        unavailable === 'missing'
          ? route.fulfill({ status: 404, body: 'Not found' })
          : route.abort(),
      );
      await page.goto('http://localhost/aircraft-for-sale');
      await page.locator('.jerry-widget-bubble').click();
      await page
        .getByText('CHAT TEMPORARILY UNAVAILABLE', { exact: true })
        .waitFor();
      await page.evaluate(() => window.jerryChat('PRIVATE UNSENT TEXT'));
      await page
        .getByRole('button', { name: 'Continue listing manually' })
        .waitFor();
      assert.ok(!requests.includes('/api/chat'));
      assert.ok(!requests.includes('/jerry-account-chat.mjs'));
      assert.equal(f.relayCalls(), 0);
      assert.equal(
        await page
          .getByText('LEGACY PRIVATE MUST NOT IMPORT', { exact: true })
          .count(),
        0,
      );
    }));
}
test('account switch during conversation creation cannot submit the first account’s text under the second account', async () =>
  fixture(async ({ f, page }) => {
    await open(page);
    let release,
      started,
      held = false;
    const begun = new Promise((r) => {
      started = r;
    });
    await page.route('**/api/jerry/website', async (route) => {
      const body = JSON.parse(route.request().postData());
      if (body.operation === 'list' && !held) {
        held = true;
        started();
        await new Promise((r) => {
          release = r;
        });
      }
      await route.fallback();
    });
    await send(page, 'OLD ACCOUNT PRIVATE TEXT');
    await begun;
    f.identity.subject = 'synthetic-second-account';
    await page.evaluate(() =>
      document.dispatchEvent(new CustomEvent('rwas:session-changed')),
    );
    await page
      .getByRole('button', { name: 'New conversation', exact: true })
      .waitFor();
    await send(page, 'Second account question');
    await page
      .getByText('Synthetic reply N123AB, 145.', { exact: true })
      .waitFor();
    release();
    await page.waitForTimeout(100);
    const second = [...f.objects].find(
      ([key]) => !key.startsWith(f.owner + ':'),
    )[1];
    const turns = [...second.existing.values()].filter((v) => v.input);
    assert.deepEqual(
      turns.map((t) => t.input.message),
      ['Second account question'],
    );
    assert.equal(
      await page.getByText('OLD ACCOUNT PRIVATE TEXT', { exact: true }).count(),
      0,
    );
  }));
test('failed reply recovery keeps a separately typed next message and blocks premature advancement', async () =>
  fixture(async ({ f, page }) => {
    f.relay(async () => new Response('', { status: 503 }));
    await open(page);
    await send(page, 'First synthetic question');
    await page
      .getByRole('button', { name: 'Retry this message', exact: true })
      .waitFor();
    await send(page, 'Keep this next message');
    await page
      .getByText(
        'A message is awaiting a result. Retry it before sending another.',
        { exact: true },
      )
      .waitFor();
    f.relay(async () => Response.json({ reply: 'Recovered original message' }));
    await page
      .getByRole('button', { name: 'Retry this message', exact: true })
      .click();
    await page
      .getByText('Recovered original message', { exact: true })
      .waitFor();
    assert.equal(
      await page.locator('.jerry-widget-input input').inputValue(),
      'Keep this next message',
    );
    assert.equal(
      (
        await f.call('read', {
          id: (await f.call('list', {})).conversations[0].id,
        })
      ).turns.length,
      1,
    );
  }));
test('saved work offers manual or Jerry resume and keeps the original manual fields', async () =>
  fixture(async ({ f, page, requests }) => {
    const values = {
      workflowVersion: '3',
      listingType: 'tools',
      category: listingCategories.find((c) => c.type === 'tools').id,
      title: 'Saved synthetic tool',
      description: 'Keep this description',
      sellerLocation: 'Synthetic location',
    };
    assert.equal(
      (
        await f.f.call(
          '/draft/autosave',
          'PUT',
          { expectedRevision: null, values, step: 2 },
          f.proof.authorization.slice(7),
        )
      ).status,
      200,
    );
    await open(page);
    await page
      .getByRole('button', { name: 'My saved work', exact: true })
      .click();
    await page
      .getByRole('button', { name: 'Resume with Jerry', exact: true })
      .waitFor();
    await page
      .getByRole('button', { name: 'Resume with Jerry', exact: true })
      .click();
    await page
      .getByText('Continuing your saved draft.', { exact: false })
      .waitFor();
    assert.equal(f.f.state().drafts[f.profile.id].fields.title, values.title);
    assert.equal(
      f.f.state().drafts[f.profile.id].fields.description,
      values.description,
    );
    await page.evaluate(() => {
      window.manualResumes = 0;
      document.addEventListener(
        'rwas:open-manual-form',
        () => window.manualResumes++,
      );
    });
    await page
      .getByRole('button', { name: 'Continue manually', exact: true })
      .click();
    assert.equal(await page.evaluate(() => window.manualResumes), 1);
    assert.equal(f.relayCalls(), 0);
    assert.ok(!requests.includes('/api/aircraft-sale/listings'));
  }));
test('browser saves by account, resumes after reload and another device, and deletes without legacy import', async () =>
  fixture(async ({ f, page, context }) => {
    await open(page);
    await send(page, 'Synthetic browser question');
    await page
      .getByText('Synthetic reply N123AB, 145.', { exact: true })
      .waitFor();
    if (process.env.JERRY_SCREENSHOT)
      await page.screenshot({ path: process.env.JERRY_SCREENSHOT });
    assert.equal(
      await page.getByText('LEGACY PRIVATE MUST NOT IMPORT').count(),
      0,
    );
    await page.reload();
    await page.locator('.jerry-widget-bubble').click();
    await page
      .locator('.jerry-widget-chat')
      .getByText('Synthetic browser question', { exact: true })
      .waitFor();
    assert.equal(f.relayCalls(), 1);
    const second = await context.newPage();
    await open(second);
    const id = (await f.call('list', {})).conversations[0].id;
    await second.getByRole('combobox').selectOption(id);
    await second
      .locator('.jerry-widget-chat')
      .getByText('Synthetic browser question', { exact: true })
      .waitFor();
    page.once('dialog', (d) => d.accept());
    await page
      .getByRole('button', { name: 'Delete conversation', exact: true })
      .click();
    await page.getByText('Conversation deleted.', { exact: true }).waitFor();
    await second
      .locator('.jerry-widget-chat')
      .getByText('Synthetic browser question', { exact: true })
      .waitFor({ state: 'detached' });
    assert.equal((await f.call('list', {})).conversations.length, 0);
    const stored = await page.evaluate(() =>
      JSON.stringify(
        Object.fromEntries(
          Object.keys(sessionStorage)
            .filter((k) => k.startsWith('rwas-jerry-v1:'))
            .map((k) => [k, sessionStorage.getItem(k)]),
        ),
      ),
    );
    assert.ok(!stored.includes('Synthetic browser question'));
  }));
test('guest history remains separate until affirmative consent, locale changes preserve typed input', async () =>
  fixture(async ({ f, page }) => {
    f.signedIn(false);
    await open(page);
    await send(page, 'Synthetic guest question');
    await page
      .getByText('Synthetic reply N123AB, 145.', { exact: true })
      .waitFor();
    f.signedIn(true);
    await page.evaluate(() =>
      document.dispatchEvent(new CustomEvent('rwas:session-changed')),
    );
    await page
      .getByRole('button', { name: 'Attach guest conversation', exact: true })
      .waitFor();
    assert.equal((await f.call('list', {})).conversations.length, 0);
    await page
      .getByRole('button', { name: 'Attach guest conversation', exact: true })
      .click();
    await page
      .locator('.jerry-widget-chat')
      .getByText('Synthetic guest question', { exact: true })
      .waitFor();
    const c = (await f.call('list', {})).conversations[0];
    assert.equal((await f.call('read', { id: c.id })).turns.length, 2);
    await page.locator('.jerry-widget-input input').fill('Unsent typed input');
    await page.evaluate(() => {
      localStorage.setItem('rwas-language', 'pt-BR');
      window.dispatchEvent(new CustomEvent('rwas:language-changed'));
    });
    await page.getByRole('button', { name: 'Enviar', exact: true }).waitFor();
    assert.equal(
      await page.locator('.jerry-widget-input input').inputValue(),
      'Unsent typed input',
    );
  }));
test('sign-out during an in-flight reply clears private rendering and late completion cannot repaint it', async () =>
  fixture(async ({ f, page }) => {
    let release, started;
    const begun = new Promise((r) => {
      started = r;
    });
    f.relay(async () => {
      started();
      await new Promise((r) => {
        release = r;
      });
      return Response.json({ reply: 'PRIVATE LATE RESPONSE' });
    });
    await open(page);
    await send(page, 'Private pending question');
    await begun;
    f.signedIn(false);
    await page.evaluate(() =>
      document.dispatchEvent(new CustomEvent('rwas:session-changed')),
    );
    await page
      .getByText('Guest chat stays in this tab.', { exact: false })
      .waitFor();
    release();
    await page.waitForTimeout(150);
    assert.equal(
      await page.getByText('PRIVATE LATE RESPONSE', { exact: true }).count(),
      0,
    );
    assert.equal(
      await page.getByText('Private pending question', { exact: true }).count(),
      0,
    );
    assert.equal(
      await page.locator('.jerry-widget-input button').isEnabled(),
      true,
    );
  }));

test('guest chat shows view-only welcome, hides Retry while busy, renders safe links/bold, and escapes user markup', async () =>
  fixture(async ({ f, page }) => {
    f.signedIn(false);
    let release, started;
    const begun = new Promise((r) => {
      started = r;
    });
    f.relay(async () => {
      started();
      await new Promise((r) => {
        release = r;
      });
      return Response.json({
        reply:
          'Check **Panel Planner** at https://www.rogerwilcoaviation.com/panel-planner [Docs](https://www.rogerwilcoaviation.com/services)',
      });
    });
    await open(page);
    await page.getByText(/Garmin avionics & installations/i).waitFor();

    const userInput = '<img src=x onerror=alert(1)> Ask about **NDT**';
    await send(page, userInput);
    await begun;
    await page.getByText('CAPTAIN JERRY IS THINKING…', { exact: true }).waitFor();
    assert.equal(
      await page.getByRole('button', { name: 'Retry this message', exact: true }).count(),
      0,
    );
    assert.equal(await page.locator('.jerry-widget-input input').isDisabled(), true);

    release();
    await page.locator('.jerry-widget-row.assistant a.jerry-message-link').first().waitFor();
    const linkCount = await page.locator('.jerry-widget-row.assistant a.jerry-message-link').count();
    assert.equal(linkCount, 2);
    assert.equal(await page.locator('.jerry-widget-row.assistant strong').textContent(), 'Panel Planner');
    // User text remains literal textContent (no <img> or <strong> parsed)
    assert.equal(await page.locator('.jerry-widget-row.user img').count(), 0);
    assert.equal(await page.locator('.jerry-widget-row.user strong').count(), 0);
    // View-only greeting was never saved to sessionStorage
    const stored = await page.evaluate(() =>
      sessionStorage.getItem('rwas-jerry-v1:guest:exchange:history') || '',
    );
    assert.ok(!stored.includes('Garmin avionics & installations'));
  }));
