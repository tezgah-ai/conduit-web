import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { fetchArticleYears, type ArticleYear } from './api';

// Adresteki `year` değeri: `1900`–`2999` dışındaki her şey seçimsiz (`Tümü`) sayılır.
export const readYear = (value: string | null) =>
  value !== null && /^(19|2\d)\d\d$/.test(value) ? Number(value) : undefined;

type Props = {
  username: string;
  // Yazarın profil adresi: `Tümü` buraya, yıllar `?year=` ile buraya gider.
  path: string;
  selected: number | undefined;
};

// `key` yazara bağlıdır: başka profile geçince eski yazarın yılları gösterilmez.
export function YearFilter({ username, path, selected }: Props) {
  const [years, setYears] = useState<ArticleYear[]>([]);

  useEffect(() => {
    let active = true;
    fetchArticleYears(username).then((result) => {
      if (active) setYears(result);
    });
    return () => {
      active = false;
    };
  }, [username]);

  if (years.length === 0) return null;

  const link = (year: number | undefined, label: string) => (
    <Link
      key={year ?? 'all'}
      to={year === undefined ? path : `${path}?year=${year}`}
      className={year === selected ? 'active' : undefined}
      aria-current={year === selected ? 'page' : undefined}
    >
      {label}
    </Link>
  );

  return (
    <nav className="year-filter" aria-label="Yıllar">
      {link(undefined, 'Tümü')}
      {years.map(({ year, count }) => link(year, `${year} (${count})`))}
    </nav>
  );
}
