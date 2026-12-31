// `/tags` sayfası: yayımlanmış yazısı olan bütün etiketler, Türkçe harf sırasıyla.
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { fetchTagDirectory, type PopularTag } from './api';

const collator = new Intl.Collator('tr');

// `İ`/`i` ve `I`/`ı` çiftleri Türkçe kuralla, `API`/`api` gibi adlar düz kuralla eşleşir.
const matches = (name: string, query: string) =>
  name.toLocaleLowerCase('tr-TR').includes(query.toLocaleLowerCase('tr-TR')) ||
  name.toLowerCase().includes(query.toLowerCase());

// `undefined` yükleniyor, `null` alınamadı demektir.
function TagList({ tags, query }: { tags: PopularTag[] | null | undefined; query: string }) {
  if (tags === undefined) return <p>Yükleniyor…</p>;
  if (tags === null) return <p>İstek tamamlanamadı</p>;
  if (tags.length === 0) return <p>Henüz etiket yok</p>;

  const shown = tags.filter(({ name }) => matches(name, query));
  if (shown.length === 0) return <p>Eşleşen etiket yok</p>;

  return (
    <ul>
      {shown.map(({ name, count }) => (
        <li key={name}>
          <Link className="tag-pill tag-default" to={`/tag/${encodeURIComponent(name)}`}>
            {count === undefined ? name : `${name} (${count})`}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function TagsPage() {
  const [tags, setTags] = useState<PopularTag[] | null>();
  const [query, setQuery] = useState('');

  useEffect(() => {
    let active = true;
    fetchTagDirectory().then((result) => {
      if (!active) return;
      setTags(result && [...result].sort((a, b) => collator.compare(a.name, b.name)));
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="container page tag-directory">
      <h1>Etiketler</h1>
      <input
        className="form-control"
        type="search"
        aria-label="Etiketlerde ara"
        placeholder="Etiketlerde ara"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <TagList tags={tags} query={query.trim()} />
    </div>
  );
}
