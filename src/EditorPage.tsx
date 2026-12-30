import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { toggleBold, toggleHeading, toggleItalic, toggleLink, toggleList } from './bodyFormat';
import {
  createArticle,
  fetchArticle,
  updateArticle,
  type ArticleInput,
  type ArticleLookup,
  type ArticleSource,
  type User,
} from './api';
import { Cover } from './Cover';
import {
  moveLegacyDraft,
  readDraft,
  removeDraft,
  writeDraft,
  type EditorDraft,
} from './editorDrafts';
import { EditorPreview } from './EditorPreview';
import { fromLocalInput, toLocalInput } from './format';
import { SeriesField } from './SeriesField';
import { filledSources } from './sources';
import { SourcesField } from './SourcesField';
import { storedToken } from './session';

type Props = {
  user: User;
  slug?: string;
};

// `draft` formda düzenlenmez; hangi düğmeye basıldığı belirler. `publishAt` ayrı tutulur.
type FormValues = Omit<
  ArticleInput,
  'draft' | 'publishAt' | 'series' | 'sources' | 'contentWarning'
> & {
  series: string;
  contentWarning: string;
  sources: ArticleSource[];
};

type Action = 'publish' | 'draft' | 'schedule';

type FormProps = Props & {
  initial: FormValues;
  // Alanın açılış değeri (yerel saat); zamanlanmamış makalede boştur.
  initialPublishAt?: string;
  // Yayımlanmış makale taslağa çevrilemez ve zamanlanamaz.
  canSaveDraft: boolean;
  // Düzenlenen makalenin değişmeyen kimliği; yeni makalede yoktur.
  id?: number;
  // Eski biçimde saklanmış kopyayı bulmak için; yeni makalede yoktur.
  createdAt?: string;
};

const emptyArticle: FormValues = {
  title: '',
  description: '',
  body: '',
  tagList: [],
  series: '',
  contentWarning: '',
  sources: [],
};

// Eski kopyada kaynak yoktur; geri getirilince kayıtlı kaynaklar kaldığı için fark sayılmaz.
const sameSources = (first: EditorDraft['sources'], second: EditorDraft['sources']) =>
  first === undefined ||
  second === undefined ||
  (first.length === second.length &&
    first.every(
      (source, index) => source.name === second[index].name && source.url === second[index].url,
    ));

const formats = [
  ['Kalın', toggleBold],
  ['Eğik', toggleItalic],
  ['Başlık', toggleHeading],
  ['Liste', toggleList],
  ['Link', toggleLink],
] as const;

// Değişikliği tarayıcıya yazılmış gibi yaptırır; böylece `Ctrl+Z` ile geri alınabilir. Yalnızca
// değişen aralık yazılır. Tarayıcı desteklemiyorsa false döner.
function insertText(area: HTMLTextAreaElement, next: string): boolean {
  if (typeof document.execCommand !== 'function') return false;
  const previous = area.value;
  let from = 0;
  while (from < previous.length && previous[from] === next[from]) from++;
  let kept = 0;
  const limit = Math.min(previous.length, next.length) - from;
  while (kept < limit && previous[previous.length - 1 - kept] === next[next.length - 1 - kept]) {
    kept++;
  }
  // Boş metin eklemek her tarayıcıda silme sayılmaz: aralığa komşu bir karakter katılır.
  if (next.length - kept === from) {
    if (from > 0) from--;
    else if (kept > 0) kept--;
  }
  area.setSelectionRange(from, previous.length - kept);
  document.execCommand('insertText', false, next.slice(from, next.length - kept));
  return area.value === next;
}

const sameDraft = (first: EditorDraft, second: EditorDraft) =>
  first.title === second.title &&
  first.description === second.description &&
  first.body === second.body &&
  first.series === second.series &&
  first.publishAt === second.publishAt &&
  // Eski kopyada uyarı yoktur; geri getirilince kayıtlı uyarı kaldığı için fark sayılmaz.
  (first.contentWarning === undefined ||
    second.contentWarning === undefined ||
    first.contentWarning === second.contentWarning) &&
  first.tagList.length === second.tagList.length &&
  first.tagList.every((tag, index) => tag === second.tagList[index]) &&
  sameSources(first.sources, second.sources);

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
      initial={{
        title,
        description,
        body,
        tagList,
        series: series ?? '',
        contentWarning: article.contentWarning ?? '',
        sources: article.sources ?? [],
      }}
      initialPublishAt={publishAt ? toLocalInput(publishAt) : ''}
      canSaveDraft={draft}
      id={article.id}
      createdAt={article.createdAt}
    />
  );
}

function EditorForm(props: FormProps) {
  const { user, slug, initial, initialPublishAt = '', canSaveDraft, id, createdAt } = props;
  const navigate = useNavigate();
  const [values, setValues] = useState(initial);
  const [publishAt, setPublishAt] = useState(initialPublishAt);
  const [tag, setTag] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const opening: EditorDraft = { ...initial, publishAt: initialPublishAt };
  // Seçim bekleyen kopya; varken form kilitlidir. Kopya sayfanın açıldığı hesaba yazılır: başka
  // sekmede oturum değişse de öteki hesaba geçmez.
  const [pending, setPending] = useState(() => {
    if (id !== undefined && createdAt !== undefined) moveLegacyDraft(user.token, createdAt, id);
    let stored = readDraft(user.token, id);
    // Yayımlanmış makalede yayın zamanı alanı yoktur; kopyadaki değer yok sayılır.
    if (stored && !canSaveDraft) stored = { ...stored, publishAt: initialPublishAt };
    if (stored && sameDraft(stored, opening)) {
      removeDraft(user.token, id);
      return null;
    }
    return stored;
  });
  const locked = pending !== null;
  // Yalnızca değişiklik saklanır: sayfayı açmak başka sekmenin kopyasına dokunmaz.
  const lastSeen = useRef(opening);

  useEffect(() => {
    const current: EditorDraft = { ...values, publishAt };
    if (sameDraft(current, lastSeen.current)) return;
    lastSeen.current = current;
    if (sameDraft(current, opening)) removeDraft(user.token, id);
    else writeDraft(user.token, id, current);
  }, [values, publishAt]);

  const bodyArea = useRef<HTMLTextAreaElement>(null);
  // `insertText` yoksa seçim, yeni gövde çizildikten sonra konur.
  const nextSelection = useRef<[number, number] | null>(null);

  useLayoutEffect(() => {
    if (!nextSelection.current) return;
    bodyArea.current?.setSelectionRange(...nextSelection.current);
    nextSelection.current = null;
  }, [values.body]);

  function format(toggle: (typeof formats)[number][1]) {
    const area = bodyArea.current;
    if (!area) return;
    area.focus();
    const { value, selectionStart, selectionEnd } = area;
    const { text, start, end } = toggle(value, selectionStart, selectionEnd);
    if (text === value) return;
    if (insertText(area, text)) {
      area.setSelectionRange(start, end);
    } else {
      nextSelection.current = [start, end];
      setValues((current) => ({ ...current, body: text }));
    }
  }

  const [previewing, setPreviewing] = useState(false);
  // Önizlemeye geçerken formun kaydırma konumu; henüz önizlenmediyse null.
  const formScroll = useRef<number | null>(null);

  // Önizleme en üstten açılır; dönüşte form yeniden göründükten sonra eski konuma gidilir.
  useLayoutEffect(() => {
    if (formScroll.current === null) return;
    window.scrollTo({ top: previewing ? 0 : formScroll.current, behavior: 'instant' });
  }, [previewing]);

  function openPreview() {
    formScroll.current = window.scrollY;
    setPreviewing(true);
  }

  function restore() {
    if (!pending) return;
    const {
      publishAt: storedPublishAt,
      contentWarning = initial.contentWarning,
      sources = initial.sources,
      ...stored
    } = pending;
    setValues({ ...stored, contentWarning, sources });
    setPublishAt(storedPublishAt);
    setPending(null);
  }

  function discard() {
    removeDraft(user.token, id);
    setPending(null);
  }

  const change =
    (field: 'title' | 'description' | 'body' | 'contentWarning') => (event: { target: { value: string } }) => {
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
    if (locked) return;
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
    const { sources, contentWarning, ...fields } = values;
    const input: ArticleInput = { ...fields, draft: action !== 'publish' };
    // Kaynağı olmayan ve satır eklenmeyen makalede alan gönderilmez.
    const filled = filledSources(sources);
    if (filled.length > 0 || initial.sources.length > 0) input.sources = filled;
    // Uyarısı olmayan ve uyarı yazılmayan makalede alan gönderilmez.
    if (contentWarning || initial.contentWarning) input.contentWarning = contentWarning;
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
      // Cevap gelmeden sayfadan ayrılınmış olsa da kopya silinir.
      removeDraft(user.token, id);
      navigate(`/article/${encodeURIComponent(result.article.slug)}`);
    } else {
      setErrors(result.errors);
      setSaving(false);
    }
  }

  // Form kaldırılmaz, gizlenir: yazılanlar ve imleç korunur.
  const form = (
    <div className="editor-page" hidden={previewing}>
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
            {locked && (
              <div className="draft-notice" role="status">
                <p>Kaydedilmemiş yazın var</p>
                <div className="btn-row">
                  <button className="btn btn-primary" type="button" onClick={restore}>
                    Geri getir
                  </button>
                  <button className="btn btn-outline-secondary" type="button" onClick={discard}>
                    At
                  </button>
                </div>
              </div>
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
                  disabled={locked}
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
                  disabled={locked}
                />
              </fieldset>
              <fieldset className="form-group">
                <input
                  className="form-control"
                  name="contentWarning"
                  type="text"
                  placeholder="İçerik uyarısı (isteğe bağlı)"
                  value={values.contentWarning}
                  onChange={change('contentWarning')}
                  disabled={locked}
                />
              </fieldset>
              <fieldset className="form-group">
                <div className="btn-row format-toolbar" role="toolbar" aria-label="Biçimlendirme">
                  {formats.map(([name, toggle]) => (
                    <button
                      key={name}
                      className="btn btn-outline-secondary"
                      type="button"
                      disabled={locked}
                      onClick={() => format(toggle)}
                    >
                      {name}
                    </button>
                  ))}
                </div>
                <textarea
                  ref={bodyArea}
                  className="form-control"
                  name="body"
                  rows={8}
                  placeholder="Makalenizi yazın (Markdown)"
                  value={values.body}
                  onChange={change('body')}
                  disabled={locked}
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
                  disabled={locked}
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
                disabled={locked}
                token={storedToken() ?? user.token}
                onChange={(series) => setValues((current) => ({ ...current, series }))}
              />
              <SourcesField
                sources={values.sources}
                disabled={locked}
                onChange={(sources) => setValues((current) => ({ ...current, sources }))}
              />
              {canSaveDraft && (
                <fieldset className="form-group">
                  <input
                    className="form-control"
                    name="publishAt"
                    type="datetime-local"
                    aria-label="Yayın zamanı"
                    value={publishAt}
                    disabled={locked}
                    onChange={(event) => setPublishAt(event.target.value)}
                    // Enter formu gönderip makaleyi hemen yayımlamamalı.
                    onKeyDown={(event) => event.key === 'Enter' && event.preventDefault()}
                  />
                </fieldset>
              )}
              <div className="publish-bar">
                <button className="btn btn-lg btn-primary" type="submit" disabled={saving || locked}>
                  Makaleyi Yayımla
                </button>
                {canSaveDraft && (
                  <button
                    className="btn btn-lg btn-outline-primary"
                    type="button"
                    disabled={saving || locked}
                    onClick={() => save('draft')}
                  >
                    Taslak Kaydet
                  </button>
                )}
                {canSaveDraft && (
                  <button
                    className="btn btn-lg btn-outline-primary"
                    type="button"
                    disabled={saving || locked}
                    onClick={() => save('schedule')}
                  >
                    Makaleyi Zamanla
                  </button>
                )}
                <button
                  className="btn btn-lg btn-outline-primary"
                  type="button"
                  disabled={saving || locked}
                  onClick={openPreview}
                >
                  Önizle
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {form}
      {previewing && (
        <EditorPreview
          title={values.title}
          description={values.description}
          body={values.body}
          tagList={values.tagList}
          sources={values.sources.filter((source) => source.name.trim() && source.url.trim())}
          author={user}
          onBack={() => setPreviewing(false)}
        />
      )}
    </>
  );
}
