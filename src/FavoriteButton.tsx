import { useState } from 'react';
import { useNavigate } from 'react-router';
import { setFavorite, type Article } from './api';
import { HeartIcon } from './Icons';
import { storedToken } from './session';

type Props = {
  article: Pick<Article, 'slug' | 'favorited' | 'favoritesCount'>;
  className: string;
  // Verilmezse düğmede yalnızca favori sayısı görünür (makale kartı).
  withLabel?: boolean;
  onChange: (article: Article) => void;
  onErrors: (errors: string[]) => void;
};

export function FavoriteButton({ article, className, withLabel, onChange, onErrors }: Props) {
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
    const result = await setFavorite(token, article.slug, !article.favorited);
    if (result.ok) {
      onChange(result.article);
    } else {
      onErrors(result.errors);
    }
    setPending(false);
  }

  return (
    <button
      className={`btn btn-sm ${article.favorited ? 'btn-primary' : 'btn-outline-primary'} ${className}`}
      type="button"
      disabled={pending}
      onClick={toggle}
    >
      {withLabel ? (
        <>
          <HeartIcon filled={article.favorited} />
          <span className="visually-hidden">
            {`${article.favorited ? 'Favorilerden Çıkar' : 'Favorilere Ekle'} (${article.favoritesCount})`}
          </span>
          {/* Görünen sayı stil dosyasından çizilir: düğmenin metnine ve adına ikinci kez girmez. */}
          <span className="toolbar-count" aria-hidden="true" data-count={article.favoritesCount} />
        </>
      ) : (
        <>
          <i className="ion-heart" /> {article.favoritesCount}
        </>
      )}
    </button>
  );
}
