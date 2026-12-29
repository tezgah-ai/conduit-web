// Paylaşım linkiyle açılan salt okunur okuma listesi.
import { useEffect, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router';
import { fetchSharedList, type SharedList } from './api';
import { avatarSrc } from './avatar';
import { ArticleCard, PAGE_SIZE, Pagination, readPage } from './HomePage';
import { NotFound } from './NotFound';
import { useNoIndex } from './useNoIndex';

export function SharedListPage({ token }: { token: string }) {
  const [searchParams] = useSearchParams();
  const page = readPage(searchParams.get('page'));
  useNoIndex();
  // `key` sayfaya bağlıdır: adres değişince eski sayfa gösterilmez.
  return <SharedListContent key={page} token={token} page={page} />;
}

function SharedListContent({ token, page }: { token: string; page: number }) {
  const [data, setData] = useState<SharedList | { status: 'loading' }>({ status: 'loading' });

  useEffect(() => {
    let active = true;
    const range = { limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE };
    fetchSharedList(token, range).then((result) => {
      if (active) setData(result);
    });
    return () => {
      active = false;
    };
  }, [token, page]);

  if (data.status === 'loading') return null;
  if (data.status === 'not-found') return <NotFound />;
  if (data.status === 'error') {
    return (
      <div className="list-page">
        <div className="container page">
          <p>{data.message}</p>
        </div>
      </div>
    );
  }

  const { list, articles, articlesCount } = data;
  const path = `/shared-list/${encodeURIComponent(token)}`;
  // Liste kısaldıysa boş kalan sayfadan son sayfaya dönülür.
  const lastPage = Math.ceil(articlesCount / PAGE_SIZE);
  if (articles.length === 0 && lastPage > 0 && page > lastPage) {
    return <Navigate to={lastPage === 1 ? path : `${path}?page=${lastPage}`} replace />;
  }

  return (
    <div className="list-page">
      <div className="container page">
        <div className="row">
          <div className="col-xs-12 col-md-10 offset-md-1 list-column">
            <h1>{list.name}</h1>
            <div className="list-owner">
              <img src={avatarSrc(list.owner)} alt="" />
              <span>{list.owner.username}</span>
            </div>
            {articles.length === 0 && (
              <div className="empty-feed-message">Bu listede yazı yok.</div>
            )}
            {articles.map((article) => (
              <ArticleCard
                key={article.slug}
                article={article}
                // Favori düğmesi gizli olduğu için çağrılmaz.
                onFavorite={() => {}}
                hideFavorite
                authorBelow
                subheading
              />
            ))}
            <Pagination path={path} page={page} count={articlesCount} />
          </div>
        </div>
      </div>
    </div>
  );
}
