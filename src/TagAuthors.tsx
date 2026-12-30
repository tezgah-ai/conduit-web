import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { fetchTagAuthors, type TagAuthor } from './api';
import { avatarSrc } from './avatar';
import { storedToken } from './session';

// Etiketin en çok yazan yazarları: gösterilecek yazar yoksa bölüm çizilmez.
export function TagAuthors({ tag }: { tag: string }) {
  const [authors, setAuthors] = useState<TagAuthor[]>([]);

  useEffect(() => {
    let active = true;
    fetchTagAuthors(tag, storedToken()).then((result) => {
      if (active) setAuthors(result);
    });
    return () => {
      active = false;
    };
  }, [tag]);

  if (authors.length === 0) return null;

  return (
    <section className="tag-authors">
      <h2>En çok yazanlar</h2>
      <ul>
        {authors.map((author) => (
          <li key={author.username}>
            <img src={avatarSrc(author)} alt="" width={32} height={32} />
            <Link to={`/profile/${encodeURIComponent(author.username)}`}>{author.username}</Link>
            <span className="tag-authors-count">{author.articlesCount} yazı</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
