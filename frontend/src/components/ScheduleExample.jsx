export default function ScheduleExample() {
  return (
    <aside className="example" aria-label="Scheduling example">
      <div className="example-header">
        <span>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3" y="5" width="18" height="16" rx="3" />
            <path d="M7.5 3v4m9-4v4M3 10h18" />
          </svg>
          Example schedule
        </span>
        <span>14:00 – 16:00</span>
      </div>

      <div className="schedule" aria-hidden="true">
        {['14:00', '14:30', '15:00', '15:30', '16:00'].map((time) => (
          <div key={time} className="tick">{time}</div>
        ))}
        <div className="events">
          <div className="event fixed">
            <strong>Team sync</strong>
            <span>14:00 – 15:00</span>
          </div>
          <div className="event overlap">
            <s>Design review</s>
            <svg width="18" height="22" viewBox="0 0 18 22">
              <path d="M9 2v17m-6-6 6 6 6-6" />
            </svg>
          </div>
          <div className="event moved">
            <strong>Design review</strong>
            <span>15:00 – 16:00</span>
            <svg width="20" height="20" viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="9" />
              <path d="m8 12 3 3 5-6" />
            </svg>
          </div>
        </div>
      </div>

      <div className="caption">
        <h2>Two meetings. No overlap.</h2>
        <p>The 14:30 design review clashes with team sync. Moving it to 15:00 gives each meeting a full hour.</p>
      </div>
    </aside>
  );
}
