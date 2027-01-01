export async function apiRequest(path, { body, ...options } = {}) {
  const headers = { Accept: 'application/json', ...options.headers };
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let response;
  try {
    response = await fetch(`/api${path}`, {
      ...options,
      credentials: 'include',
      headers,
      body: JSON.stringify(body),
    });
  } catch (error) {
    if (error.name === 'TimeoutError') throw new Error('The request timed out. Try again.');
    if (options.signal?.aborted) throw error;
    throw new Error('Could not reach the API. Check your connection and try again.');
  }

  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.success) {
    const seconds = Number(response.headers.get('Retry-After'));
    let message = data?.error?.message || 'The API did not respond as expected. Try again.';
    if (response.status === 429 && seconds > 0 && !data?.error?.message) {
      const minutes = Math.ceil(seconds / 60);
      message = `Too many attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`;
    }
    const error = new Error(message);
    error.status = response.status;
    if (typeof data?.error?.code === 'string') error.code = data.error.code;
    if (Number.isFinite(seconds) && seconds > 0) error.retryAfterSeconds = seconds;
    error.googleEnabled = data?.googleEnabled === true;
    throw error;
  }
  return data;
}
