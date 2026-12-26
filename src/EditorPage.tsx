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
import { storedToken } from './session';

type Props = {
  user: User;
  slug?: string;
};

// `draft` formda düzenlenmez; hangi düğmeye basıldığı belirler.
type FormValues = Omit<ArticleInput, 'draft'>;

type FormProps = Props & {
  initial: FormValues;
  // Yayımlanmış makale taslağa çevrilemez.
  canSaveDraft: boolean;
};

const emptyArticle: FormValues = { title: '', description: '', body: '', tagList: [] };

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
          <p>{lookup.status === 'not-found' ? 'Article not found' : lookup.message}</p>
        </div>
      </div>
    );
  }
  const { article } = lookup;
  if (article.author.username !== user.username) {
    return <Navigate to={`/article/${encodeURIComponent(article.slug)}`} replace />;
  }
  const { title, description, body, tagList, draft } = article;
  return (
    <EditorForm
      user={user}
      slug={slug}
      initial={{ title, description, body, tagList }}
      canSaveDraft={draft}
    />
  );
}

function EditorForm({ user, slug, initial, canSaveDraft }: FormProps) {
  const navigate = useNavigate();
  const [values, setValues] = useState(initial);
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
    save(false);
  }

  async function save(draft: boolean) {
    setErrors([]);
    setSaving(true);
    const token = storedToken() ?? user.token;
    const result =
      slug === undefined
        ? await createArticle(token, { ...values, draft })
        : await updateArticle(token, slug, { ...values, draft });
    if (result.ok) {
      navigate(`/article/${encodeURIComponent(result.article.slug)}`);
    } else {
      setErrors(result.errors);
      setSaving(false);
    }
  }

  return (
    <div className="editor-page">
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
                  className="form-control form-control-lg"
                  name="title"
                  type="text"
                  placeholder="Article Title"
                  value={values.title}
                  onChange={change('title')}
                />
              </fieldset>
              <fieldset className="form-group">
                <input
                  className="form-control"
                  name="description"
                  type="text"
                  placeholder="What's this article about?"
                  value={values.description}
                  onChange={change('description')}
                />
              </fieldset>
              <fieldset className="form-group">
                <textarea
                  className="form-control"
                  name="body"
                  rows={8}
                  placeholder="Write your article (in markdown)"
                  value={values.body}
                  onChange={change('body')}
                />
              </fieldset>
              <fieldset className="form-group">
                <input
                  className="form-control"
                  type="text"
                  placeholder="Enter tags"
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
              <button className="btn btn-lg pull-xs-right btn-primary" type="submit" disabled={saving}>
                Publish Article
              </button>
              {canSaveDraft && (
                <button
                  className="btn btn-lg pull-xs-right btn-outline-primary"
                  type="button"
                  disabled={saving}
                  onClick={() => save(true)}
                >
                  Save Draft
                </button>
              )}
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
