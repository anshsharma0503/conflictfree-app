import { afterEach, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import App from '../App.jsx';

const user = { id: '1', name: 'Riya', email: 'riya@example.com', timezone: 'UTC', emailVerified: false };
const success = data => Response.json({ success: true, ...data });
const profile = seconds => success({ user, verification: { retryAfterSeconds: seconds } });
const guest = () => Response.json({ success: false }, { status: 401 });
const token = 't'.repeat(43);
const link = '/verify-email#token=' + token;

function Location() {
  const { pathname, search, hash } = useLocation();
  return <output data-testid="location">{pathname + search + hash}</output>;
}

function open(path, fetch) {
  vi.stubGlobal('fetch', fetch);
  render(<MemoryRouter initialEntries={[path]}><App /><Location /></MemoryRouter>);
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('opening the link is safe until confirmation, then clears the URL without signing in', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(guest())
    .mockResolvedValueOnce(success({ user: { id: user.id, emailVerified: true } }));
  open(link, fetch);
  const confirm = await screen.findByRole('button', { name: 'Verify email' });
  expect(fetch).toHaveBeenCalledTimes(1);
  fireEvent.click(confirm);
  await screen.findByText('Email verified');
  await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/verify-email'));
  expect(screen.getByRole('link', { name: 'Sign in' })).toBeTruthy();
  expect(fetch.mock.calls[1]).toMatchObject(['/api/auth/verify-email', {
    method: 'POST', body: JSON.stringify({ token }),
  }]);
  expect(fetch).toHaveBeenCalledTimes(2);
});

test('an invalid link does not mark another signed-in account verified', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(profile(0))
    .mockResolvedValueOnce(Response.json({ success: false, error: { message: 'Invalid or expired.' } }, { status: 400 }));
  open(link, fetch);
  fireEvent.click(await screen.findByRole('button', { name: 'Verify email' }));
  expect((await screen.findByRole('alert')).textContent).toBe('Invalid or expired.');
  fireEvent.click(screen.getByRole('link', { name: 'Open dashboard' }));
  await screen.findByText('Pending');
});

test('a lost confirmation response rechecks the account and never submits the link twice', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(profile(0)).mockRejectedValueOnce(new TypeError('offline'))
    .mockResolvedValueOnce(success({ user: { ...user, emailVerified: true } }));
  open(link, fetch);
  fireEvent.click(await screen.findByRole('button', { name: 'Verify email' }));
  await screen.findByText(/couldn’t confirm the result/);
  fireEvent.click(await screen.findByRole('link', { name: 'Open dashboard' }));
  await screen.findByText('Verified');
  expect(fetch.mock.calls.map(([url]) => url)).toEqual(['/api/auth/me', '/api/auth/verify-email', '/api/auth/me']);
});

test('the resend button follows the server clock and honors an hourly Retry-After', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(profile(0))
    .mockResolvedValueOnce(success({ verification: { delivery: 'local', retryAfterSeconds: 60 } }))
    .mockResolvedValueOnce(Response.json({ success: false, error: { message: 'Please wait.' } },
      { status: 429, headers: { 'Retry-After': '1800' } }));
  open('/dashboard', fetch);
  const resend = await screen.findByRole('button', { name: 'Resend email' });
  vi.useFakeTimers();
  await act(async () => fireEvent.click(resend));
  expect(screen.getByText(/local mailbox/)).toBeTruthy();
  expect(resend.disabled).toBe(true);
  expect(resend.textContent).toBe('Resend in 60s');
  act(() => vi.advanceTimersByTime(60000));
  expect(resend.disabled).toBe(false);
  await act(async () => fireEvent.click(resend));
  expect(resend.textContent).toBe('Resend in 30 min');
  expect(screen.getByText('Please wait.')).toBeTruthy();
  expect(fetch.mock.calls[1][0]).toBe('/api/auth/verify-email/resend');
});

test('an uncertain resend allows only a session check until the cooldown is known', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(profile(0)).mockRejectedValueOnce(new TypeError('offline'))
    .mockRejectedValueOnce(new TypeError('offline')).mockResolvedValueOnce(profile(55));
  open('/dashboard', fetch);
  fireEvent.click(await screen.findByRole('button', { name: 'Resend email' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Check status' }));
  expect((await screen.findByRole('button', { name: 'Resend in 55s' })).disabled).toBe(true);
  expect(fetch.mock.calls.filter(([, options]) => options.method === 'POST')).toHaveLength(1);
});

test('a verification signal from another tab refreshes the server profile before hiding the banner', async () => {
  let channel;
  vi.stubGlobal('BroadcastChannel', class {
    constructor() { channel = this; }
    close() {}
  });
  const fetch = vi.fn().mockResolvedValueOnce(profile(60)).mockResolvedValueOnce(profile(30))
    .mockResolvedValueOnce(success({ user: { ...user, emailVerified: true } }));
  open('/dashboard', fetch);
  await screen.findByText('Pending');
  await act(async () => channel.onmessage({ data: 'verified' }));
  expect(screen.getByText('Pending')).toBeTruthy();
  await act(async () => channel.onmessage({ data: 'verified' }));
  await screen.findByText('Verified');
  expect(screen.queryByText('Verify your email')).toBeNull();
  expect(fetch.mock.calls.every(([url]) => url === '/api/auth/me')).toBe(true);
});
