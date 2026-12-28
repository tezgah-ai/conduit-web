// Yazarın makalesinin eski sürümleri: liste, seçilen sürüm ve o sürüme dönme.
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import {
  fetchVersion,
  fetchVersions,
  restoreVersion,
  type User,
  type VersionListResult,
  type VersionResult,
} from './api';
import { formatDate, toLocalInput } from './format';
import { Markdown } from './Markdown';
import { NotFound } from './NotFound';
import { storedToken } from './session';

type Props = { slug: string; user: User };

// Yerel tarih ve `SS:dd` saat.
const formatSaved = (value: string) => `${formatDate(value)} ${toLocalInput(value).slice(11)}`;

export function VersionsPage({ slug, user }: Props) {
  const navigate = useNavigate();
  const [list, setList] = useState<VersionListResult | { status: 'loading' }>({
    status: 'loading',
  });
  const [selected, setSelected] = useState<number | null>(null);
  const [opened, setOpened] = useState<VersionResult | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [restoring, setRestoring] = useState(false);
  // Dönüş isteği sürerken sayfadan ayrılan kullanıcı makaleye taşınmaz.
  const mounted = useRef(true);
  const articlePath = `/article/${encodeURIComponent(slug)}`;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    fetchVersions(slug, storedToken() ?? user.token).then((result) => {
      if (active) setList(result);
    });
    return () => {
      active = false;
    };
  }, [slug]);

  useEffect(() => {
    if (selected === null) return;
    let active = true;
    setOpened(null);
    fetchVersion(slug, selected, storedToken() ?? user.token).then((result) => {
      if (active) setOpened(result);
    });
    return () => {
      active = false;
    };
  }, [slug, selected]);

  async function restore(id: number) {
    setErrors([]);
    setRestoring(true);
    const result = await restoreVersion(storedToken() ?? user.token, slug, id);
    if (!mounted.current) return;
    if (result.ok) {
      navigate(`/article/${encodeURIComponent(result.article.slug)}`);
    } else {
      setErrors(result.errors);
      setRestoring(false);
    }
  }

  if (list.status === 'loading') return null;
  if (list.status === 'unauthenticated') return <Navigate to="/login" replace />;
  if (list.status === 'forbidden') return <Navigate to={articlePath} replace />;
  if (list.status === 'not-found') return <NotFound />;

  const messages =
    list.status === 'error'
      ? [list.message]
      : opened?.status === 'error'
        ? [opened.message]
        : errors;
  const version = opened?.status === 'ok' ? opened.version : null;

  return (
    <div className="versions-page">
      <div className="container page">
        <h1>Eski Sürümler</h1>
        <p>
          <Link to={articlePath}>Makaleye dön</Link>
        </p>
        {messages.length > 0 && (
          <ul className="error-messages">
            {messages.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        )}
        {list.status === 'ok' && list.versions.length === 0 && <p>Henüz eski sürüm yok</p>}
        {list.status === 'ok' && list.versions.length > 0 && (
          <ul className="version-list">
            {list.versions.map((item) => (
              <li className="version-item" key={item.id}>
                <button
                  type="button"
                  aria-current={item.id === selected}
                  disabled={restoring}
                  onClick={() => {
                    setErrors([]);
                    setSelected(item.id);
                  }}
                >
                  <span className="version-title">{item.title}</span>
                  <time dateTime={item.savedAt}>{formatSaved(item.savedAt)}</time>
                </button>
              </li>
            ))}
          </ul>
        )}
        {version && (
          <div className="version-content">
            <h2>{version.title}</h2>
            <p className="version-description">{version.description}</p>
            <Markdown source={version.body} />
            <ul className="tag-list">
              {version.tagList.map((tag) => (
                <li className="tag-default tag-pill tag-outline" key={tag}>
                  {tag}
                </li>
              ))}
            </ul>
            <button
              className="btn btn-primary"
              type="button"
              disabled={restoring}
              onClick={() => restore(version.id)}
            >
              Bu Sürüme Dön
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
