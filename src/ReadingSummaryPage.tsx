import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { fetchReadingSummary, type ReadingSummaryResult, type ReadingWeek } from './api';
import { ReadingGoalSection } from './ReadingGoalSection';
import { storedToken } from './session';

// API takvim tarihi verir; UTC'de okunup UTC'de yazılınca tarayıcının saat dilimi günü kaydırmaz.
const weekFormat = new Intl.DateTimeFormat('tr-TR', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  timeZone: 'UTC',
});

function Week({ week, current }: { week: ReadingWeek; current: boolean }) {
  return (
    <section className="reading-week">
      <h2>
        {current && 'Bu hafta: '}
        {weekFormat.formatRange(new Date(week.start), new Date(week.end))}
      </h2>
      {week.articlesCount === 0 ? (
        <p>Okuduğunuz yazı yok.</p>
      ) : (
        <>
          <p>{`${week.articlesCount} yazı`}</p>
          {week.tags.length > 0 && (
            <ul aria-label="Etiketler">
              {week.tags.map(({ name, count }) => (
                <li key={name}>{`${name} (${count})`}</li>
              ))}
            </ul>
          )}
          <ul aria-label="Yazarlar">
            {week.authors.map(({ username, count }) => (
              <li key={username}>
                <Link to={`/profile/${encodeURIComponent(username)}`}>
                  {`${username} (${count})`}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function Summary() {
  const [summary, setSummary] = useState<ReadingSummaryResult | { status: 'loading' }>({
    status: 'loading',
  });

  useEffect(() => {
    let active = true;
    fetchReadingSummary(storedToken() ?? '').then((result) => {
      if (active) setSummary(result);
    });
    return () => {
      active = false;
    };
  }, []);

  if (summary.status === 'loading') return null;
  if (summary.status === 'error') return <p>{summary.message}</p>;

  return (
    <>
      {!summary.enabled && <p>Okuma geçmişi kapalı; yeni okumalar özete girmez.</p>}
      {summary.weeks.map((week, index) => (
        <Week key={week.start} week={week} current={index === 0} />
      ))}
    </>
  );
}

export function ReadingSummaryPage() {
  return (
    <div className="reading-summary-page">
      <div className="container page">
        <div className="row">
          <div className="col-xs-12 col-md-10 offset-md-1 list-column">
            <h1>Okuma Özeti</h1>
            <ReadingGoalSection />
            <Summary />
          </div>
        </div>
      </div>
    </div>
  );
}
