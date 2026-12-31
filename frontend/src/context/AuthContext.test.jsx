import { afterEach, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import App from '../App.jsx';
import { apiRequest } from '../services/apiClient.js';

const user = { id: '1', name: 'Riya Sharma', email: 'riya@example.com', timezone: 'Asia/Kolkata' };
const signedIn = () => Response.json({ success: true, user });
const expired = () => Response.json({ success: false }, { status: 401 });
const guest = googleEnabled => Response.json({ success: false, googleEnabled }, { status: 401 });

function open(path, fetch) {
  vi.stubGlobal('fetch', fetch);
  render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('refresh waits for the cookie check and restores the dashboard with an empty cache', async () => {
  const pending = Promise.withResolvers();
  const fetch = vi.fn().mockReturnValue(pending.promise);
  expect(localStorage.length).toBe(0);
  open('/dashboard', fetch);

  expect(screen.getByText('Checking your session…')).toBeTruthy();
  expect(screen.queryByLabelText('Password')).toBeNull();
  expect(screen.queryByText(user.email)).toBeNull();
  expect(fetch).toHaveBeenCalledWith('/api/auth/me', expect.objectContaining({ credentials: 'include' }));

  pending.resolve(signedIn());
  await screen.findByText(user.email);
  expect(screen.getByText(user.timezone)).toBeTruthy();
  expect(localStorage.length).toBe(0);
  expect(sessionStorage.length).toBe(0);
});

test('Google sign-in is offered only when configured and includes the browser time zone', async () => {
  open('/login', vi.fn().mockResolvedValue(guest(false)));
  await screen.findByText(/isn’t configured/);
  expect(screen.queryByRole('link', { name: 'Sign in with Google' })).toBeNull();
  expect(screen.getByLabelText('Password')).toBeTruthy();
  cleanup();

  open('/register', vi.fn().mockResolvedValue(guest(true)));
  const link = await screen.findByRole('link', { name: 'Sign in with Google' });
  const url = new URL(link.href);
  expect(url.pathname).toBe('/api/auth/google');
  expect(url.searchParams.get('timezone')).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
});

test('guest errors expose a boolean Google flag without retaining the response body', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({
    success: false, googleEnabled: true, error: { message: 'Sign in again.' }, extra: 'private',
  }, { status: 401 })).mockResolvedValueOnce(guest('false'));
  vi.stubGlobal('fetch', fetch);
  const error = await apiRequest('/auth/me').catch(error => error);
  expect(error).toMatchObject({ status: 401, googleEnabled: true, message: 'Sign in again.' });
  expect(error).not.toHaveProperty('data');
  expect(JSON.stringify(error)).not.toContain('private');
  await expect(apiRequest('/auth/me')).rejects.toMatchObject({ googleEnabled: false });
});

test('logout restores Google sign-in and a failed password attempt leaves it available', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(signedIn())
    .mockResolvedValueOnce(Response.json({ success: true, googleEnabled: true }))
    .mockResolvedValueOnce(Response.json({
      success: false, error: { message: 'Incorrect email or password.' },
    }, { status: 401 }));
  open('/dashboard', fetch);
  fireEvent.click(await screen.findByRole('button', { name: 'Log out' }));
  const google = await screen.findByRole('link', { name: 'Sign in with Google' });
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: user.email } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'incorrect password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  expect((await screen.findByRole('alert')).textContent).toContain('Incorrect email');
  expect(google.getAttribute('href')).toContain('/api/auth/google?timezone=');
  expect(fetch).toHaveBeenCalledTimes(3);
});

test('a password rejection during startup restores the Google option without replaying login', async () => {
  const startup = Promise.withResolvers();
  const fetch = vi.fn().mockReturnValueOnce(startup.promise)
    .mockResolvedValueOnce(Response.json({
      success: false, error: { message: 'Incorrect email or password.' },
    }, { status: 401 }))
    .mockResolvedValueOnce(guest(true));
  open('/login', fetch);
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: user.email } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrong password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  await screen.findByRole('link', { name: 'Sign in with Google' });
  await act(async () => startup.resolve(signedIn()));
  expect(screen.getByRole('alert').textContent).toContain('Incorrect email');
  expect(fetch.mock.calls.map(([url]) => url)).toEqual(['/api/auth/me', '/api/auth/login', '/api/auth/me']);
});

test('a failed account switch stays visible after a session retry finds the previous user', async () => {
  const fetch = vi.fn().mockRejectedValueOnce(new TypeError('offline')).mockResolvedValueOnce(signedIn());
  open('/auth/callback?error=conflict&error_description=private', fetch);
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
  expect((await screen.findByRole('alert')).textContent).toContain('original sign-in method');
  expect(screen.queryByText('Your account')).toBeNull();
  expect(document.body.textContent).not.toContain('private');
  expect(document.body.textContent).toContain(user.email);
  fireEvent.click(screen.getByRole('link', { name: 'Continue with current account' }));
  await screen.findByText('Your account');
  expect(fetch).toHaveBeenCalledTimes(2);
});

test('the Google callback retries /me and trusts only the cookie-backed profile', async () => {
  const fetch = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(signedIn());
  open('/auth/callback?user=ignored', fetch);
  const retry = await screen.findByRole('button', { name: 'Try again' });
  expect(screen.queryByText(user.email)).toBeNull();
  fireEvent.click(retry);
  await screen.findByText(user.email);
  expect(fetch.mock.calls.map(([url]) => url)).toEqual(['/api/auth/me', '/api/auth/me']);
});

test.each([
  ['cancelled', 'cancelled'],
  ['state', 'expired'],
  ['conflict', 'original sign-in method'],
  ['unverified', 'Verify your email'],
  ['unavailable', 'interrupted'],
  ['private-provider-message', 'sign-in failed'],
])('Google callback handles %s without reflecting query data', async (reason, message) => {
  open('/auth/callback?error=' + reason + '&user=ignored', vi.fn().mockResolvedValue(expired()));
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toContain(message);
  expect(alert.textContent).not.toContain('private-provider-message');
  expect(screen.getByLabelText('Password')).toBeTruthy();
  expect(screen.queryByText('Your account')).toBeNull();
});

test('a confirmed 401 redirects to sign-in without showing protected data', async () => {
  open('/dashboard', vi.fn().mockResolvedValue(expired()));
  await screen.findByLabelText('Password');
  expect(screen.queryByText('Your account')).toBeNull();
  expect(screen.queryByRole('alert')).toBeNull();
});

test.each([
  ['network timeout', () => Promise.reject(new DOMException('Timed out', 'TimeoutError'))],
  ['HTTP timeout', () => new Response(null, { status: 408 })],
  ['truncated response', () => new Response('{"success":')],
])('login after %s checks the cookie without submitting the password twice', async (_, response) => {
  const fetch = vi.fn().mockResolvedValueOnce(guest(true))
    .mockImplementationOnce(response).mockResolvedValueOnce(signedIn());
  open('/dashboard', fetch);
  fireEvent.change(await screen.findByLabelText('Email'), { target: { value: user.email } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'test password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  await screen.findByText('Your account');
  expect(fetch.mock.calls.map(([url]) => url)).toEqual(['/api/auth/me', '/api/auth/login', '/api/auth/me']);
});

test('a lost login response blocks further writes until the session is known and flags a different user', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(guest(true))
    .mockRejectedValueOnce(new TypeError('offline'))
    .mockRejectedValueOnce(new TypeError('offline'))
    .mockResolvedValueOnce(signedIn());
  open('/dashboard', fetch);
  const email = await screen.findByLabelText('Email');
  fireEvent.change(email, { target: { value: 'different@example.com' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'test password' } });
  const submit = screen.getByRole('button', { name: 'Sign in' });
  fireEvent.click(submit);
  const retry = await screen.findByRole('button', { name: 'Try again' });
  expect(submit.disabled).toBe(true);
  expect(email.value).toBe('different@example.com');
  fireEvent.click(retry);
  await screen.findByText('Account unchanged');
  expect(screen.getByText(user.email)).toBeTruthy();
  expect(fetch.mock.calls.filter(([, options]) => options.method === 'POST')).toHaveLength(1);
});

test('network failure and service outage allow a session retry without a login redirect', async () => {
  const fetch = vi.fn()
    .mockRejectedValueOnce(new TypeError('offline'))
    .mockResolvedValueOnce(Response.json({ success: false }, { status: 503 }))
    .mockResolvedValueOnce(signedIn());
  open('/dashboard', fetch);
  for (let i = 0; i < 2; i++) {
    const retry = await screen.findByRole('button', { name: 'Try again' });
    expect(screen.queryByLabelText('Password')).toBeNull();
    expect(screen.queryByText(user.email)).toBeNull();
    fireEvent.click(retry);
  }
  await screen.findByText(user.email);
  expect(fetch).toHaveBeenCalledTimes(3);
});

test('a successful response without a user cannot unlock the dashboard', async () => {
  open('/dashboard', vi.fn().mockResolvedValue(Response.json({ success: true, user: null })));
  await screen.findByRole('alert');
  expect(screen.queryByText('Your account')).toBeNull();
});

test('login retains fields after throttling and logout stays retryable on a network error', async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(expired())
    .mockResolvedValueOnce(Response.json({ success: false }, { status: 429, headers: { 'Retry-After': '90' } }))
    .mockResolvedValueOnce(signedIn())
    .mockRejectedValueOnce(new TypeError('offline'))
    .mockResolvedValueOnce(signedIn())
    .mockResolvedValueOnce(Response.json({ success: true }));
  open('/dashboard', fetch);

  fireEvent.change(await screen.findByLabelText('Email'), { target: { value: user.email } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'a test password' } });
  const submit = screen.getByRole('button', { name: 'Sign in' });
  fireEvent.click(submit);
  expect((await screen.findByRole('alert')).textContent).toContain('2 minutes');
  expect(screen.getByLabelText('Email').value).toBe(user.email);
  fireEvent.click(submit);
  const logout = await screen.findByRole('button', { name: 'Log out' });
  expect(fetch.mock.calls[2][0]).toBe('/api/auth/login');
  fireEvent.click(logout);
  await screen.findByRole('alert');
  expect(screen.getByText(user.email)).toBeTruthy();
  fireEvent.click(logout);
  await screen.findByLabelText('Password');
  expect(fetch.mock.calls[4][0]).toBe('/api/auth/me');
  expect(fetch.mock.calls[5][0]).toBe('/api/auth/logout');
  expect(screen.queryByText(user.email)).toBeNull();
});

test('switching forms while signing in cannot start a second session request', async () => {
  const login = Promise.withResolvers();
  const fetch = vi.fn().mockResolvedValueOnce(expired()).mockReturnValueOnce(login.promise);
  open('/dashboard', fetch);
  fireEvent.change(await screen.findByLabelText('Email'), { target: { value: user.email } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'a test password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  fireEvent.click(screen.getByRole('link', { name: 'Create account' }));
  expect(screen.getByLabelText('Name')).toBeTruthy();
  expect(screen.getByRole('button').disabled).toBe(true);
  login.resolve(signedIn());
  await screen.findByText(user.email);
  expect(fetch).toHaveBeenCalledTimes(2);
});

test.each(['login', 'logout'])('a late startup response cannot undo %s', async action => {
  const pending = Promise.withResolvers();
  const fetch = vi.fn()
    .mockReturnValueOnce(pending.promise)
    .mockResolvedValueOnce(signedIn())
    .mockResolvedValueOnce(Response.json({ success: true }));
  open('/login', fetch);
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: user.email } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'a test password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  const logout = await screen.findByRole('button', { name: 'Log out' });
  if (action === 'logout') {
    fireEvent.click(logout);
    await screen.findByLabelText('Password');
  }

  await act(async () => pending.resolve(action === 'login' ? expired() : signedIn()));
  expect(Boolean(screen.queryByText(user.email))).toBe(action === 'login');
});
