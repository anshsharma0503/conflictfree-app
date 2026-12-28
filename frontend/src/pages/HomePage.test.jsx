import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import HomePage from './HomePage.jsx';

vi.mock('../context/AuthContext.jsx', () => ({ useAuth: () => ({ user: null }) }));

function healthResponse(database) {
  return Response.json({
    success: true,
    message: 'ConflictFree API is running',
    health: { database, status: database === 'connected' ? 'ok' : 'degraded' },
  });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test('a database outage leaves the API running and a fresh check clears the warning', async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(healthResponse('disconnected'))
    .mockResolvedValueOnce(healthResponse('connected'));
  vi.stubGlobal('fetch', fetch);
  render(<HomePage />, { wrapper: MemoryRouter });

  expect(screen.getByRole('button').disabled).toBe(true);
  await screen.findByText('Disconnected');
  expect(screen.getByRole('status').textContent).toContain('Running');
  expect(screen.getByRole('status').textContent).toContain('Start MongoDB');
  expect(fetch).toHaveBeenCalledWith('/api/health', expect.objectContaining({
    credentials: 'include',
  }));

  fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
  await screen.findByText('Connected');
  expect(screen.queryByText(/Start MongoDB/)).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(2);
});

test('network failure leaves database status unknown and retry recovers', async () => {
  vi.stubGlobal('fetch', vi.fn()
    .mockRejectedValueOnce(new TypeError('network failed'))
    .mockResolvedValueOnce(healthResponse('connected')));
  render(<HomePage />, { wrapper: MemoryRouter });

  await screen.findByText('Unavailable');
  expect(screen.getByRole('status').textContent).toContain('Unknown');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await screen.findByText('Connected');
  expect(screen.queryByText(/Could not reach/)).toBeNull();
});

test('a proxy error cannot be mistaken for a healthy service or expose its body', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('internal details', { status: 502 })));
  render(<HomePage />, { wrapper: MemoryRouter });

  await screen.findByText('Unavailable');
  expect(screen.queryByText(/internal details/)).toBeNull();
  expect(screen.getByRole('button', { name: 'Try again' }).disabled).toBe(false);
});
