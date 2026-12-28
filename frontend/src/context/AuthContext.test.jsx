import { afterEach, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import App from '../App.jsx';

const user = { id: '1', name: 'Riya Sharma', email: 'riya@example.com', timezone: 'Asia/Kolkata' };
const signedIn = () => Response.json({ success: true, user });
const expired = () => Response.json({ success: false }, { status: 401 });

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

test('a confirmed 401 redirects to sign-in without showing protected data', async () => {
  open('/dashboard', vi.fn().mockResolvedValue(expired()));
  await screen.findByLabelText('Password');
  expect(screen.queryByText('Your account')).toBeNull();
  expect(screen.queryByRole('alert')).toBeNull();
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
  expect(fetch.mock.calls[4][0]).toBe('/api/auth/logout');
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
