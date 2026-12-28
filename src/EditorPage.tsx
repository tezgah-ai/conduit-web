import { useEffect, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Navigate, useNavigate } from 'react-router';
import {
  createArticle,
  fetchArticle,
  updateArticle,
  type ArticleInput,
  type ArticleLookup,
  type User,
} from './api';
import { Cover } from './Cover';
import { fromLocalInput, toLocalInput } from './format';
import { SeriesField } from './SeriesField';
import { storedToken } from './session';

type Props = {
  user: User;
  slug?: string;
};

// `draft` formda düzenlenmez; hangi düğmeye basıldığı belirler. `publishAt` ayrı tutulur.
type FormValues = Omit<ArticleInput, 'draft' | 'publishAt' | 'series'> & { series: string };

type Action = 'publish' | 'draft' | 'schedule';

type FormProps = Props & {
  initial: FormValues;
  // Alanın açılış değeri (yerel saat); zamanlanmamış makalede boştur.
  initialPublishAt?: string;
  // Yayımlanmış makale taslağa çevrilemez ve zamanlanamaz.
  canSaveDraft: boolean;
};

const emptyArticle: FormValues = { title: '', description: '', body: '', tagList: [], series: '' };

// `/editor/:slug`: form yalnızca makale okunduktan sonra ve yalnızca yazara açılır.
export function EditorPage({ user, slug }: Props) {
  const [lookup, setLookup] = useState<ArticleLookup | { status: 'loading' }>({
    status: 'loading',
  });

  useEffect(() => {
    if (slug === undefined) return;
    let active = true;
    fetchArticle(slug, storedToken()).then((result) => {
      if (active) setLookup(result);
    });
    return () => {
      active = false;
    };
  }, [slug]);

  if (slug === undefined) return <EditorForm user={user} initial={emptyArticle} canSaveDraft />;
  if (lookup.status === 'loading') return null;
  if (lookup.status !== 'ok') {
    return (
      <div className="editor-page">
        <div className="container page">
          <p>{lookup.status === 'not-found' ? 'Makale bulunamadı' : lookup.message}</p>
        </div>
      </div>
    );
  }
  const { article } = lookup;
  if (article.author.username !== user.username) {
    return <Navigate to={`/article/${encodeURIComponent(article.slug)}`} replace />;
  }
  // Eski `slug` ile açılan adres, geçmişe kayıt eklemeden güncel adresle değiştirilir.
  if (article.slug !== slug) {
    return <Navigate to={`/editor/${encodeURIComponent(article.slug)}`} replace />;
  }
  const { title, description, body, tagList, series, draft, publishAt } = article;
  return (
    <EditorForm
      user={user}
      slug={slug}
      initial={{ title, description, body, tagList, series: series ?? '' }}
      initialPublishAt={publishAt ? toLocalInput(publishAt) : ''}
      canSaveDraft={draft}
    />
  );
}

function EditorForm({ user, slug, initial, initialPublishAt = '', canSaveDraft }: FormProps) {
  const navigate = useNavigate();
  const [values, setValues] = useState(initial);
  const [publishAt, setPublishAt] = useState(initialPublishAt);
  const [tag, setTag] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const change =
    (field: 'title' | 'description' | 'body') => (event: { target: { value: string } }) => {
      const { value } = event.target;
      setValues((current) => ({ ...current, [field]: value }));
    };

  function addTag(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    // Enter etiketi ekler; formu göndermez.
    event.preventDefault();
    const added = tag.trim();
    if (added && !values.tagList.includes(added)) {
      setValues((current) => ({ ...current, tagList: [...current.tagList, added] }));
    }
    setTag('');
  }

  function removeTag(removed: string) {
    setValues((current) => ({
      ...current,
      tagList: current.tagList.filter((item) => item !== removed),
    }));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    save('publish');
  }

  // Dokunulmayan alan gönderilmez: kayıtlı zaman (saniyesiyle) korunur.
  function articleInput(action: Action): ArticleInput {
    const input: ArticleInput = { ...values, draft: action !== 'publish' };
    // Yeni makalede boş seri adı gönderilmez; düzenlemede boş ad seriden çıkarır.
    if (slug === undefined && !input.series) delete input.series;
    const untouched = publishAt === initialPublishAt;
    if (action === 'draft' && !untouched) {
      return { ...input, publishAt: publishAt ? fromLocalInput(publishAt) : null };
    }
    // Zamanı olmayan bir zamanlama isteği boş değerle gider ve API'den hata alır.
    if (action === 'schedule' && !(untouched && publishAt)) {
      return { ...input, publishAt: fromLocalInput(publishAt) };
    }
    return input;
  }

  async function save(action: Action) {
    setErrors([]);
    setSaving(true);
    const token = storedToken() ?? user.token;
    const result =
      slug === undefined
        ? await createArticle(token, articleInput(action))
        : await updateArticle(token, slug, articleInput(action));
    if (result.ok) {
      navigate(`/article/${encodeURIComponent(result.article.slug)}`);
    } else {
      setErrors(result.errors);
      setSaving(false);
    }
  }

  return (
    <div className="editor-page">
      <Cover title={values.title} tag={values.tagList[0]} columns={18} rows={5} />
      <div className="container page">
        <div className="row">
          <div className="col-md-10 offset-md-1 col-xs-12">
            {errors.length > 0 && (
              <ul className="error-messages">
                {errors.map((error) => (
                  <li key={error}>{error}</li>
                ))}
              </ul>
            )}
            {/* Doğrulama API'ye aittir; tarayıcı gönderimi engellemez. */}
            <form noValidate onSubmit={submit}>
              <fieldset className="form-group">
                <input
                  className="form-control"
                  name="title"
                  type="text"
                  placeholder="Makale başlığı"
                  value={values.title}
                  onChange={change('title')}
                />
              </fieldset>
              <fieldset className="form-group">
                <input
                  className="form-control"
                  name="description"
                  type="text"
                  placeholder="Makale ne hakkında?"
                  value={values.description}
                  onChange={change('description')}
                />
              </fieldset>
              <fieldset className="form-group">
                <textarea
                  className="form-control"
                  name="body"
                  rows={8}
                  placeholder="Makalenizi yazın (Markdown)"
                  value={values.body}
                  onChange={change('body')}
                />
              </fieldset>
              <fieldset className="form-group">
                <input
                  className="form-control"
                  type="text"
                  placeholder="Etiket girin"
                  value={tag}
                  onChange={(event) => setTag(event.target.value)}
                  onKeyDown={addTag}
                />
                <div className="tag-list">
                  {values.tagList.map((item) => (
                    <span className="tag-default tag-pill" key={item}>
                      <i className="ion-close-round" onClick={() => removeTag(item)}>
                        {/* İkon fontu yüklenmeden de görünür ve tıklanabilir olmalı. */}
                        <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                          <path d="M2 2l6 6M8 2L2 8" stroke="currentColor" strokeWidth="2" />
                        </svg>
                      </i>{' '}
                      {item}
                    </span>
                  ))}
                </div>
              </fieldset>
              <SeriesField
                value={values.series}
                token={storedToken() ?? user.token}
                onChange={(series) => setValues((current) => ({ ...current, series }))}
              />
              {canSaveDraft && (
                <fieldset className="form-group">
                  <input
                    className="form-control"
                    name="publishAt"
                    type="datetime-local"
                    aria-label="Yayın zamanı"
                    value={publishAt}
                    onChange={(event) => setPublishAt(event.target.value)}
                    // Enter formu gönderip makaleyi hemen yayımlamamalı.
                    onKeyDown={(event) => event.key === 'Enter' && event.preventDefault()}
                  />
                </fieldset>
              )}
              <div className="publish-bar">
                <button className="btn btn-lg btn-primary" type="submit" disabled={saving}>
                  Makaleyi Yayımla
                </button>
                {canSaveDraft && (
                  <button
                    className="btn btn-lg btn-outline-primary"
                    type="button"
                    disabled={saving}
                    onClick={() => save('draft')}
                  >
                    Taslak Kaydet
                  </button>
                )}
                {canSaveDraft && (
                  <button
                    className="btn btn-lg btn-outline-primary"
                    type="button"
                    disabled={saving}
                    onClick={() => save('schedule')}
                  >
                    Makaleyi Zamanla
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
