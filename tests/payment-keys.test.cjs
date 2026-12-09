// The coach links their own Stripe and PayPal (components/payments/payment-keys.ts, 2026-12-09): the links, the pasted
// codes cleaned, and when a paste starts the check by itself.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const sandbox = {};
const source = fs.readFileSync(path.join(__dirname, '..', 'src/app/components/payments/payment-keys.ts'), 'utf8');
vm.runInNewContext(ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText, { exports: sandbox, console });
const {
  STRIPE_KEYS_URL, PAYPAL_APPS_URL, cleanCode, stripeKeyKind, stripeKeyProblem, paypalCodesState, paypalCodesProblem,
  clipboardReader, readClipboard,
} = sandbox;

const RK_LIVE = 'rk' + '_live_51AbCdEfGhIjKlMnOpQrStUvWxYz0123456789';
const PAYPAL_ID = 'FakeClientId_0000aaaa1111bbbb2222cccc3333dddd4444eeee5555ffff-66667777';
const PAYPAL_SECRET = 'FakeSecret_9999zzzz8888yyyy7777xxxx6666wwww5555vvvv-4444';

test('the buttons open Stripe and PayPal themselves, nothing in between', () => {
  assert.equal(STRIPE_KEYS_URL, 'https://dashboard.stripe.com/apikeys');
  assert.equal(PAYPAL_APPS_URL, 'https://developer.paypal.com/dashboard/applications/live');
  assert.equal(new URL(STRIPE_KEYS_URL).search, '');
  assert.equal(new URL(PAYPAL_APPS_URL).search, '');
});

test('a copied code loses the spaces, line breaks and quotes around it', () => {
  assert.equal(cleanCode(`  ${RK_LIVE}\n`), RK_LIVE);
  assert.equal(cleanCode(`« ${RK_LIVE} »`), RK_LIVE);
  assert.equal(cleanCode(`"${PAYPAL_ID}"`), PAYPAL_ID);
  assert.equal(cleanCode(`rk_live_51Ab​Cd Ef`), 'rk' + '_live_51AbCdEf');
  assert.equal(cleanCode(''), '');
  assert.equal(cleanCode(null), '');
  assert.equal(cleanCode(undefined), '');
});

test('a Stripe key: restricted and complete, the secret key, the publishable key, anything else', () => {
  assert.equal(stripeKeyKind(RK_LIVE), 'restricted');
  assert.equal(stripeKeyKind('rk' + '_test_51AbCdEfGhIj'), 'restricted');
  assert.equal(stripeKeyKind(` ${RK_LIVE} `), 'restricted');
  assert.equal(stripeKeyKind('rk' + '_live_51Ab'), 'other', 'cut too short');
  assert.equal(stripeKeyKind('rk' + '_live_51Ab-Cd_Ef/Gh'), 'other', 'characters a key never has');
  assert.equal(stripeKeyKind('sk' + '_live_51AbCdEfGhIjKlMnOp'), 'secret');
  assert.equal(stripeKeyKind('pk' + '_live_51AbCdEfGhIjKlMnOp'), 'publishable');
  assert.equal(stripeKeyKind('whsec_51AbCdEfGhIjKlMnOp'), 'other');
  assert.equal(stripeKeyKind(''), 'empty');
  assert.equal(stripeKeyKind('   '), 'empty');
  assert.equal(stripeKeyKind(null), 'empty');
});

test('a pasted key that cannot be right says why at once (the server sentence), a restricted one is checked', () => {
  assert.equal(stripeKeyProblem('secret'), 'PAY_ERR_STRIPE_SECRET_KEY_REFUSED');
  assert.equal(stripeKeyProblem('publishable'), 'PAY_ERR_STRIPE_KEY_INVALID');
  assert.equal(stripeKeyProblem('other'), 'PAY_ERR_STRIPE_KEY_INVALID');
  assert.equal(stripeKeyProblem('restricted'), null);
  assert.equal(stripeKeyProblem('empty'), null);
});

test('PayPal: checked once both codes are there, complete and different', () => {
  assert.equal(paypalCodesState(PAYPAL_ID, PAYPAL_SECRET), 'ready');
  assert.equal(paypalCodesState(` ${PAYPAL_ID} `, PAYPAL_SECRET), 'ready');
  assert.equal(paypalCodesState(PAYPAL_ID, ''), 'incomplete');
  assert.equal(paypalCodesState('', PAYPAL_SECRET), 'incomplete');
  assert.equal(paypalCodesState(null, undefined), 'incomplete');
  assert.equal(paypalCodesState(PAYPAL_ID, 'FakeSecret_9'), 'invalid', 'secret cut too short');
  assert.equal(paypalCodesState('Client ID: FakeClientId_0000aaaa', PAYPAL_SECRET), 'invalid');
  assert.equal(paypalCodesState(PAYPAL_ID, PAYPAL_ID), 'same');
});

test('PayPal codes that cannot be right say why at once', () => {
  assert.equal(paypalCodesProblem('invalid'), 'PAY_ERR_PAYPAL_KEYS_INVALID');
  assert.equal(paypalCodesProblem('same'), 'PAY_ERR_PAYPAL_SAME_CODE');
  assert.equal(paypalCodesProblem('ready'), null);
  assert.equal(paypalCodesProblem('incomplete'), null);
});

test('the « Coller » button: the copied text, or null when the browser refuses or has no clipboard', async () => {
  assert.equal(clipboardReader(), null, 'no browser here: no button');
  assert.equal(await readClipboard({ readText: async () => RK_LIVE }), RK_LIVE);
  assert.equal(await readClipboard({ readText: async () => '' }), '');
  assert.equal(await readClipboard({ readText: async () => { throw new Error('NotAllowedError'); } }), null);
  assert.equal(await readClipboard(null), null);
});
