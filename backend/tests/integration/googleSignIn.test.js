import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import { beforeEach, test } from 'node:test';
import { OAuth2Client } from 'google-auth-library';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import EmailVerificationToken from '../../src/models/EmailVerificationToken.js';
import User from '../../src/models/User.js';
import { useTestDatabase } from '../testDatabase.js';

const mailbox = useTestDatabase();
const origin = 'http://localhost:5173';
const startPath = '/api/auth/google';
const callback = startPath + '/callback';
const page = origin + '/auth/callback';
const clientId = 'local-test.apps.googleusercontent.com';
process.env.CF_WEB_ORIGINS = origin;
process.env.CF_GOOGLE_CLIENT_ID = clientId;
process.env.CF_GOOGLE_CLIENT_SECRET = randomUUID();
process.env.CF_SESSION_SECRET = randomBytes(32).toString('hex');
const { default: app } = await import('../../src/app.js');

// Fake only the provider calls. Google's library still verifies the signed ID token.
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const certs = { local: publicKey.export({ type: 'spki', format: 'pem' }) };
beforeEach(t => {
  t.mock.method(OAuth2Client.prototype, 'getFederatedSignonCertsAsync', async () => ({ certs }));
  t.mock.method(OAuth2Client.prototype, 'getToken', async ({ code, codeVerifier }) => {
    if (!codeVerifier || code === 'rejected') throw new Error('private provider error');
    return { tokens: { id_token: code } };
  });
});

function identity(t) {
  const email = 'google-' + randomUUID() + '@example.com';
  t.after(() => User.deleteOne({ email }));
  t.after(() => EmailVerificationToken.deleteOne({ email }));
  return { sub: randomUUID(), name: 'Riya', email, email_verified: true, hd: 'example.com' };
}

async function begin() {
  const res = await request(app).get(startPath).query({ state: 'ignored', timezone: 'Asia/Kolkata' })
    .expect(302).expect('Cache-Control', 'no-store');
  const url = new URL(res.headers.location);
  const [cookie] = res.headers['set-cookie'];
  const state = url.searchParams.get('state');
  const nonce = url.searchParams.get('nonce');

  function finish(query) {
    return request(app).get(callback).set('Cookie', cookie.split(';')[0])
      .query({ state, ...query }).expect(302).expect('Referrer-Policy', 'no-referrer');
  }

  function signIn(claims) {
    const code = jwt.sign({ iss: 'https://accounts.google.com', aud: clientId, nonce, ...claims },
      privateKey, { algorithm: 'RS256', keyid: 'local', expiresIn: 120 });
    return finish({ code });
  }

  return { url, cookie, state, finish, signIn };
}

function expectError(res, reason) {
  assert.equal(res.headers.location, page + '?error=' + reason);
  assert.equal(res.headers['set-cookie'].length, 1);
  assert.match(res.headers['set-cookie'][0], /^cf_google_login=;.*Expires=Thu, 01 Jan 1970/);
}

test('sign-in asks only for identity, binds the browser and creates one private session', async t => {
  const claims = identity(t);
  const guest = await request(app).get('/api/auth/me').expect(401);
  assert.equal(guest.body.googleEnabled, true);
  const { url, cookie, state, signIn } = await begin();
  const params = url.searchParams;
  assert.equal(url.origin, 'https://accounts.google.com');
  assert.equal(params.get('redirect_uri'), origin + callback);
  assert.equal(params.get('client_id'), clientId);
  assert.equal(params.get('scope'), 'openid email profile');
  assert.equal(params.get('response_type'), 'code');
  assert.equal(params.get('code_challenge_method'), 'S256');
  assert.ok(params.get('code_challenge') && params.get('nonce') && state.length >= 32);
  assert.match(cookie, /^cf_google_login=.*Max-Age=600.*HttpOnly.*SameSite=Lax/);
  assert.equal(params.has('code_verifier'), false);
  assert.equal(params.has('client_secret'), false);

  const results = await Promise.all([signIn(claims), signIn(claims)]);
  const success = results.find(res => res.headers.location === page);
  assert.ok(success);
  expectError(results.find(res => res !== success), 'state');
  const session = success.headers['set-cookie'].find(value => value.startsWith('cf_app_session='));
  assert.match(session, /HttpOnly/);
  const me = await request(app).get('/api/auth/me').set('Cookie', session.split(';')[0]).expect(200);
  const stored = await User.findOne({ email: claims.email }).select('+passwordHash');
  assert.equal(stored.googleId, claims.sub);
  assert.equal(stored.passwordHash, undefined);
  assert.deepEqual(me.body.user, {
    id: stored.id, email: claims.email, name: 'Riya', timezone: 'Asia/Kolkata', emailVerified: true,
  });
  const logout = await request(app).post('/api/auth/logout').set('Origin', origin)
    .set('Cookie', session.split(';')[0]).expect(200);
  assert.deepEqual(logout.body, { success: true, googleEnabled: true });
  const again = await begin();
  const returning = await again.signIn(claims);
  assert.equal(returning.headers.location, page);
  assert.equal(await User.countDocuments({ email: claims.email }), 1);
  await request(app).post('/api/auth/login').send({ email: claims.email, password: 'wrong password' }).expect(401);
});

test('cancelled, missing, mismatched and expired attempts never reach the provider', async t => {
  const denied = await begin();
  expectError(await request(app).get(callback).query({ state: denied.state, code: 'test' }), 'state');
  expectError(await denied.finish({ error: 'access_denied', error_description: 'private' }), 'cancelled');
  expectError(await denied.finish({ code: 'test' }), 'state');
  const other = await begin();
  expectError(await other.finish({ state: denied.state, code: 'test' }), 'state');
  expectError(await other.finish({ code: 'test' }), 'state');
  expectError(await (await begin()).finish({}), 'failed');
  const expired = await begin();
  const later = Date.now() + 601000;
  t.mock.method(Date, 'now', () => later);
  expectError(await expired.finish({ code: 'test' }), 'state');
  assert.equal(OAuth2Client.prototype.getToken.mock.callCount(), 0);
});

test('token failures, a wrong audience or nonce, and unverified email never create an account', async t => {
  const claims = identity(t);
  expectError(await (await begin()).finish({ code: 'rejected' }), 'failed');
  for (const invalid of [{ aud: 'other-client' }, { nonce: 'wrong' }, { sub: '' }]) {
    const attempt = await begin();
    expectError(await attempt.signIn({ ...claims, ...invalid }), 'failed');
  }
  expectError(await (await begin()).signIn({ ...claims, email_verified: false }), 'unverified');
  assert.equal(await User.countDocuments({ email: claims.email }), 0);
});

test('a new Google identity with an external mailbox gets one local verification request', async t => {
  const claims = { ...identity(t), hd: undefined };
  const before = mailbox.length;
  for (let i = 0; i < 2; i++) {
    const response = await (await begin()).signIn(claims);
    assert.equal(response.headers.location, page);
  }
  assert.equal((await User.findOne({ email: claims.email })).emailVerified, false);
  assert.equal(mailbox.length, before + 1);
  assert.equal(mailbox.at(-1).to[0].email, claims.email);
});

test('verified local users keep their profile and password when competing Google links arrive', async t => {
  const claims = identity(t);
  const local = { name: 'Local name', email: claims.email, password: 'local passphrase', timezone: 'UTC' };
  const registered = await request(app).post('/api/auth/register').send(local).expect(201);
  expectError(await (await begin()).signIn(claims), 'conflict');
  await User.updateOne({ email: local.email }, { emailVerified: true });
  expectError(await (await begin()).signIn({ ...claims, hd: undefined }), 'conflict');

  const a = await begin();
  const b = await begin();
  const second = { ...claims, sub: randomUUID() };
  const responses = await Promise.all([a.signIn(claims), b.signIn(second)]);
  assert.deepEqual(responses.map(r => r.headers.location).sort(), [page, page + '?error=conflict']);
  const linked = await User.findById(registered.body.user.id);
  const winner = responses[0].headers.location === page ? claims : second;
  assert.equal(linked.googleId, winner.sub);
  const login = await request(app).post('/api/auth/login').send(local).expect(200);
  assert.deepEqual(login.body.user, { ...registered.body.user, emailVerified: true });
  const different = identity(t);
  expectError(await (await begin()).signIn({ ...winner, email: different.email }), 'conflict');
  assert.equal((await User.findById(linked.id)).email, local.email);
});
