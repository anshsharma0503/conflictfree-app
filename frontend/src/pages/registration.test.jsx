import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import App from '../App.jsx';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function openSignup() {
  render(<MemoryRouter initialEntries={['/register']}><App /></MemoryRouter>);
  const fields = { Name: 'Riya Sharma', Email: 'riya@example.com', Password: 'local test password' };
  for (const [label, value] of Object.entries(fields)) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
}

test('keeps a failed signup editable, retries with the browser timezone and shows the saved profile', async () => {
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const user = { id: '42', name: 'Riya Sharma', email: 'riya2@example.com', timezone };
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ success: false, googleEnabled: true }, { status: 401 }))
    .mockResolvedValueOnce(Response.json({
      success: false, error: { message: 'An account with this email already exists.' },
    }, { status: 409 }))
    .mockResolvedValueOnce(Response.json({ success: true, user }, { status: 201 }));
  vi.stubGlobal('fetch', fetch);
  openSignup();

  await screen.findByRole('link', { name: 'Sign in with Google' });
  const submit = screen.getByRole('button', { name: 'Create account' });
  fireEvent.click(submit);
  expect(submit.disabled).toBe(true);
  expect((await screen.findByRole('alert')).textContent).toContain('already exists');
  expect(screen.getByRole('link', { name: 'Sign in with Google' })).toBeTruthy();
  expect(screen.getByLabelText('Name').value).toBe(user.name);
  expect(screen.getByLabelText('Password').value).toBe('local test password');
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: user.email } });
  fireEvent.click(submit);

  await screen.findByText('Account created');
  expect(screen.getByText(user.email)).toBeTruthy();
  expect(screen.queryByLabelText('Password')).toBeNull();
  const [url, options] = fetch.mock.calls[2];
  expect(url).toBe('/api/auth/register');
  expect(options.method).toBe('POST');
  expect(options.credentials).toBe('include');
  expect(options.headers['Content-Type']).toBe('application/json');
  expect(JSON.parse(options.body)).toEqual({
    name: user.name, email: user.email, password: 'local test password', timezone,
  });
});

test('missing browser timezone falls back to UTC and a network error allows retry', async () => {
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({});
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ success: false }, { status: 401 }))
    .mockRejectedValueOnce(new TypeError('offline'))
    .mockResolvedValueOnce(Response.json({ success: false, googleEnabled: false }, { status: 401 }));
  vi.stubGlobal('fetch', fetch);
  openSignup();
  expect(screen.getByText('UTC')).toBeTruthy();
  fireEvent.click(screen.getByRole('button'));
  expect((await screen.findByRole('alert')).textContent).toContain('Try signing in');
  expect(fetch.mock.calls.map(([url]) => url)).toEqual(['/api/auth/me', '/api/auth/register', '/api/auth/me']);
  expect(JSON.parse(fetch.mock.calls[1][1].body).timezone).toBe('UTC');
  expect(screen.getByLabelText('Email').value).toBe('riya@example.com');
  expect(screen.getByRole('button').disabled).toBe(false);
});
