// Tek bir grubun sayfası: üyeler, yazıları, ad değiştirme ve silme.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import {
  deleteGroup,
  fetchGroupArticles,
  renameGroup,
  setGroupAuthor,
  type ArticlePreview,
  type FollowGroup,
  type FollowGroupArticles,
} from './api';
import { DeleteDialog } from './DeleteDialog';
import { ErrorMessages } from './ErrorMessages';
import { ArticleCard, PAGE_SIZE, Pagination, readPage } from './HomePage';
import { NotFound } from './NotFound';
import { GROUPS_PATH } from './paths';
import { storedToken } from './session';

export function GroupPage({ id }: { id: string }) {
  const [searchParams] = useSearchParams();
  const page = readPage(searchParams.get('page'));
  // `key` sayfaya bağlıdır: adres değişince eski liste gösterilmez.
  return <GroupContent key={page} id={id} page={page} />;
}

function GroupContent({ id, page }: { id: string; page: number }) {
  const navigate = useNavigate();
  const [data, setData] = useState<FollowGroupArticles | { status: 'loading' }>({
    status: 'loading',
  });
  // Yazar çıkarılınca sayfa yeniden alınır: yazıları listeden düşer.
  const [version, setVersion] = useState(0);
  const [errors, setErrors] = useState<string[]>([]);
  // Gruptan çıkarılmakta olan yazarlar.
  const [removing, setRemoving] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    const range = { limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE };
    fetchGroupArticles(id, range, storedToken() ?? '').then((result) => {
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
      <div className="group-page">
        <div className="container page">
          <p>{data.message}</p>
        </div>
      </div>
    );
  }

  const { group, articles, articlesCount } = data;
  const path = `${GROUPS_PATH}/${group.id}`;
  // Üye çıkınca sayfa sayısı azalabilir: yeni son sayfaya dönülür.
  const lastPage = Math.ceil(articlesCount / PAGE_SIZE);
  if (articles.length === 0 && lastPage > 0 && page > lastPage) {
    return <Navigate to={lastPage === 1 ? path : `${path}?page=${lastPage}`} replace />;
  }

  async function remove(username: string) {
    setErrors([]);
    setRemoving((current) => [...current, username]);
    const result = await setGroupAuthor(storedToken() ?? '', group.id, username, false);
    if (result.ok) setVersion((current) => current + 1);
    else setErrors(result.errors);
    setRemoving((current) => current.filter((item) => item !== username));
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

  function applyGroup(changed: FollowGroup) {
    setData((current) => (current.status === 'ok' ? { ...current, group: changed } : current));
  }

  return (
    <div className="group-page">
      <div className="container page">
        <div className="row">
          <div className="col-xs-12 col-md-10 offset-md-1 list-column">
            <h1>{group.name}</h1>
            <GroupActions
              group={group}
              onRenamed={applyGroup}
              onDeleted={() => navigate(GROUPS_PATH)}
              onErrors={setErrors}
            />
            <ErrorMessages errors={errors} />
            <ul className="group-authors">
              {group.authors.map((username) => (
                <li className="group-author" key={username}>
                  <Link to={`/profile/${encodeURIComponent(username)}`}>{username}</Link>
                  <button
                    className="btn btn-sm btn-outline-secondary"
                    type="button"
                    disabled={removing.includes(username)}
                    onClick={() => remove(username)}
                  >
                    Gruptan Çıkar: {username}
                  </button>
                </li>
              ))}
            </ul>
            {group.authors.length === 0 ? (
              <div className="empty-feed-message">Bu grupta yazar yok.</div>
            ) : (
              articles.length === 0 && (
                <div className="empty-feed-message">Bu grupta yazı yok.</div>
              )
            )}
            {articles.map((article) => (
              <ArticleCard
                key={article.slug}
                article={article}
                onFavorite={applyFavorite}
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

type ActionsProps = {
  group: FollowGroup;
  onRenamed: (group: FollowGroup) => void;
  onDeleted: () => void;
  onErrors: (errors: string[]) => void;
};

function GroupActions({ group, onRenamed, onDeleted, onErrors }: ActionsProps) {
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
    const result = await renameGroup(storedToken() ?? '', group.id, name ?? '');
    if (result.ok) {
      onRenamed(result.group);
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
    const result = await deleteGroup(storedToken() ?? '', group.id);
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
            onClick={() => setName(group.name)}
          >
            Adını Değiştir
          </button>
          <button
            ref={opener}
            className="btn btn-sm btn-outline-danger"
            type="button"
            onClick={() => setConfirming(true)}
          >
            Grubu Sil
          </button>
        </div>
      ) : (
        <form onSubmit={rename}>
          <div className="form-group">
            <label htmlFor="group-name">Grup adı</label>
            <input
              id="group-name"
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
      {confirming && (
        <DeleteDialog
          title="Grup silinsin mi?"
          text="Yazarları takip etmeye devam edersiniz."
          confirmLabel="Grubu Sil"
          deleting={deleting}
          onConfirm={remove}
          onCancel={closeDialog}
        />
      )}
    </>
  );
}
