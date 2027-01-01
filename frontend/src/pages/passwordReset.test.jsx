import { afterEach, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import App from '../App.jsx';

const token = 'r'.repeat(43);
const resetUrl = '/reset-password#token=' + token;
const path = '/api/auth/reset-password';
const password = 'my new passphrase';
const user = { id: '1', name: 'Riya', timezone: 'UTC', email: 'riya@example.com', emailVerified: true };
const success = data => Response.json({ success: true, ...data });
const guest = () => Response.json({ success: false, googleEnabled: true }, { status: 401 });
const button = name => screen.getByRole('button', { name });
const fill = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

function Location() {
  const { pathname, search, hash } = useLocation();
  return <span data-testid="location">{pathname + search + hash}</span>;
}

function open(url, respond, session = guest) {
  const fetch = vi.fn(async (url, options) => url === '/api/auth/me' ? session() : respond(url, options));
  vi.stubGlobal('fetch', fetch);
  render(<MemoryRouter initialEntries={[url]}><App /><Location /></MemoryRouter>);
  return fetch;
}

async function submitPassword() {
  await screen.findByLabelText('New password');
  fill('New password', password);
  fill('Confirm new password', password);
  fireEvent.click(button('Reset password'));
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('sign-in links to recovery and the confirmation keeps account details private', async () => {
  const message = 'If an account exists for this email, check your inbox for sign-in instructions.';
  const fetch = open('/login', () => success({ message }));
  fireEvent.click(await screen.findByRole('link', { name: 'Forgot password?' }));
  await screen.findByText('Forgot your password?');
  fill('Email', user.email);
  fireEvent.click(button('Send reset link'));
  await screen.findByText(message);
  expect(document.body.textContent).not.toContain(user.email);
  expect(fetch).toHaveBeenCalledWith('/api/auth/forgot-password', expect.objectContaining({
    method: 'POST', body: JSON.stringify({ email: user.email }),
  }));
  fireEvent.click(screen.getByRole('link', { name: 'Back to sign in' }));
  await screen.findByText('Sign in to ConflictFree');
});

test('a lost request asks the user to check their inbox without resending', async () => {
  const send = vi.fn().mockRejectedValue(new TypeError('offline'));
  open('/forgot-password', send);
  fill('Email', user.email);
  fireEvent.click(button('Send reset link'));
  await screen.findByText(/couldn’t confirm your request/);
  expect(send).toHaveBeenCalledTimes(1);
});

test.each(['/reset-password', resetUrl])('a missing or expired link hides the form at %s', async url => {
  const read = vi.fn(() => success({ valid: false }));
  open(url, read);
  await screen.findByText('Reset link unavailable');
  expect(screen.queryByLabelText('New password')).toBeNull();
  expect(screen.getByTestId('location').textContent).toBe('/reset-password');
  expect(read).toHaveBeenCalledTimes(url === resetUrl ? 1 : 0);
});

test('the status check can be retried, mismatches preserve the form and success clears the old session', async () => {
  const send = vi.fn().mockRejectedValueOnce(new TypeError('offline'))
    .mockResolvedValueOnce(success({ valid: true }))
    .mockResolvedValueOnce(success({ googleEnabled: true }));
  open(resetUrl, send, () => success({ user }));
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
  await screen.findByLabelText('New password');
  fill('New password', password);
  fill('Confirm new password', 'another password');
  fireEvent.click(button('Reset password'));
  expect(screen.getByRole('alert').textContent).toContain('Passwords do not match');
  expect(screen.getByLabelText('New password').value).toBe(password);
  expect(send).toHaveBeenCalledTimes(2);
  fill('Confirm new password', password);
  fireEvent.click(button('Reset password'));
  await screen.findByText(/Password changed/);
  expect(screen.getByTestId('location').textContent).toBe('/login');
  expect(screen.getByRole('link', { name: 'Sign in with Google' })).toBeTruthy();
  expect(send.mock.calls[0][0]).toBe(path + '/status');
  expect(send.mock.calls[0][1].headers['X-Reset-Token']).toBe(token);
  expect(JSON.parse(send.mock.calls[2][1].body)).toEqual({ token, password, confirmPassword: password });
});

test('a link consumed after the form opens shows the expired state using the API error code', async () => {
  const send = vi.fn().mockResolvedValueOnce(success({ valid: true })).mockResolvedValueOnce(Response.json({
    success: false, error: { code: 'INVALID_RESET_LINK', message: 'Unavailable' },
  }, { status: 400 }));
  open(resetUrl, send);
  await submitPassword();
  await screen.findByText('Reset link unavailable');
  expect(screen.queryByLabelText('New password')).toBeNull();
});

test.each([true, false])('an uncertain write rechecks the link without replay when valid is %s', async valid => {
  const send = vi.fn().mockResolvedValueOnce(success({ valid: true }))
    .mockRejectedValueOnce(new DOMException('Timed out', 'TimeoutError'))
    .mockResolvedValueOnce(success({ valid }));
  open(resetUrl, send);
  await submitPassword();
  if (valid) {
    await screen.findByText(/still active/);
    expect(screen.getByLabelText('New password').value).toBe(password);
    expect(button('Reset password').disabled).toBe(false);
  } else {
    await screen.findByText('Check your sign-in');
    expect(screen.queryByLabelText('New password')).toBeNull();
  }
  expect(send.mock.calls.map(([url]) => url)).toEqual([path + '/status', path, path + '/status']);
});

test('a verified dashboard rechecks its session when another tab resets the password', async () => {
  let channel;
  vi.stubGlobal('BroadcastChannel', class {
    constructor() { channel = this; }
    close() {}
  });
  const session = vi.fn().mockReturnValueOnce(success({ user })).mockImplementation(guest);
  open('/dashboard', vi.fn(), session);
  await screen.findByText(user.email);
  await act(async () => channel.onmessage({ data: 'refresh' }));
  await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/login'));
  expect(screen.queryByText(user.email)).toBeNull();
});
