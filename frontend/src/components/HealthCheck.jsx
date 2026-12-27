import { useEffect, useState } from 'react';
import { apiRequest } from '../services/apiClient.js';

const databaseStates = {
  connected: { database: 'Connected' },
  connecting: { database: 'Connecting', warning: 'Waiting for MongoDB. Check again in a few seconds.' },
  disconnected: { database: 'Disconnected', warning: 'Start MongoDB and check again.' },
};

async function checkHealth(signal) {
  try {
    const { health } = await apiRequest('/health', { signal });
    const state = databaseStates[health?.database];
    if (!state?.database) throw new Error('The API returned an incomplete health report.');
    return { api: 'Running', ...state, button: 'Check again' };
  } catch (error) {
    const warning = signal.aborted ? 'The health check timed out. Try again.' : error.message;
    return { api: 'Unavailable', database: 'Unknown', warning, button: 'Try again' };
  }
}

function Service({ name, state, children }) {
  return (
    <div className="service">
      <dt>
        <svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true">{children}</svg>
        {name}
      </dt>
      <dd data-state={state}>{state}</dd>
    </div>
  );
}

export default function HealthCheck() {
  const [report, setReport] = useState(null);
  const checking = report === null;

  useEffect(() => {
    if (!checking) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(6000)]);

    checkHealth(signal).then((result) => {
      if (controller.signal.aborted) return;
      setReport({ ...result, time: new Date().toLocaleTimeString([], { hour12: false }) });
    });
    return () => controller.abort();
  }, [checking]);

  return (
    <section className="health" aria-label="System status">
      <div role="status" aria-atomic="true">
        <dl>
          <Service name="Scheduler API" state={report?.api ?? 'Checking'}>
            <rect x="3" y="3" width="18" height="7" rx="2" />
            <rect x="3" y="14" width="18" height="7" rx="2" />
            <path d="M7 6.5h.5 M7 17.5h.5" />
          </Service>
          <Service name="MongoDB" state={report?.database ?? 'Checking'}>
            <ellipse cx="12" cy="5" rx="8" ry="3" />
            <path d="M4 5v14a8 3 0 0 0 16 0V5 M4 12a8 3 0 0 0 16 0" />
          </Service>
        </dl>
        {report?.warning && <p className="warning">{report.warning}</p>}
      </div>
      <button className="button" type="button" disabled={checking} onClick={() => setReport(null)}>
        <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M20.5 10A8.5 8.5 0 0 0 6 6L3.5 9m0-6v6h6M3.5 14A8.5 8.5 0 0 0 18 18l2.5-3m0 6v-6h-6" />
        </svg>
        {report?.button ?? 'Checking status…'}
      </button>
      <p className="checked">
        {report && <>Last checked at <time>{report.time}</time></>}
      </p>
    </section>
  );
}
