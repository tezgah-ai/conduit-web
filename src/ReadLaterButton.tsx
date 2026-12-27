import { useState } from 'react';
import { useNavigate } from 'react-router';
import { setReadLater, type Article } from './api';
import { BookmarkIcon } from './Icons';
import { storedToken } from './session';

type Props = {
  article: Pick<Article, 'slug' | 'readLater'>;
  onChange: (article: Article) => void;
  onErrors: (errors: string[]) => void;
};

export function ReadLaterButton({ article, onChange, onErrors }: Props) {
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);

  async function toggle() {
    const token = storedToken();
    if (!token) {
      navigate('/login');
      return;
    }
    onErrors([]);
    setPending(true);
    const result = await setReadLater(token, article.slug, !article.readLater);
    if (result.ok) {
      onChange(result.article);
    } else {
      onErrors(result.errors);
    }
    setPending(false);
  }

  const label = article.readLater ? 'Okuma Listesinden Çıkar' : 'Sonra Oku';

  return (
    <button
      className="btn btn-sm btn-outline-secondary"
      type="button"
      title={label}
      disabled={pending}
      onClick={toggle}
    >
      <BookmarkIcon filled={article.readLater} />
      <span className="visually-hidden">{label}</span>
    </button>
  );
}
