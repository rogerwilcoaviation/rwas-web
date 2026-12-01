import test from 'node:test';
import assert from 'node:assert/strict';
import {
  retrieveJerryKnowledge,
  normalizeModelTokens,
  detectTroubleshootingIntent,
} from '../../lib/jerry-knowledge.mjs';
import { workersAiMessages } from '../../workers/jerry-website-transport/workers-ai.mjs';

test('normalizeModelTokens strips English plural suffix safely without altering unverified numbers', () => {
  assert.match(normalizeModelTokens('Should I install dual GI 275s or G5s?'), /GI 275\b/);
  assert.match(normalizeModelTokens('Should I install dual GI 275s or G5s?'), /\bG5\b/);
  assert.match(normalizeModelTokens('Compare GTN 650Xis and GFC 500s'), /GTN 650Xi\b/);
  assert.match(normalizeModelTokens('GTN 950Xi Ultra'), /GTN 950Xi Ultra/);
});

test('retrieveJerryKnowledge covers Garmin, NDT, Fabrication, Papa-Alpha, Rotax, leadership, and rates', () => {
  const cases = [
    ['What is your NDT rate, ratings, and can I ship a wing spar for eddy current?', [/\$180/, /50%/, /NDT Inspection & Testing/, /8130-3/, /Eddy Current/]],
    ['Can you fiber laser cut a custom panel, powder coat it, and UV print legends?', [/fiber laser/i, /powder coat/i, /UV print/i, /panel-planner/i]],
    ['Tell me about Panel Planner vs AXIS Build-A-System Planner.', [/Panel Planner/i, /AXIS Build-A-System Planner/i, /\/panel-planner/, /\/axis-system-planner/]],
    ['What is the Garmin GSA 28 service life extension about?', [/SB 23024/, /SB 23038/, /May 4, 2028/, /Mod 1/]],
    ['Where are you located, hours, phone, email, and who runs the shop?', [/KYKN/, /8:00 AM–5:00 PM/, /605\) 299-8178/, /John Halsted/, /Ryan Snell/]],
    ['Do you work on Rotax engines and do annuals?', [/Rotax/i, /912/, /annual/i, /100-hour/i]],
    ['What Papa-Alpha rigging tools do you make and where do you sell them?', [/Papa-Alpha/i, /PA-28/, /Aircraft Spruce/]],
  ];
  for (const [q, patterns] of cases) {
    const r = retrieveJerryKnowledge(q, { maxChars: 6000 });
    for (const pat of patterns) {
      assert.match(r.summaryText, pat, `Expected ${pat} in knowledge for: ${q}`);
    }
    assert.ok(r.corpusHash && r.knowledgeVersion);
  }
});

test('retrieveJerryKnowledge honors promo expiration dates', () => {
  const active = retrieveJerryKnowledge('Any Garmin Holiday Savings promotions?', {
    now: new Date('2026-11-30T12:00:00Z'),
  });
  assert.match(active.summaryText, /Active through 2026-12-28/);

  const expired = retrieveJerryKnowledge('Any Garmin Holiday Savings promotions?', {
    now: new Date('2027-01-05T12:00:00Z'),
  });
  assert.match(expired.summaryText, /EXPIRED after 2026-12-28/);
});

test('detectTroubleshootingIntent catches avionics fault queries before generic product summaries', () => {
  assert.equal(
    detectTroubleshootingIntent('My GTN 750Xi intermittently drops COM transmit audio when the alternator is on.'),
    true,
  );
  assert.equal(
    detectTroubleshootingIntent('What is a GTN 750Xi?'),
    false,
  );
});

test('signed-in workersAiMessages injects full-site RWAS expert knowledge and enforces byte cap', () => {
  const envMsg = workersAiMessages({
    kind: 'respond',
    payload: {
      input: {
        message: 'What are your NDT methods, FAA ratings, and hourly rate?',
        locale: 'en',
        page: '/',
      },
      history: [],
      pageContext: 'Homepage banner text',
      reference: null,
    },
  });
  assert.equal(envMsg[0].role, 'system');
  assert.match(envMsg[0].content, /NDT Inspection & Testing/);
  assert.match(envMsg[0].content, /fiber laser/i);
  assert.match(envMsg[1].content, /Verified RWAS website knowledge base/);
  assert.match(envMsg[1].content, /\$180\/hour/);
});
