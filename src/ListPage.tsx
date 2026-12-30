// Tek bir listenin sayfası: yazılar, listeden çıkarma, ad değiştirme ve silme.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import {
  deleteList,
  fetchListArticles,
  listShareLinkPath,
  renameList,
  setListArticle,
  type ArticlePreview,
  type ReadingList,
  type ReadingListArticles,
} from './api';
import { ErrorMessages } from './ErrorMessages';
import { ArticleCard, PAGE_SIZE, Pagination, readPage } from './HomePage';
import { NotFound } from './NotFound';
import { LISTS_PATH, sharedListUrl } from './paths';
import { storedToken } from './session';
import { ShareLinkSection } from './ShareLinkSection';

export function ListPage({ id }: { id: string }) {
  const [searchParams] = useSearchParams();
  const page = readPage(searchParams.get('page'));
  // `key` sayfaya bağlıdır: adres değişince eski liste gösterilmez.
  return <ListContent key={page} id={id} page={page} />;
}

function ListContent({ id, page }: { id: string; page: number }) {
  const navigate = useNavigate();
  const [data, setData] = useState<ReadingListArticles | { status: 'loading' }>({
    status: 'loading',
  });
  // Yazı çıkarılınca sayfa yeniden alınır: sonraki sayfadaki yazı buraya kayar.
  const [version, setVersion] = useState(0);
  const [errors, setErrors] = useState<string[]>([]);
  // Listeden çıkarılmakta olan yazılar.
  const [removing, setRemoving] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    const range = { limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE };
    fetchListArticles(id, range, storedToken() ?? '').then((result) => {
      if (active) setData(result);
    });
    return () => {
      active = false;
    };
  }, [id, page, version]);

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
  const path = `${LISTS_PATH}/${list.id}`;
  // Son sayfanın son yazısı çıkarılınca yeni son sayfaya dönülür.
  const lastPage = Math.ceil(articlesCount / PAGE_SIZE);
  if (articles.length === 0 && lastPage > 0 && page > lastPage) {
    return <Navigate to={lastPage === 1 ? path : `${path}?page=${lastPage}`} replace />;
  }

  async function remove(slug: string) {
    setErrors([]);
    setRemoving((current) => [...current, slug]);
    const result = await setListArticle(storedToken() ?? '', list.id, slug, false);
    if (result.ok) setVersion((current) => current + 1);
    else setErrors(result.errors);
    setRemoving((current) => current.filter((item) => item !== slug));
  }

  // Cevap yalnızca favori alanları için kullanılır; kartın öteki verisi değişmez.
  function applyFavorite({ slug, favorited, favoritesCount }: ArticlePreview) {
    setData((current) =>
      current.status !== 'ok'
        ? current
        : {
            ...current,
            articles: current.articles.map((article) =>
              article.slug === slug ? { ...article, favorited, favoritesCount } : article,
            ),
          },
    );
  }

  function applyList(changed: ReadingList) {
    setData((current) => (current.status === 'ok' ? { ...current, list: changed } : current));
  }

  return (
    <div className="list-page">
      <div className="container page">
        <div className="row">
          <div className="col-xs-12 col-md-10 offset-md-1 list-column">
            <h1>{list.name}</h1>
            <ListActions
              list={list}
              onRenamed={applyList}
              onDeleted={() => navigate(LISTS_PATH)}
              onErrors={setErrors}
            />
            <ShareLinkSection
              path={listShareLinkPath(list.id)}
              linkUrl={sharedListUrl}
              sessionToken={storedToken() ?? ''}
              onErrors={setErrors}
            />
            <ErrorMessages errors={errors} />
            {articles.length === 0 && (
              <div className="empty-feed-message">Bu listede yazı yok.</div>
            )}
            {articles.map((article) => (
              <ArticleCard
                key={article.slug}
                article={article}
                onFavorite={applyFavorite}
                authorBelow
                subheading
                action={
                  <button
                    className="btn btn-sm btn-outline-secondary"
                    type="button"
                    disabled={removing.includes(article.slug)}
                    onClick={() => remove(article.slug)}
                  >
                    Listeden Çıkar
                  </button>
                }
              />
            ))}
            <Pagination path={path} page={page} count={articlesCount} />
          </div>
        </div>
      </div>
    </div>
  );
}

type ActionsProps = {
  list: ReadingList;
  onRenamed: (list: ReadingList) => void;
  onDeleted: () => void;
  onErrors: (errors: string[]) => void;
};

function ListActions({ list, onRenamed, onDeleted, onErrors }: ActionsProps) {
  // Ad değiştirme formu açıksa alandaki metin, kapalıysa `null`.
  const [name, setName] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);

  async function rename(event: FormEvent) {
    event.preventDefault();
    onErrors([]);
    setSaving(true);
    const result = await renameList(storedToken() ?? '', list.id, name ?? '');
    if (result.ok) {
      onRenamed(result.list);
      setName(null);
    } else {
      onErrors(result.errors);
    }
    setSaving(false);
  }

  function closeDialog() {
    setConfirming(false);
    opener.current?.focus({ preventScroll: true });
  }

  async function remove() {
    onErrors([]);
    setDeleting(true);
    const result = await deleteList(storedToken() ?? '', list.id);
    if (result.ok) {
      onDeleted();
      return;
    }
    onErrors(result.errors);
    setDeleting(false);
    closeDialog();
  }

  return (
    <>
      {name === null ? (
        <div className="list-actions">
          <button
            className="btn btn-sm btn-outline-secondary"
            type="button"
            onClick={() => setName(list.name)}
          >
            Adını Değiştir
          </button>
          <button
            ref={opener}
            className="btn btn-sm btn-outline-danger"
            type="button"
            onClick={() => setConfirming(true)}
          >
            Listeyi Sil
          </button>
        </div>
      ) : (
        <form onSubmit={rename}>
          <div className="form-group">
            <label htmlFor="list-name">Liste adı</label>
            <input
              id="list-name"
              className="form-control"
              type="text"
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div className="list-actions">
            <button className="btn btn-sm btn-primary" type="submit" disabled={saving}>
              Kaydet
            </button>
            <button
              className="btn btn-sm btn-outline-secondary"
              type="button"
              disabled={saving}
              onClick={() => {
                onErrors([]);
                setName(null);
              }}
            >
              Vazgeç
            </button>
          </div>
        </form>
      )}
      {confirming && <DeleteDialog deleting={deleting} onConfirm={remove} onCancel={closeDialog} />}
    </>
  );
}

type DialogProps = {
  deleting: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

function DeleteDialog({ deleting, onConfirm, onCancel }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
    // Enter'a yanlışlıkla basmak listeyi silmesin.
    cancel.current?.focus();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="article-dialog"
      aria-labelledby="list-dialog-title"
      // `Escape`: pencereyi durum kapatır; silme sürerken vazgeçilemez.
      onCancel={(event) => {
        event.preventDefault();
        if (!deleting) onCancel();
      }}
      onClose={onCancel}
    >
      <h2 id="list-dialog-title">Liste silinsin mi?</h2>
      <p>Listedeki yazılar silinmez.</p>
      <div className="article-dialog-actions">
        <button
          className="btn btn-outline-danger"
          type="button"
          disabled={deleting}
          onClick={onConfirm}
        >
          Listeyi Sil
        </button>
        <button
          ref={cancel}
          className="btn btn-outline-secondary"
          type="button"
          disabled={deleting}
          onClick={onCancel}
        >
          Vazgeç
        </button>
      </div>
    </dialog>
  );
}
