export type User = {
  username: string;
  email: string;
  bio: string | null;
  image: string | null;
  token: string;
  // true ise listelerde ve makale sayfasında kapaklar gösterilmez.
  hideCovers: boolean;
  // false ise kullanıcıya yeni soru sorulamaz.
  acceptsQuestions: boolean;
  // Bildirim türü başına açık/kapalı; kapalı türde yeni bildirim oluşmaz.
  notificationPreferences: NotificationPreferences;
  // Profildeki adresler, kullanıcının verdiği sırayla.
  links?: ProfileLink[];
};

export type ProfileLink = { name: string; url: string };

// Yazım önerisi bildirimleri ayarlardan kapatılamaz; arama bildirimi her kayıtlı aramada ayrıdır.
// Öne çıkarma (`pick`), soru ve cevap bildirimlerinin de ayarı yoktur.
export type NotificationPreferences = Record<
  Exclude<
    Notification['type'],
    | 'suggestion'
    | 'suggestion_fixed'
    | 'suggestion_declined'
    | 'search'
    | 'pick'
    | 'question'
    | 'answer'
  >,
  boolean
>;

// `PUT /api/user` yalnızca gönderilen alanları ve bildirim türlerini değiştirir.
type UserChanges = Record<
  string,
  string | boolean | Partial<NotificationPreferences> | ProfileLink[]
>;

export type CurrentUserResult =
  | { status: 'authenticated'; user: User }
  | { status: 'unauthenticated' }
  | { status: 'unavailable' };

export type AuthResult = { ok: true; user: User } | { ok: false; errors: string[] };

const REQUEST_FAILED = 'İstek tamamlanamadı';

function readUser(body: any): User {
  if (typeof body?.user?.token !== 'string') throw new Error('invalid body');
  return body.user;
}

export async function fetchCurrentUser(token: string): Promise<CurrentUserResult> {
  try {
    const response = await fetch('/api/user', { headers: { Authorization: `Token ${token}` } });
    if (response.status === 401) return { status: 'unauthenticated' };
    if (!response.ok) return { status: 'unavailable' };
    return { status: 'authenticated', user: readUser(await response.json()) };
  } catch {
    return { status: 'unavailable' };
  }
}

export function postAuth(path: string, user: Record<string, string>): Promise<AuthResult> {
  return sendUser('POST', path, user);
}

export function putUser(
  token: string,
  user: UserChanges,
): Promise<AuthResult> {
  return sendUser('PUT', '/api/user', user, { Authorization: `Token ${token}` });
}

export async function deleteUser(token: string, password: string): Promise<DeleteResult> {
  try {
    const response = await fetch('/api/user', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Authorization: `Token ${token}` },
      body: JSON.stringify({ user: { password } }),
    });
    if (response.ok) return { ok: true };
    return { ok: false, errors: readErrors(await response.json()) };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

// Kullanıcının bütün verisi; cevap gövdesi olduğu gibi dosyaya yazılır.
export async function fetchExport(token: string): Promise<ExportResult> {
  try {
    const response = await fetch('/api/user/export', {
      headers: { Authorization: `Token ${token}` },
    });
    if (!response.ok) return { ok: false, errors: [REQUEST_FAILED] };
    return { ok: true, file: await response.blob() };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

// Takip edilen yazarların RSS adresleri (OPML); cevap gövdesi olduğu gibi dosyaya yazılır.
export async function fetchFollowingOpml(token: string): Promise<ExportResult> {
  try {
    const response = await fetch('/api/user/following/opml', {
      headers: { Authorization: `Token ${token}` },
    });
    if (!response.ok) return { ok: false, errors: [REQUEST_FAILED] };
    return { ok: true, file: await response.blob() };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

// Şifre yenileme cevapları başarıda gövdesizdir (204).
export function requestPasswordReset(email: string): Promise<PasswordResetResult> {
  return sendPasswordReset('POST', { email });
}

export function resetPassword(token: string, password: string): Promise<PasswordResetResult> {
  return sendPasswordReset('PUT', { token, password });
}

async function sendPasswordReset(
  method: 'POST' | 'PUT',
  user: Record<string, string>,
): Promise<PasswordResetResult> {
  try {
    const response = await fetch('/api/users/password-reset', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user }),
    });
    if (response.ok) return { ok: true };
    // Yeni şifre formundaki `token` oturumun değil, maildeki bağlantının token'ıdır.
    const tokenError = method === 'PUT' ? INVALID_RESET_LINK : undefined;
    return { ok: false, errors: readErrors(await response.json(), tokenError) };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

async function sendUser(
  method: 'POST' | 'PUT',
  path: string,
  user: UserChanges,
  headers: Record<string, string> = {},
): Promise<AuthResult> {
  try {
    const response = await fetch(path, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ user }),
    });
    const body = await response.json();
    if (response.ok) return { ok: true, user: readUser(body) };
    return { ok: false, errors: readErrors(body) };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

const INVALID_RESET_LINK = 'Şifre yenileme bağlantısı geçersiz ya da süresi dolmuş';
const SESSION_INVALID = 'Oturum geçersiz, yeniden giriş yapın';

// Map'ler yalnızca kendi anahtarlarını bilir: `constructor` gibi adlar prototipten okunmaz.
const FIELD_NAMES = new Map([
  ['title', 'Başlık'],
  ['description', 'Açıklama'],
  ['body', 'Metin'],
  ['username', 'Kullanıcı adı'],
  ['email', 'E-posta'],
  ['password', 'Şifre'],
  ['publishAt', 'Yayın zamanı'],
  ['tagList', 'Etiketler'],
  ['sources', 'Kaynaklar'],
  ['sourceName', 'Kaynak adı'],
  ['sourceUrl', 'Kaynak adresi'],
  ['links', 'Adresler'],
  ['linkName', 'Adres adı'],
  ['linkUrl', 'Web adresi'],
  ['series', 'Seri'],
  ['contentWarning', 'İçerik uyarısı'],
  ['image', 'Profil resmi'],
  ['bio', 'Biyografi'],
  ['draft', 'Taslak durumu'],
  ['q', 'Arama metni'],
  ['name', 'Liste adı'],
  ['original', 'Hatalı cümle'],
  ['correction', 'Doğrusu'],
  ['question', 'Soru'],
  ['options', 'Seçenekler'],
  ['text', 'Cümle'],
  ['note', 'Metin'],
  ['searchName', 'Arama adı'],
  ['answer', 'Cevap'],
]);

const FIELD_MESSAGES = new Map([
  ["can't be blank", 'boş bırakılamaz'],
  ['is invalid', 'geçersiz'],
  ['has already been taken', 'zaten kullanılıyor'],
  ['contains profanity', 'küfür içeriyor'],
  ['has duplicates', 'birbirinden farklı olmalı'],
]);

// Alan adı ve mesajdan kurulamayan, kendi cümlesi olan çiftler.
const SENTENCES = new Map([
  ['credentials invalid', 'E-posta ya da şifre hatalı'],
  ['token is missing', SESSION_INVALID],
  ['token is invalid', SESSION_INVALID],
  ['article not found', 'Makale bulunamadı'],
  ['list not found', 'Liste bulunamadı'],
  ['savedSearches limit reached', 'En fazla 10 arama kaydedebilirsiniz'],
  ['comment not found', 'Yorum bulunamadı'],
  ['profile not found', 'Profil bulunamadı'],
  ['article forbidden', 'Bu makale için yetkiniz yok'],
  ['comment forbidden', 'Bu yorum için yetkiniz yok'],
  ['comment is a reply', 'Cevap yorumu öne çıkarılamaz'],
  ['comment is hidden', 'Gizli yorum öne çıkarılamaz'],
  ['comments closed', 'Yorumlar kapalı'],
  ['comments blocked', 'Bu makaleye yorum yapamazsınız'],
  ['comment blocked', 'Bu makaleye yorum yapamazsınız'],
  ['report already exists', 'Bu yorumu zaten şikâyet ettiniz'],
  ['suggestion blocked', 'Bu yazara öneri gönderemezsiniz'],
  ['suggestion forbidden', 'Bu öneri için yetkiniz yok'],
  ['suggestion not found', 'Öneri bulunamadı'],
  ['suggestion already exists', 'Bu öneriyi daha önce gönderdiniz'],
  ['suggestion already answered', 'Bu öneri zaten cevaplanmış'],
  ['correction is the same as original', 'Doğrusu, hatalı cümleyle aynı olamaz'],
  ['poll already voted', 'Bu ankette zaten oy kullandınız'],
  ['question already pending', 'Bu yazarda cevap bekleyen bir sorunuz var'],
  ['question blocked', 'Bu yazara soru soramazsınız'],
  ['question not accepted', 'Bu yazar soru almıyor'],
  ['question already answered', 'Bu soru zaten cevaplanmış'],
  ['question not found', 'Soru bulunamadı'],
  ['poll has votes', 'Oy verildiği için anket değiştirilemez'],
  ['reaction blocked', 'Engellediğiniz yazarın yazısına tepki veremezsiniz'],
  ['announcement daily limit reached', '24 saatte en fazla bir duyuru yazabilirsiniz'],
  ['announcement not found', 'Duyuru bulunamadı'],
  ['announcement forbidden', 'Bu duyuru için yetkiniz yok'],
  ['recommendation already sent', 'Bu yazıyı bu kişiye zaten önerdiniz'],
  ['recommendation daily limit reached', 'Günde en fazla on öneri gönderebilirsiniz'],
  ['recipient not a follower', 'Bu kişi takipçiniz değil'],
  ['highlights limit reached', 'Bir yazıda en fazla 100 cümle saklayabilirsiniz'],
  ["sources can't have more than 10 items", 'En fazla 10 kaynak eklenebilir'],
  ["links can't have more than 5 items", 'En fazla 5 adres eklenebilir'],
  ['group not found', 'Grup bulunamadı'],
  ['groups limit reached (maximum is 10)', 'En fazla 10 grup oluşturabilirsiniz'],
  ['author is not followed', 'Bu yazarı takip etmiyorsunuz'],
]);

function translateError(field: string, message: string, fieldNames = FIELD_NAMES): string {
  const sentence = SENTENCES.get(`${field} ${message}`);
  if (sentence) return sentence;
  const name = fieldNames.get(field);
  if (!name) return REQUEST_FAILED;
  const maximum = /^is too long \(maximum is (\d+) characters\)$/.exec(message)?.[1];
  if (maximum) return `${name} en fazla ${maximum} karakter olabilir`;
  const predicate = FIELD_MESSAGES.get(message);
  return predicate ? `${name} ${predicate}` : REQUEST_FAILED;
}

// Uzun yorumun, cevabın ve düzenlemenin reddedilme cümlesi.
export const COMMENT_TOO_LONG = translateError('body', 'is too long (maximum is 5000 characters)');

export const ALREADY_VOTED = translateError('poll', 'already voted');
export const POLL_LOCKED = translateError('poll', 'has votes');

// API'nin alan ve mesaj çiftlerini Türkçe cümlelere çevirir; aynı cümle bir kez listelenir.
// `tokenError` verilirse `token` alanının her hatası o cümle olur.
function readErrors(body: any, tokenError?: string, fieldNames?: Map<string, string>): string[] {
  const sentences = Object.entries<string[]>(body?.errors ?? {}).flatMap(([field, messages]) =>
    messages.map((message) =>
      field === 'token' && tokenError ? tokenError : translateError(field, message, fieldNames),
    ),
  );
  return sentences.length > 0 ? [...new Set(sentences)] : [REQUEST_FAILED];
}

export type Article = {
  // Tek makale cevaplarında bulunur; yayımlama ve başlık değişikliğiyle değişmez.
  id: number;
  slug: string;
  title: string;
  description: string;
  body: string;
  tagList: string[];
  createdAt: string;
  updatedAt: string;
  favorited: boolean;
  favoritesCount: number;
  draft: boolean;
  // Zamanlanmamış ve yayımlanmış makalede `null`; UTC.
  publishAt: string | null;
  commentsClosed: boolean;
  // Yazarın profiline sabitlediği makalede true.
  pinned: boolean;
  // Oturumdaki kullanıcının okuma listesindeki makalede true.
  readLater: boolean;
  // Oturumdaki kullanıcının okuduğu yüzde; kaydı olmayanda ve ziyaretçide 0.
  readingProgress: number;
  // Serisiz makalede `null`.
  series: string | null;
  // Uyarısız makalede `null`.
  contentWarning: string | null;
  // Tek makale cevaplarında bulunur; yazarın verdiği sırayla.
  sources: ArticleSource[];
  author: Author;
};

export type ArticleSource = { name: string; url: string };

// Makale ve yorumlardaki `author` nesnesi.
export type Author = {
  username: string;
  bio: string | null;
  image: string | null;
  following: boolean;
};

// `publishAt` gönderilmezse zamanlama değişmez; `null` zamanlamayı iptal eder.
export type ArticleInput = Pick<Article, 'title' | 'description' | 'body' | 'tagList' | 'draft'> & {
  publishAt?: string | null;
  // `series` gönderilmezse seri değişmez; boş ad makaleyi seriden çıkarır.
  series?: string;
  // `contentWarning` gönderilmezse uyarı değişmez; boş metin kaldırır.
  contentWarning?: string;
  // `sources` gönderilmezse kaynaklar değişmez; boş liste hepsini kaldırır.
  sources?: ArticleSource[];
};

export type ArticleSeries = {
  name: string;
  // Yayımlanmış bölümler, eskiden yeniye.
  articles: { slug: string; title: string }[];
};

export type ArticleLookup =
  | { status: 'ok'; article: Article }
  | { status: 'not-found' }
  | { status: 'error'; message: string };

export type ArticleResult = { ok: true; article: Article } | { ok: false; errors: string[] };

export type DeleteResult = { ok: true } | { ok: false; errors: string[] };

export type PasswordResetResult = { ok: true } | { ok: false; errors: string[] };

export type ExportResult = { ok: true; file: Blob } | { ok: false; errors: string[] };

const articlePath = (slug: string) => `/api/articles/${encodeURIComponent(slug)}`;

// Yazının önerilebileceği kişi: oturum sahibinin takipçisi.
export type Recipient = { username: string; image: string | null; recommended: boolean };

export type RecipientsResult =
  | { ok: true; followers: Recipient[] }
  | { ok: false; errors: string[] };

export async function fetchRecipients(token: string, slug: string): Promise<RecipientsResult> {
  try {
    const response = await fetch(`${articlePath(slug)}/recommendations`, readInit(token));
    const body = await response.json();
    if (!response.ok) return { ok: false, errors: readErrors(body) };
    if (!Array.isArray(body?.followers)) throw new Error('invalid body');
    return { ok: true, followers: body.followers };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

export async function sendRecommendation(
  token: string,
  slug: string,
  recipient: string,
  note: string,
): Promise<{ ok: true } | { ok: false; errors: string[] }> {
  try {
    const response = await fetch(`${articlePath(slug)}/recommendations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Token ${token}` },
      body: JSON.stringify({ recommendation: { recipient, note } }),
    });
    if (response.ok) return { ok: true };
    return { ok: false, errors: readErrors(await response.json()) };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

// Sıradaki makale sayfanın zorunlu parçası değildir: yoksa ya da alınamazsa `null`.
export async function fetchNextArticle(
  slug: string,
  previous: string | null,
  token: string | null,
): Promise<ArticlePreview | null> {
  const query = previous === null ? '' : `?${new URLSearchParams({ previous })}`;
  try {
    const response = await fetch(`${articlePath(slug)}/next${query}`, readInit(token));
    if (!response.ok) return null;
    const article = (await response.json())?.article;
    return typeof article?.slug === 'string' && typeof article.author?.username === 'string'
      ? article
      : null;
  } catch {
    return null;
  }
}

export type ArticleStat = {
  slug: string;
  title: string;
  readCount: number;
  favoritesCount: number;
  commentsCount: number;
  // Yazının serisinin takipçi sayısı; serisiz yazıda `null`.
  seriesFollowersCount: number | null;
};

export type ArticleStatsResult =
  | { status: 'ok'; articles: ArticleStat[] }
  | { status: 'error'; message: string };

// Oturum sahibinin yayımlanmış yazılarının sayıları; sıra API'nindir.
export async function fetchArticleStats(token: string | null): Promise<ArticleStatsResult> {
  try {
    const response = await fetch('/api/user/article-stats', readInit(token));
    if (!response.ok) return { status: 'error', message: REQUEST_FAILED };
    const articles = (await response.json())?.articles;
    if (!Array.isArray(articles)) return { status: 'error', message: REQUEST_FAILED };
    return { status: 'ok', articles };
  } catch {
    return { status: 'error', message: REQUEST_FAILED };
  }
}

// Makalenin serisi; serisizse ya da alınamazsa `null`.
export async function fetchArticleSeries(
  slug: string,
  token: string | null,
): Promise<ArticleSeries | null> {
  try {
    const response = await fetch(`${articlePath(slug)}/series`, readInit(token));
    if (!response.ok) return null;
    const series = (await response.json())?.series;
    return typeof series?.name === 'string' && Array.isArray(series.articles) ? series : null;
  } catch {
    return null;
  }
}

export type SeriesFollowResult =
  | { ok: true; following: boolean }
  | { ok: false; errors: string[] };

// Oturum sahibi yazının serisini takip ediyor mu.
export function fetchSeriesFollow(slug: string, token: string): Promise<SeriesFollowResult> {
  return sendSeriesFollow('GET', slug, token);
}

// `following` true ise seriyi takip eder, false ise takibi bırakır.
export function setSeriesFollow(
  token: string,
  slug: string,
  following: boolean,
): Promise<SeriesFollowResult> {
  return sendSeriesFollow(following ? 'POST' : 'DELETE', slug, token);
}

async function sendSeriesFollow(
  method: 'GET' | 'POST' | 'DELETE',
  slug: string,
  token: string,
): Promise<SeriesFollowResult> {
  try {
    const response = await fetch(`${articlePath(slug)}/series/follow`, {
      method,
      headers: { Authorization: `Token ${token}` },
    });
    if (!response.ok) return { ok: false, errors: [REQUEST_FAILED] };
    const following = (await response.json())?.series?.following;
    if (typeof following !== 'boolean') return { ok: false, errors: [REQUEST_FAILED] };
    return { ok: true, following };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

export type TagListResult = { ok: true; tags: string[] } | { ok: false; errors: string[] };

export type TagFollowResult = { ok: true; following: boolean } | { ok: false; errors: string[] };

export type TagMuteResult = { ok: true; muted: boolean } | { ok: false; errors: string[] };

async function fetchTagList(path: string, token: string): Promise<TagListResult> {
  try {
    const response = await fetch(path, readInit(token));
    if (!response.ok) return { ok: false, errors: [REQUEST_FAILED] };
    const tags = (await response.json())?.tags;
    if (!Array.isArray(tags)) return { ok: false, errors: [REQUEST_FAILED] };
    return { ok: true, tags: tags.filter((tag) => typeof tag === 'string') };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

// Oturum sahibinin takip ettiği etiketler, alfabetik sırayla.
export function fetchFollowedTags(token: string): Promise<TagListResult> {
  return fetchTagList('/api/tags/followed', token);
}

// Oturum sahibinin susturduğu etiketler, alfabetik sırayla.
export function fetchMutedTags(token: string): Promise<TagListResult> {
  return fetchTagList('/api/tags/muted', token);
}

// Cevaptaki `tag` nesnesi; istek başarısızsa null.
async function sendTagRequest(
  token: string,
  tag: string,
  action: 'follow' | 'mute',
  enabled: boolean,
): Promise<{ following?: unknown; muted?: unknown } | null> {
  try {
    const response = await fetch(`/api/tags/${encodeURIComponent(tag)}/${action}`, {
      method: enabled ? 'POST' : 'DELETE',
      headers: { Authorization: `Token ${token}` },
    });
    if (!response.ok) return null;
    return (await response.json())?.tag ?? null;
  } catch {
    return null;
  }
}

// `following` true ise etiketi takip eder, false ise takibi bırakır.
export async function setTagFollow(
  token: string,
  tag: string,
  following: boolean,
): Promise<TagFollowResult> {
  const result = (await sendTagRequest(token, tag, 'follow', following))?.following;
  if (typeof result !== 'boolean') return { ok: false, errors: [REQUEST_FAILED] };
  return { ok: true, following: result };
}

// `muted` true ise etiketi susturur, false ise susturmayı kaldırır.
export async function setTagMute(
  token: string,
  tag: string,
  muted: boolean,
): Promise<TagMuteResult> {
  const result = (await sendTagRequest(token, tag, 'mute', muted))?.muted;
  if (typeof result !== 'boolean') return { ok: false, errors: [REQUEST_FAILED] };
  return { ok: true, muted: result };
}

// Kullanıcının daha önce kullandığı seri adları; alınamazsa boş liste.
export async function fetchSeriesNames(token: string): Promise<string[]> {
  try {
    const response = await fetch('/api/user/series', readInit(token));
    if (!response.ok) return [];
    const names = (await response.json())?.series;
    return Array.isArray(names) ? names.filter((name) => typeof name === 'string') : [];
  } catch {
    return [];
  }
}

function readArticle(body: any): Article {
  if (typeof body?.article?.slug !== 'string') throw new Error('invalid body');
  return body.article;
}

// Oturum istemeyen okumalar: token varsa gönderilir ki `following` kullanıcıya göre dönsün.
const readInit = (token: string | null): RequestInit =>
  token ? { headers: { Authorization: `Token ${token}` } } : {};

export async function fetchArticle(slug: string, token: string | null): Promise<ArticleLookup> {
  try {
    const response = await fetch(articlePath(slug), readInit(token));
    if (response.status === 404) return { status: 'not-found' };
    if (!response.ok) return { status: 'error', message: REQUEST_FAILED };
    return { status: 'ok', article: readArticle(await response.json()) };
  } catch {
    return { status: 'error', message: REQUEST_FAILED };
  }
}

// Okumayı bildirir. Bildirim sayfanın parçası değildir: hata yok sayılır.
export async function reportRead(
  slug: string,
  token: string | null,
  readerId: string,
): Promise<void> {
  try {
    await fetch(`${articlePath(slug)}/reads`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Token ${token}` } : {}),
      },
      body: JSON.stringify({ readerId }),
    });
  } catch {
    // Okuma sayılmaz; okuyucuya gösterilecek bir şey yoktur.
  }
}

// Oturum sahibinin yazıdaki kişisel notu; not yoksa `body` alanı `null`'dır.
export type NoteLookup =
  | { status: 'ok'; body: string | null }
  | { status: 'not-found' }
  | { status: 'error'; message: string };

export type NoteResult = { ok: true; body: string } | { ok: false; errors: string[] };

const notePath = (slug: string) => `${articlePath(slug)}/note`;

function readNote(body: any): string {
  if (typeof body?.note?.body !== 'string') throw new Error('invalid body');
  return body.note.body;
}

export async function fetchNote(slug: string, token: string): Promise<NoteLookup> {
  try {
    const response = await fetch(notePath(slug), readInit(token));
    // 404: not tutulabilecek bir makale yoktur.
    if (response.status === 404) return { status: 'not-found' };
    if (!response.ok) return { status: 'error', message: REQUEST_FAILED };
    const body = await response.json();
    return { status: 'ok', body: body?.note === null ? null : readNote(body) };
  } catch {
    return { status: 'error', message: REQUEST_FAILED };
  }
}

export async function saveNote(token: string, slug: string, text: string): Promise<NoteResult> {
  try {
    const response = await fetch(notePath(slug), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Token ${token}` },
      body: JSON.stringify({ note: { body: text } }),
    });
    const body = await response.json();
    if (!response.ok) return { ok: false, errors: readErrors(body) };
    return { ok: true, body: readNote(body) };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

// Başarı cevabı gövdesizdir (204).
export async function deleteNote(token: string, slug: string): Promise<DeleteResult> {
  try {
    const response = await fetch(notePath(slug), {
      method: 'DELETE',
      headers: { Authorization: `Token ${token}` },
    });
    if (response.ok) return { ok: true };
    return { ok: false, errors: readErrors(await response.json()) };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

// Oturum sahibinin yazıdan sakladığı cümleler.
export type Highlight = { id: number; text: string; occurrence: number };

export type HighlightListResult =
  | { ok: true; highlights: Highlight[] }
  | { ok: false; errors: string[] };

export type HighlightResult =
  | { ok: true; highlight: Highlight }
  | { ok: false; errors: string[] };

const highlightsPath = (slug: string) => `${articlePath(slug)}/highlights`;

export async function fetchHighlights(slug: string, token: string): Promise<HighlightListResult> {
  try {
    const response = await fetch(highlightsPath(slug), readInit(token));
    // 404: cümle saklanabilecek bir makale yoktur.
    if (response.status === 404) return { ok: true, highlights: [] };
    if (!response.ok) return { ok: false, errors: [REQUEST_FAILED] };
    const body = await response.json();
    if (!Array.isArray(body?.highlights)) throw new Error('invalid body');
    return { ok: true, highlights: body.highlights };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

export async function saveHighlight(
  token: string,
  slug: string,
  highlight: Omit<Highlight, 'id'>,
): Promise<HighlightResult> {
  try {
    const response = await fetch(highlightsPath(slug), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Token ${token}` },
      body: JSON.stringify({ highlight }),
    });
    const body = await response.json();
    if (!response.ok) return { ok: false, errors: readErrors(body) };
    if (typeof body?.highlight?.text !== 'string') throw new Error('invalid body');
    return { ok: true, highlight: body.highlight };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

// Başarı cevabı gövdesizdir (204).
export async function deleteHighlight(
  token: string,
  slug: string,
  id: number,
): Promise<DeleteResult> {
  try {
    const response = await fetch(`${highlightsPath(slug)}/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Token ${token}` },
    });
    if (response.ok) return { ok: true };
    return { ok: false, errors: readErrors(await response.json()) };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

// Okuma ilerlemesini bildirir. Hata yok sayılır; `keepalive` sekme kapanırken isteği sürdürür.
export async function saveProgress(slug: string, token: string, progress: number): Promise<void> {
  try {
    await fetch(`${articlePath(slug)}/progress`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Token ${token}` },
      body: JSON.stringify({ progress }),
      keepalive: true,
    });
  } catch {
    // İlerleme kaydedilmez; okuyucuya gösterilecek bir şey yoktur.
  }
}

// Taslağın ya da okuma listesinin paylaşım linki; link yoksa `token` alanı `null`'dır.
export type ShareLinkResult =
  | { ok: true; token: string | null }
  | { ok: false; errors: string[] };

export const articleShareLinkPath = (slug: string) => `${articlePath(slug)}/share-link`;
export const listShareLinkPath = (id: number) => `${listApiPath(id)}/share-link`;

export async function fetchShareLink(path: string, token: string): Promise<ShareLinkResult> {
  try {
    const response = await fetch(path, readInit(token));
    // 404: yönetilecek link yok; gösterilecek bir hata da döndürülmez.
    if (response.status === 404) return { ok: false, errors: [] };
    const body = await response.json();
    if (!response.ok) return { ok: false, errors: readErrors(body) };
    if (body?.shareLink === null) return { ok: true, token: null };
    return { ok: true, token: readShareToken(body) };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

export async function createShareLink(path: string, token: string): Promise<ShareLinkResult> {
  try {
    const response = await fetch(path, {
      method: 'POST',
      headers: { Authorization: `Token ${token}` },
    });
    const body = await response.json();
    if (!response.ok) return { ok: false, errors: readErrors(body) };
    return { ok: true, token: readShareToken(body) };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

export async function deleteShareLink(path: string, token: string): Promise<DeleteResult> {
  try {
    const response = await fetch(path, {
      method: 'DELETE',
      headers: { Authorization: `Token ${token}` },
    });
    if (response.ok) return { ok: true };
    return { ok: false, errors: readErrors(await response.json()) };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

function readShareToken(body: any): string {
  if (typeof body?.shareLink?.token !== 'string') throw new Error('invalid body');
  return body.shareLink.token;
}

// Paylaşım linkiyle okunan okuma listesi.
export type SharedList =
  | {
      status: 'ok';
      list: { name: string; owner: Pick<Author, 'username' | 'image'> };
      articles: ArticlePreview[];
      articlesCount: number;
    }
  | { status: 'not-found' }
  | { status: 'error'; message: string };

// Oturum gerektirmez: token gönderilmez.
export async function fetchSharedList(
  linkToken: string,
  query: { limit: number; offset: number },
): Promise<SharedList> {
  const params = new URLSearchParams({
    limit: String(query.limit),
    offset: String(query.offset),
  });
  try {
    const response = await fetch(`/api/shared-lists/${encodeURIComponent(linkToken)}?${params}`);
    if (response.status === 404) return { status: 'not-found' };
    if (!response.ok) return { status: 'error', message: REQUEST_FAILED };
    const body = await response.json();
    if (
      typeof body?.list?.name !== 'string' ||
      typeof body.list.owner?.username !== 'string' ||
      !Array.isArray(body.articles) ||
      typeof body.articlesCount !== 'number'
    ) {
      throw new Error('invalid body');
    }
    const { list, articles, articlesCount } = body;
    return { status: 'ok', list, articles, articlesCount };
  } catch {
    return { status: 'error', message: REQUEST_FAILED };
  }
}

// Paylaşım linkiyle okunan makale.
export type SharedArticle = Pick<
  Article,
  | 'id'
  | 'slug'
  | 'title'
  | 'description'
  | 'body'
  | 'tagList'
  | 'draft'
  | 'createdAt'
  | 'updatedAt'
  | 'sources'
  | 'contentWarning'
> & { author: Pick<Author, 'username' | 'image'> };

export type SharedArticleLookup =
  | { status: 'ok'; article: SharedArticle }
  | { status: 'not-found' }
  | { status: 'error'; message: string };

// Oturum gerektirmez: token gönderilmez.
export async function fetchSharedArticle(linkToken: string): Promise<SharedArticleLookup> {
  try {
    const response = await fetch(`/api/draft-links/${encodeURIComponent(linkToken)}`);
    if (response.status === 404) return { status: 'not-found' };
    if (!response.ok) return { status: 'error', message: REQUEST_FAILED };
    return { status: 'ok', article: readArticle(await response.json()) };
  } catch {
    return { status: 'error', message: REQUEST_FAILED };
  }
}

// Yalnızca yazara açıktır; alınamazsa `null`.
export async function fetchReadCount(slug: string, token: string): Promise<number | null> {
  try {
    const response = await fetch(`${articlePath(slug)}/reads`, readInit(token));
    if (!response.ok) return null;
    const body = await response.json();
    return typeof body?.readCount === 'number' ? body.readCount : null;
  } catch {
    return null;
  }
}

export type ArticlePreview = Omit<Article, 'body'>;

export type ArticleList =
  | { status: 'ok'; articles: ArticlePreview[]; articlesCount: number }
  | { status: 'error'; message: string };

export async function fetchArticles(
  query: {
    limit: number;
    offset: number;
    sort?: 'favorites';
    tag?: string;
    author?: string;
    favorited?: string;
    q?: string;
    // Yalnızca son 7, 30 ya da 365 günde yayımlanan makaleler.
    period?: 'week' | 'month' | 'year';
    // `author` ile birlikte yalnızca o yılın makaleleri.
    year?: number;
    // `author` ile birlikte yazarın sabit makalesini ilk sıraya alır.
    pinnedFirst?: boolean;
    // Token sahibinin susturduğu etiketlerin makaleleri listeden çıkar.
    hideMuted?: boolean;
  },
  token: string | null,
): Promise<ArticleList> {
  const params = new URLSearchParams({
    limit: String(query.limit),
    offset: String(query.offset),
  });
  if (query.sort !== undefined) params.set('sort', query.sort);
  if (query.tag !== undefined) params.set('tag', query.tag);
  if (query.author !== undefined) params.set('author', query.author);
  if (query.favorited !== undefined) params.set('favorited', query.favorited);
  if (query.q !== undefined) params.set('q', query.q);
  if (query.period !== undefined) params.set('period', query.period);
  if (query.year !== undefined) params.set('year', String(query.year));
  if (query.pinnedFirst !== undefined) params.set('pinnedFirst', String(query.pinnedFirst));
  if (query.hideMuted) params.set('hideMuted', 'true');
  return readArticleList(`/api/articles?${params}`, readInit(token));
}

// Takip edilen yazarların ve etiketlerin akışı: oturum ister.
export async function fetchFeed(
  query: { limit: number; offset: number },
  token: string,
): Promise<ArticleList> {
  const params = new URLSearchParams({
    limit: String(query.limit),
    offset: String(query.offset),
  });
  return readArticleList(`/api/articles/feed?${params}`, readInit(token));
}

// Oturumlu kullanıcının taslakları.
export async function fetchDrafts(
  query: { limit: number; offset: number },
  token: string,
): Promise<ArticleList> {
  const params = new URLSearchParams({
    limit: String(query.limit),
    offset: String(query.offset),
  });
  return readArticleList(`/api/articles/drafts?${params}`, readInit(token));
}

// Oturumlu kullanıcının okuma listesi.
export async function fetchReadLater(
  query: { limit: number; offset: number },
  token: string,
): Promise<ArticleList> {
  const params = new URLSearchParams({
    limit: String(query.limit),
    offset: String(query.offset),
  });
  return readArticleList(`/api/user/read-later?${params}`, readInit(token));
}

export type RandomArticle = { status: 'ok'; article: ArticlePreview | null } | { status: 'error' };

// Rastgele bir yazı; açacak yazı yoksa `article` null gelir.
export async function fetchRandomArticle(
  token: string | null,
  signal: AbortSignal,
): Promise<RandomArticle> {
  try {
    const response = await fetch('/api/random-article', { ...readInit(token), signal });
    if (!response.ok) return { status: 'error' };
    const body = await response.json();
    if (body?.article !== null && typeof body?.article?.slug !== 'string') {
      throw new Error('invalid body');
    }
    return { status: 'ok', article: body.article };
  } catch {
    return { status: 'error' };
  }
}

async function readArticleList(path: string, init: RequestInit): Promise<ArticleList> {
  try {
    const response = await fetch(path, init);
    if (!response.ok) return { status: 'error', message: REQUEST_FAILED };
    const body = await response.json();
    if (!Array.isArray(body?.articles) || typeof body.articlesCount !== 'number') {
      throw new Error('invalid body');
    }
    return { status: 'ok', articles: body.articles, articlesCount: body.articlesCount };
  } catch {
    return { status: 'error', message: REQUEST_FAILED };
  }
}

// Takipçi sayısı ve engel durumu yalnızca profil cevaplarında gelir.
export type Profile = Author & {
  followersCount: number;
  // Yalnızca istek yapan kullanıcı bu profili engelliyorsa true.
  blocking: boolean;
  // false ise yazar yeni soru almıyor.
  acceptsQuestions: boolean;
  // Yalnızca istek yapan kullanıcı bu yazarı sessize aldıysa true.
  muted: boolean;
  // Oturum sahibinin takip ettiklerinden bu profili takip edenler: toplam sayı ve en çok üç ad.
  commonFollowers?: { count: number; usernames: string[] };
  links?: ProfileLink[];
};

export type ProfileLookup =
  | { status: 'ok'; profile: Profile }
  | { status: 'not-found' }
  | { status: 'error'; message: string };

export type ProfileResult = { ok: true; profile: Profile } | { ok: false; errors: string[] };

const profilePath = (username: string) => `/api/profiles/${encodeURIComponent(username)}`;

function readProfile(body: any): Profile {
  if (typeof body?.profile?.username !== 'string') throw new Error('invalid body');
  return body.profile;
}

export async function fetchProfile(
  username: string,
  token: string | null,
): Promise<ProfileLookup> {
  try {
    const response = await fetch(profilePath(username), readInit(token));
    if (response.status === 404) return { status: 'not-found' };
    if (!response.ok) return { status: 'error', message: REQUEST_FAILED };
    return { status: 'ok', profile: readProfile(await response.json()) };
  } catch {
    return { status: 'error', message: REQUEST_FAILED };
  }
}

export type Announcement = { id: number; body: string; createdAt: string };

export type AnnouncementResult =
  | { ok: true; announcement: Announcement }
  | { ok: false; errors: string[] };

// Yazarın son duyurusu. Yoksa ya da alınamazsa `null`: duyuru bölümü gösterilmez. Token
// gönderilirse yazarın engellediği okur da `null` alır.
export async function fetchLatestAnnouncement(
  author: string,
  token: string | null,
): Promise<Announcement | null> {
  try {
    const query = new URLSearchParams({ author });
    const response = await fetch(`/api/announcements/latest?${query}`, readInit(token));
    if (!response.ok) return null;
    const announcement = (await response.json())?.announcement;
    return typeof announcement?.body === 'string' ? announcement : null;
  } catch {
    return null;
  }
}

export async function createAnnouncement(token: string, text: string): Promise<AnnouncementResult> {
  try {
    const response = await fetch('/api/announcements', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Token ${token}` },
      body: JSON.stringify({ announcement: { body: text } }),
    });
    const body = await response.json();
    if (!response.ok) return { ok: false, errors: readErrors(body) };
    if (typeof body?.announcement?.body !== 'string') throw new Error('invalid body');
    return { ok: true, announcement: body.announcement };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

// Duyuru zaten yoksa (404) da başarılı sayılır.
export async function deleteAnnouncement(token: string, id: number): Promise<DeleteResult> {
  try {
    const response = await fetch(`/api/announcements/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Token ${token}` },
    });
    if (response.ok || response.status === 404) return { ok: true };
    return { ok: false, errors: readErrors(await response.json()) };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

export type ArticleYear = { year: number; count: number };

// Yazarın yazı yılları, en yeni önce. Alınamazsa boş liste: yıl seçimi gösterilmez.
export async function fetchArticleYears(username: string): Promise<ArticleYear[]> {
  try {
    const response = await fetch(`${profilePath(username)}/article-years`);
    if (!response.ok) return [];
    const years = (await response.json())?.years;
    return Array.isArray(years) ? years : [];
  } catch {
    return [];
  }
}

// `following` true ise takip eder, false ise takibi bırakır.
export async function setFollowing(
  token: string,
  username: string,
  following: boolean,
): Promise<ProfileResult> {
  return sendProfileAction(token, `${profilePath(username)}/follow`, following);
}

// `blocking` true ise engeller, false ise engeli kaldırır.
export async function setBlocking(
  token: string,
  username: string,
  blocking: boolean,
): Promise<ProfileResult> {
  return sendProfileAction(token, `${profilePath(username)}/block`, blocking);
}

// `muted` true ise yazarı sessize alır, false ise geri açar.
export async function setAuthorMute(
  token: string,
  username: string,
  muted: boolean,
): Promise<ProfileResult> {
  return sendProfileAction(token, `${profilePath(username)}/mute`, muted);
}

export type AuthorListResult = { ok: true; authors: string[] } | { ok: false; errors: string[] };

// Oturum sahibinin sessize aldığı yazarlar, alfabetik sırayla.
export async function fetchMutedAuthors(token: string): Promise<AuthorListResult> {
  try {
    const response = await fetch('/api/user/muted-authors', readInit(token));
    if (!response.ok) return { ok: false, errors: [REQUEST_FAILED] };
    const authors = (await response.json())?.authors;
    if (!Array.isArray(authors)) return { ok: false, errors: [REQUEST_FAILED] };
    return { ok: true, authors: authors.filter((name) => typeof name === 'string') };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

// `active` true ise POST, false ise DELETE gönderir.
async function sendProfileAction(
  token: string,
  path: string,
  active: boolean,
): Promise<ProfileResult> {
  try {
    const response = await fetch(path, {
      method: active ? 'POST' : 'DELETE',
      headers: { Authorization: `Token ${token}` },
    });
    if (!response.ok) return { ok: false, errors: [REQUEST_FAILED] };
    return { ok: true, profile: readProfile(await response.json()) };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

// `favorite` true ise favorilere ekler, false ise çıkarır.
export async function setFavorite(
  token: string,
  slug: string,
  favorite: boolean,
): Promise<ArticleResult> {
  try {
    const response = await fetch(`${articlePath(slug)}/favorite`, {
      method: favorite ? 'POST' : 'DELETE',
      headers: { Authorization: `Token ${token}` },
    });
    if (!response.ok) return { ok: false, errors: [REQUEST_FAILED] };
    return { ok: true, article: readArticle(await response.json()) };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

// `readLater` true ise okuma listesine ekler, false ise çıkarır.
export async function setReadLater(
  token: string,
  slug: string,
  readLater: boolean,
): Promise<ArticleResult> {
  try {
    const response = await fetch(`${articlePath(slug)}/read-later`, {
      method: readLater ? 'POST' : 'DELETE',
      headers: { Authorization: `Token ${token}` },
    });
    if (!response.ok) return { ok: false, errors: [REQUEST_FAILED] };
    return { ok: true, article: readArticle(await response.json()) };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

// `pinned` true ise makaleyi profile sabitler, false ise sabitlemeyi kaldırır.
export async function setPinned(
  token: string,
  slug: string,
  pinned: boolean,
): Promise<ArticleResult> {
  try {
    const response = await fetch(`${articlePath(slug)}/pin`, {
      method: pinned ? 'POST' : 'DELETE',
      headers: { Authorization: `Token ${token}` },
    });
    if (!response.ok) return { ok: false, errors: [REQUEST_FAILED] };
    return { ok: true, article: readArticle(await response.json()) };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

// `closed` true ise makaleyi yorumlara kapatır, false ise yeniden açar.
export async function setCommentsClosed(
  token: string,
  slug: string,
  closed: boolean,
): Promise<ArticleResult> {
  try {
    const response = await fetch(`${articlePath(slug)}/comment-lock`, {
      method: closed ? 'POST' : 'DELETE',
      headers: { Authorization: `Token ${token}` },
    });
    const body = await response.json();
    if (!response.ok) return { ok: false, errors: readErrors(body) };
    return { ok: true, article: readArticle(body) };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

// `count` cevapta o etiket için sayı yoksa undefined'dır.
export type PopularTag = { name: string; count?: number };

// Alınamazsa null döner.
export async function fetchTagDirectory(): Promise<PopularTag[] | null> {
  try {
    const response = await fetch('/api/tags');
    if (!response.ok) return null;
    const body = await response.json();
    if (!Array.isArray(body?.tags)) return null;
    // Map yalnızca nesnenin kendi alanlarını alır: `constructor` gibi adlar prototipten okunmaz.
    const counts = new Map<string, unknown>(Object.entries(body.tagCounts ?? {}));
    return body.tags.map((name: string) => {
      const count = counts.get(name);
      return { name, count: typeof count === 'number' ? count : undefined };
    });
  } catch {
    return null;
  }
}

export type DiscussedArticle = ArticlePreview & { commentsCount: number };

// Kenar çubuğunun yardımcı içeriğidir: alınamazsa boş kalır.
export async function fetchDiscussedArticles(token: string | null): Promise<DiscussedArticle[]> {
  try {
    const response = await fetch('/api/discussed-articles', readInit(token));
    if (!response.ok) return [];
    const body = await response.json();
    return Array.isArray(body?.articles) ? body.articles : [];
  } catch {
    return [];
  }
}

// Etiket kenar çubuğu yardımcı içeriktir: alınamazsa boş kalır.
export async function fetchTags(): Promise<PopularTag[]> {
  return (await fetchTagDirectory()) ?? [];
}

export type TagAuthor = { username: string; image: string | null; articlesCount: number };

// Etiket sayfasının yardımcı içeriğidir: alınamazsa boş kalır.
export async function fetchTagAuthors(tag: string, token: string | null): Promise<TagAuthor[]> {
  try {
    const response = await fetch(`/api/tags/${encodeURIComponent(tag)}/authors`, readInit(token));
    if (!response.ok) return [];
    const body = await response.json();
    return Array.isArray(body?.authors) ? body.authors : [];
  } catch {
    return [];
  }
}

export function createArticle(token: string, article: ArticleInput): Promise<ArticleResult> {
  return sendArticle('POST', '/api/articles', token, article);
}

export function updateArticle(
  token: string,
  slug: string,
  article: ArticleInput,
): Promise<ArticleResult> {
  return sendArticle('PUT', articlePath(slug), token, article);
}

export async function deleteArticle(token: string, slug: string): Promise<DeleteResult> {
  try {
    const response = await fetch(articlePath(slug), {
      method: 'DELETE',
      headers: { Authorization: `Token ${token}` },
    });
    if (response.ok) return { ok: true };
    return { ok: false, errors: readErrors(await response.json()) };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

// Silinmiş, henüz kalıcı olarak silinmemiş makale.
export type DeletedArticle = {
  slug: string;
  title: string;
  draft: boolean;
  deletedAt: string;
  purgeAt: string;
};

export type DeletedArticleList =
  | { status: 'ok'; articles: DeletedArticle[] }
  | { status: 'error'; message: string };

const DELETED_PATH = '/api/user/deleted-articles';

const deletedPath = (slug: string) => `${DELETED_PATH}/${encodeURIComponent(slug)}`;

export async function fetchDeletedArticles(token: string): Promise<DeletedArticleList> {
  try {
    const response = await fetch(DELETED_PATH, readInit(token));
    if (!response.ok) return { status: 'error', message: REQUEST_FAILED };
    const body = await response.json();
    if (!Array.isArray(body?.articles)) throw new Error('invalid body');
    return { status: 'ok', articles: body.articles };
  } catch {
    return { status: 'error', message: REQUEST_FAILED };
  }
}

export async function restoreArticle(token: string, slug: string): Promise<ArticleResult> {
  try {
    const response = await fetch(`${deletedPath(slug)}/restore`, {
      method: 'POST',
      headers: { Authorization: `Token ${token}` },
    });
    const body = await response.json();
    if (!response.ok) return { ok: false, errors: readErrors(body) };
    return { ok: true, article: readArticle(body) };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

// Kalıcı silme: geri dönüşü yoktur.
export async function purgeArticle(token: string, slug: string): Promise<DeleteResult> {
  try {
    const response = await fetch(deletedPath(slug), {
      method: 'DELETE',
      headers: { Authorization: `Token ${token}` },
    });
    if (response.ok) return { ok: true };
    return { ok: false, errors: readErrors(await response.json()) };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

// Makalenin listedeki eski sürümü.
export type VersionSummary = { id: number; savedAt: string; title: string };

export type ArticleVersion = VersionSummary & {
  description: string;
  body: string;
  tagList: string[];
};

// Sürümler yalnızca yazara açıktır: ret sebebi sayfanın nereye gideceğini belirler.
export type VersionListResult =
  | { status: 'ok'; versions: VersionSummary[] }
  | { status: 'unauthenticated' }
  | { status: 'forbidden' }
  | { status: 'not-found' }
  | { status: 'error'; message: string };

export type VersionResult =
  | { status: 'ok'; version: ArticleVersion }
  | { status: 'error'; message: string };

const versionsPath = (slug: string) => `${articlePath(slug)}/versions`;

export async function fetchVersions(slug: string, token: string): Promise<VersionListResult> {
  try {
    const response = await fetch(versionsPath(slug), readInit(token));
    if (response.status === 401) return { status: 'unauthenticated' };
    if (response.status === 403) return { status: 'forbidden' };
    if (response.status === 404) return { status: 'not-found' };
    if (!response.ok) return { status: 'error', message: REQUEST_FAILED };
    const versions = (await response.json())?.versions;
    if (!Array.isArray(versions)) throw new Error('invalid body');
    return { status: 'ok', versions };
  } catch {
    return { status: 'error', message: REQUEST_FAILED };
  }
}

export async function fetchVersion(
  slug: string,
  id: number,
  token: string,
): Promise<VersionResult> {
  try {
    const response = await fetch(`${versionsPath(slug)}/${id}`, readInit(token));
    if (!response.ok) return { status: 'error', message: REQUEST_FAILED };
    const version = (await response.json())?.version;
    if (typeof version?.body !== 'string' || !Array.isArray(version.tagList)) {
      throw new Error('invalid body');
    }
    return { status: 'ok', version };
  } catch {
    return { status: 'error', message: REQUEST_FAILED };
  }
}

// Sayfa her başarısızlıkta aynı mesajı gösterir: API'nin hata alanları okunmaz.
export async function restoreVersion(
  token: string,
  slug: string,
  id: number,
): Promise<ArticleResult> {
  try {
    const response = await fetch(`${versionsPath(slug)}/${id}/restore`, {
      method: 'POST',
      headers: { Authorization: `Token ${token}` },
    });
    if (!response.ok) return { ok: false, errors: [REQUEST_FAILED] };
    return { ok: true, article: readArticle(await response.json()) };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

export type Comment = {
  id: number;
  body: string;
  createdAt: string;
  updatedAt: string;
  // Hiç düzenlenmemiş yorumda null.
  editedAt: string | null;
  hidden: boolean;
  // Cevapta üst yorumun id'si, doğrudan makaleye yazılan yorumda null.
  parentId: number | null;
  likesCount: number;
  // Yalnızca istek yapan kullanıcı bu yorumu beğendiyse true.
  liked: boolean;
  // Yalnızca istek yapan kullanıcı bu yorumu şikâyet ettiyse true.
  reported?: boolean;
  // Makalenin yazarının öne çıkardığı yorumda true; makale başına en çok bir tanedir.
  picked?: boolean;
  author: Article['author'];
};

export type CommentList =
  | { status: 'ok'; comments: Comment[] }
  | { status: 'error'; message: string };

export type CommentResult = { ok: true; comment: Comment } | { ok: false; errors: string[] };

const commentsPath = (slug: string) => `${articlePath(slug)}/comments`;

export async function fetchComments(slug: string, token: string | null): Promise<CommentList> {
  try {
    const response = await fetch(commentsPath(slug), readInit(token));
    if (!response.ok) return { status: 'error', message: REQUEST_FAILED };
    const body = await response.json();
    if (!Array.isArray(body?.comments)) throw new Error('invalid body');
    return { status: 'ok', comments: body.comments };
  } catch {
    return { status: 'error', message: REQUEST_FAILED };
  }
}

export function createComment(token: string, slug: string, text: string): Promise<CommentResult> {
  return postComment(token, commentsPath(slug), text);
}

export function createReply(
  token: string,
  slug: string,
  parentId: number,
  text: string,
): Promise<CommentResult> {
  return postComment(token, `${commentsPath(slug)}/${parentId}/replies`, text);
}

async function postComment(token: string, path: string, text: string): Promise<CommentResult> {
  try {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Token ${token}` },
      body: JSON.stringify({ comment: { body: text } }),
    });
    const body = await response.json();
    if (!response.ok) return { ok: false, errors: readErrors(body) };
    if (typeof body?.comment?.id !== 'number') throw new Error('invalid body');
    return { ok: true, comment: body.comment };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

export async function updateComment(
  token: string,
  slug: string,
  id: number,
  text: string,
): Promise<CommentResult> {
  try {
    const response = await fetch(`${commentsPath(slug)}/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Token ${token}` },
      body: JSON.stringify({ comment: { body: text } }),
    });
    const body = await response.json();
    if (!response.ok) return { ok: false, errors: readErrors(body) };
    if (typeof body?.comment?.id !== 'number') throw new Error('invalid body');
    return { ok: true, comment: body.comment };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

export async function deleteComment(
  token: string,
  slug: string,
  id: number,
): Promise<DeleteResult> {
  try {
    const response = await fetch(`${commentsPath(slug)}/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Token ${token}` },
    });
    if (response.ok) return { ok: true };
    return { ok: false, errors: readErrors(await response.json()) };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

// `hidden` true ise yorumu gizler, false ise yeniden açar.
export async function setCommentHidden(
  token: string,
  slug: string,
  id: number,
  hidden: boolean,
): Promise<CommentResult> {
  try {
    const response = await fetch(`${commentsPath(slug)}/${id}/hide`, {
      method: hidden ? 'POST' : 'DELETE',
      headers: { Authorization: `Token ${token}` },
    });
    const body = await response.json();
    if (!response.ok) return { ok: false, errors: readErrors(body) };
    if (typeof body?.comment?.id !== 'number') throw new Error('invalid body');
    return { ok: true, comment: body.comment };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

// `picked` true ise yorumu öne çıkarır, false ise seçimi kaldırır.
export async function setCommentPicked(
  token: string,
  slug: string,
  id: number,
  picked: boolean,
): Promise<CommentResult> {
  try {
    const response = await fetch(`${commentsPath(slug)}/${id}/pick`, {
      method: picked ? 'POST' : 'DELETE',
      headers: { Authorization: `Token ${token}` },
    });
    const body = await response.json();
    if (!response.ok) return { ok: false, errors: readErrors(body) };
    if (typeof body?.comment?.id !== 'number') throw new Error('invalid body');
    return { ok: true, comment: body.comment };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

// `liked` true ise yorumu beğenir, false ise beğeniyi geri alır.
export async function setCommentLiked(
  token: string,
  slug: string,
  id: number,
  liked: boolean,
): Promise<CommentResult> {
  try {
    const response = await fetch(`${commentsPath(slug)}/${id}/like`, {
      method: liked ? 'POST' : 'DELETE',
      headers: { Authorization: `Token ${token}` },
    });
    const body = await response.json();
    if (!response.ok) return { ok: false, errors: readErrors(body) };
    if (typeof body?.comment?.id !== 'number') throw new Error('invalid body');
    return { ok: true, comment: body.comment };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

export type ReportReason = 'insult' | 'harassment' | 'spam' | 'other';

// Bir yorumun açık şikâyetlerinin neden başına sayısı; şikâyet edenler gelmez.
export type CommentReports = {
  commentId: number;
  reasons: Partial<Record<ReportReason, number>>;
};

export type CommentReportsResult = { ok: true; reports: CommentReports[] } | { ok: false };

export async function reportComment(
  token: string,
  slug: string,
  id: number,
  reason: ReportReason,
): Promise<DeleteResult> {
  try {
    const response = await fetch(`${commentsPath(slug)}/${id}/reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Token ${token}` },
      body: JSON.stringify({ report: { reason } }),
    });
    if (response.ok) return { ok: true };
    return { ok: false, errors: readErrors(await response.json()) };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

// Yalnızca makalenin yazarı alabilir.
export async function fetchCommentReports(
  slug: string,
  token: string,
): Promise<CommentReportsResult> {
  try {
    const response = await fetch(`${articlePath(slug)}/comment-reports`, readInit(token));
    if (!response.ok) return { ok: false };
    const body = await response.json();
    if (!Array.isArray(body?.reports)) throw new Error('invalid body');
    return { ok: true, reports: body.reports };
  } catch {
    return { ok: false };
  }
}

// Yorumun açık şikâyetlerini kapatır; yorum kalır.
export async function dismissCommentReports(
  token: string,
  slug: string,
  id: number,
): Promise<DeleteResult> {
  try {
    const response = await fetch(`${commentsPath(slug)}/${id}/reports`, {
      method: 'DELETE',
      headers: { Authorization: `Token ${token}` },
    });
    if (response.ok) return { ok: true };
    return { ok: false, errors: readErrors(await response.json()) };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

export type Notification = {
  id: number;
  actor: { username: string; image: string | null };
  // Takip, duyuru ve okuma hedefi bildirimlerinde `null`.
  article: { slug: string; title: string } | null;
  createdAt: string;
  read: boolean;
} & (
  | {
      type: 'follow' | 'comment' | 'favorite' | 'mention' | 'reply' | 'article';
      suggestion?: never;
    }
  // Yeni yazı kayıtlı bir aramaya uyuyor.
  | { type: 'search'; suggestion?: never }
  | { type: 'suggestion'; suggestion?: never }
  // Yorumu makalenin yazarınca öne çıkarılan kullanıcıya gider.
  | { type: 'pick'; suggestion?: never }
  // `question` alıcıya sorulan yeni soru, `answer` sorduğu soruya verilen cevaptır.
  | { type: 'question' | 'answer'; suggestion?: never }
  // Haftalık okuma hedefi bildiriminde `actor` okuyucunun kendisidir.
  | { type: 'goal'; suggestion?: never }
  // Duyuru bildirimi duyurunun metnini taşır.
  | { type: 'announcement'; announcement: { body: string }; suggestion?: never }
  // Yazı önerisi bildirimi gönderenin notunu taşır; notsuz öneride `null`.
  | { type: 'recommendation'; recommendation: { note: string | null }; suggestion?: never }
  // Cevap bildirimleri önerinin hatalı cümlesini taşır.
  | { type: 'suggestion_fixed' | 'suggestion_declined'; suggestion: { original: string } }
);

export type NotificationList =
  | {
      status: 'ok';
      notifications: Notification[];
      notificationsCount: number;
      unreadCount: number;
    }
  | { status: 'error'; message: string };

export async function fetchNotifications(
  query: { limit: number; offset: number },
  token: string,
): Promise<NotificationList> {
  const params = new URLSearchParams({
    limit: String(query.limit),
    offset: String(query.offset),
  });
  try {
    const response = await fetch(`/api/notifications?${params}`, readInit(token));
    if (!response.ok) return { status: 'error', message: REQUEST_FAILED };
    const body = await response.json();
    if (
      !Array.isArray(body?.notifications) ||
      typeof body.notificationsCount !== 'number' ||
      typeof body.unreadCount !== 'number'
    ) {
      throw new Error('invalid body');
    }
    const { notifications, notificationsCount, unreadCount } = body;
    return { status: 'ok', notifications, notificationsCount, unreadCount };
  } catch {
    return { status: 'error', message: REQUEST_FAILED };
  }
}

// Başarılıysa true: bütün bildirimler okunmuş olur.
export async function markNotificationsRead(token: string): Promise<boolean> {
  try {
    const response = await fetch('/api/notifications/read', {
      method: 'POST',
      headers: { Authorization: `Token ${token}` },
    });
    return response.ok;
  } catch {
    return false;
  }
}

export type TypoSuggestion = {
  id: number;
  original: string;
  correction: string;
  status: 'pending' | 'fixed' | 'declined';
  createdAt: string;
  sender: { username: string; image: string | null };
};

export type TypoSuggestionResult =
  | { ok: true; suggestion: TypoSuggestion }
  | { ok: false; errors: string[] };

const suggestionsPath = (slug: string) => `${articlePath(slug)}/suggestions`;

async function sendTypoSuggestion(
  method: 'POST' | 'PUT',
  path: string,
  token: string,
  suggestion: Record<string, string>,
): Promise<TypoSuggestionResult> {
  try {
    const response = await fetch(path, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Token ${token}` },
      body: JSON.stringify({ suggestion }),
    });
    const body = await response.json();
    if (!response.ok) return { ok: false, errors: readErrors(body) };
    if (typeof body?.suggestion?.id !== 'number') throw new Error('invalid body');
    return { ok: true, suggestion: body.suggestion };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

export function createTypoSuggestion(
  token: string,
  slug: string,
  original: string,
  correction: string,
): Promise<TypoSuggestionResult> {
  return sendTypoSuggestion('POST', suggestionsPath(slug), token, { original, correction });
}

export function answerTypoSuggestion(
  token: string,
  slug: string,
  id: number,
  status: 'fixed' | 'declined',
): Promise<TypoSuggestionResult> {
  return sendTypoSuggestion('PUT', `${suggestionsPath(slug)}/${id}`, token, { status });
}

// Yalnızca makalenin yazarı alabilir. Liste alınamazsa bölüm gösterilmez.
export async function fetchTypoSuggestions(slug: string, token: string): Promise<TypoSuggestion[]> {
  try {
    const response = await fetch(suggestionsPath(slug), readInit(token));
    if (!response.ok) return [];
    const suggestions = (await response.json())?.suggestions;
    return Array.isArray(suggestions) ? suggestions : [];
  } catch {
    return [];
  }
}

async function sendArticle(
  method: 'POST' | 'PUT',
  path: string,
  token: string,
  article: ArticleInput,
): Promise<ArticleResult> {
  try {
    const response = await fetch(path, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Token ${token}` },
      body: JSON.stringify({ article }),
    });
    const body = await response.json();
    if (response.ok) return { ok: true, article: readArticle(body) };
    return { ok: false, errors: readErrors(body) };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

export type ReadingList = {
  id: number;
  name: string;
  articlesCount: number;
  // Yalnızca bir yazı sorularak alınan listede: yazı bu listede mi.
  hasArticle?: boolean;
};

export type ReadingListsResult =
  | { ok: true; lists: ReadingList[] }
  | { ok: false; errors: string[] };

export type ReadingListResult = { ok: true; list: ReadingList } | { ok: false; errors: string[] };

export type ReadingListArticles =
  | { status: 'ok'; list: ReadingList; articles: ArticlePreview[]; articlesCount: number }
  | { status: 'not-found' }
  | { status: 'error'; message: string };

const LISTS_API = '/api/user/lists';
const listApiPath = (id: number | string) => `${LISTS_API}/${encodeURIComponent(id)}`;

// Kullanıcının listeleri, ilk açılan başta. `slug` verilirse her listede `hasArticle` gelir.
export async function fetchLists(token: string, slug?: string): Promise<ReadingListsResult> {
  const query = slug === undefined ? '' : `?${new URLSearchParams({ article: slug })}`;
  try {
    const response = await fetch(`${LISTS_API}${query}`, readInit(token));
    const body = await response.json();
    if (!response.ok) return { ok: false, errors: readErrors(body) };
    if (!Array.isArray(body?.lists)) throw new Error('invalid body');
    return { ok: true, lists: body.lists };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

async function sendList(
  method: 'POST' | 'PUT' | 'DELETE',
  path: string,
  token: string,
  name?: string,
): Promise<ReadingListResult> {
  try {
    const response = await fetch(path, {
      method,
      headers: {
        Authorization: `Token ${token}`,
        ...(name === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: name === undefined ? undefined : JSON.stringify({ list: { name } }),
    });
    const body = await response.json();
    if (!response.ok) return { ok: false, errors: readErrors(body) };
    if (typeof body?.list?.id !== 'number') throw new Error('invalid body');
    return { ok: true, list: body.list };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

export function createList(token: string, name: string): Promise<ReadingListResult> {
  return sendList('POST', LISTS_API, token, name);
}

export function renameList(token: string, id: number, name: string): Promise<ReadingListResult> {
  return sendList('PUT', listApiPath(id), token, name);
}

// `included` true ise yazıyı listeye ekler, false ise çıkarır.
export function setListArticle(
  token: string,
  id: number,
  slug: string,
  included: boolean,
): Promise<ReadingListResult> {
  const path = `${listApiPath(id)}/articles/${encodeURIComponent(slug)}`;
  return sendList(included ? 'POST' : 'DELETE', path, token);
}

// Başarı cevabı gövdesizdir (204).
export async function deleteList(token: string, id: number): Promise<DeleteResult> {
  try {
    const response = await fetch(listApiPath(id), {
      method: 'DELETE',
      headers: { Authorization: `Token ${token}` },
    });
    if (response.ok) return { ok: true };
    return { ok: false, errors: readErrors(await response.json()) };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

export type SavedSearch = {
  id: number;
  name: string;
  q: string;
  period: 'week' | 'month' | 'year' | null;
  sort: 'favorites' | null;
  // Uyan yeni yazı bildirilsin mi.
  notify: boolean;
};

// Gönderilmeyen `period` ve `sort` API'de `null` olur.
export type SavedSearchInput = {
  name: string;
  q: string;
  period?: 'week' | 'month' | 'year';
  sort?: 'favorites';
};

export type SavedSearchListResult =
  | { ok: true; savedSearches: SavedSearch[] }
  | { ok: false; errors: string[] };

export type SavedSearchResult =
  | { ok: true; savedSearch: SavedSearch }
  | { ok: false; errors: string[] };

const SAVED_SEARCHES_API = '/api/user/saved-searches';

// Kullanıcının kayıtlı aramaları, ilk kaydedilen başta.
export async function fetchSavedSearches(token: string): Promise<SavedSearchListResult> {
  try {
    const response = await fetch(SAVED_SEARCHES_API, readInit(token));
    if (!response.ok) return { ok: false, errors: [REQUEST_FAILED] };
    const body = await response.json();
    if (!Array.isArray(body?.savedSearches)) throw new Error('invalid body');
    return { ok: true, savedSearches: body.savedSearches };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

async function sendSavedSearch(
  method: 'POST' | 'PUT',
  path: string,
  token: string,
  savedSearch: SavedSearchInput | { name: string } | { notify: boolean },
): Promise<SavedSearchResult> {
  try {
    const response = await fetch(path, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Token ${token}` },
      body: JSON.stringify({ savedSearch }),
    });
    const body = await response.json();
    if (!response.ok) return { ok: false, errors: readErrors(body) };
    if (typeof body?.savedSearch?.id !== 'number') throw new Error('invalid body');
    return { ok: true, savedSearch: body.savedSearch };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

export function createSavedSearch(
  token: string,
  savedSearch: SavedSearchInput,
): Promise<SavedSearchResult> {
  return sendSavedSearch('POST', SAVED_SEARCHES_API, token, savedSearch);
}

export function renameSavedSearch(
  token: string,
  id: number,
  name: string,
): Promise<SavedSearchResult> {
  return sendSavedSearch('PUT', `${SAVED_SEARCHES_API}/${id}`, token, { name });
}

export function setSavedSearchNotify(
  token: string,
  id: number,
  notify: boolean,
): Promise<SavedSearchResult> {
  return sendSavedSearch('PUT', `${SAVED_SEARCHES_API}/${id}/notification`, token, { notify });
}

// Başarı cevabı gövdesizdir (204). Zaten silinmiş arama (404) da silinmiş sayılır.
export async function deleteSavedSearch(token: string, id: number): Promise<DeleteResult> {
  try {
    const response = await fetch(`${SAVED_SEARCHES_API}/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Token ${token}` },
    });
    if (response.ok || response.status === 404) return { ok: true };
    return { ok: false, errors: readErrors(await response.json()) };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

// Sonuçları görmeyene `percent` ve `totalVotes` `null` döner.
export type Poll = {
  question: string;
  options: { id: number; text: string; percent: number | null }[];
  totalVotes: number | null;
  votedOptionId: number | null;
};

export type PollResult = { ok: true; poll: Poll } | { ok: false; errors: string[] };

const pollPath = (slug: string) => `${articlePath(slug)}/poll`;

function readPoll(body: any): Poll {
  if (!Array.isArray(body?.poll?.options)) throw new Error('invalid body');
  return body.poll;
}

// Anketi olmayan makalede `null`, anket okunamazsa `undefined` döner.
export async function fetchPoll(
  slug: string,
  token: string | null,
): Promise<Poll | null | undefined> {
  try {
    const response = await fetch(pollPath(slug), readInit(token));
    if (!response.ok) return undefined;
    const body = await response.json();
    return body?.poll === null ? null : readPoll(body);
  } catch {
    return undefined;
  }
}

export function savePoll(
  token: string,
  slug: string,
  question: string,
  options: string[],
): Promise<PollResult> {
  return sendPoll('PUT', pollPath(slug), token, { poll: { question, options } });
}

export function votePoll(token: string, slug: string, optionId: number): Promise<PollResult> {
  return sendPoll('POST', `${pollPath(slug)}/vote`, token, { vote: { optionId } });
}

async function sendPoll(
  method: 'PUT' | 'POST',
  path: string,
  token: string,
  payload: object,
): Promise<PollResult> {
  try {
    const response = await fetch(path, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Token ${token}` },
      body: JSON.stringify(payload),
    });
    const body = await response.json();
    if (!response.ok) return { ok: false, errors: readErrors(body) };
    return { ok: true, poll: readPoll(body) };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

export async function deletePoll(token: string, slug: string): Promise<DeleteResult> {
  try {
    const response = await fetch(pollPath(slug), {
      method: 'DELETE',
      headers: { Authorization: `Token ${token}` },
    });
    if (response.ok) return { ok: true };
    return { ok: false, errors: readErrors(await response.json()) };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

// `id` adresten geldiği gibidir; geçersiz kimlik de API'nin 404 cevabını alır.
export async function fetchListArticles(
  id: string,
  query: { limit: number; offset: number },
  token: string,
): Promise<ReadingListArticles> {
  const params = new URLSearchParams({
    limit: String(query.limit),
    offset: String(query.offset),
  });
  try {
    const response = await fetch(`${listApiPath(id)}/articles?${params}`, readInit(token));
    if (response.status === 404) return { status: 'not-found' };
    if (!response.ok) return { status: 'error', message: REQUEST_FAILED };
    const body = await response.json();
    if (
      typeof body?.list?.id !== 'number' ||
      !Array.isArray(body.articles) ||
      typeof body.articlesCount !== 'number'
    ) {
      throw new Error('invalid body');
    }
    const { list, articles, articlesCount } = body;
    return { status: 'ok', list, articles, articlesCount };
  } catch {
    return { status: 'error', message: REQUEST_FAILED };
  }
}

// Oturum sahibinin bir yazıya düştüğü not.
export type MyNote = {
  body: string;
  updatedAt: string;
  article: { slug: string; title: string; author: { username: string } };
};

export type MyNoteList =
  | { status: 'ok'; notes: MyNote[]; notesCount: number }
  | { status: 'error'; message: string };

// Sıra API'nindir: en son kaydedilen başta. `q` verilirse yalnızca eşleşen notlar gelir.
export async function fetchMyNotes(
  query: { limit: number; offset: number; q?: string },
  token: string,
): Promise<MyNoteList> {
  const params = new URLSearchParams({
    limit: String(query.limit),
    offset: String(query.offset),
  });
  if (query.q !== undefined) params.set('q', query.q);
  try {
    const response = await fetch(`/api/user/notes?${params}`, readInit(token));
    if (!response.ok) return { status: 'error', message: REQUEST_FAILED };
    const body = await response.json();
    if (!Array.isArray(body?.notes) || typeof body.notesCount !== 'number') {
      throw new Error('invalid body');
    }
    return { status: 'ok', notes: body.notes, notesCount: body.notesCount };
  } catch {
    return { status: 'error', message: REQUEST_FAILED };
  }
}

export type MyComment = {
  id: number;
  body: string;
  createdAt: string;
  hidden: boolean;
  article: { slug: string; title: string; author: { username: string } };
};

export type MyCommentList =
  | { status: 'ok'; comments: MyComment[]; commentsCount: number }
  | { status: 'error'; message: string };

// Sıra API'nindir: en son yazılan başta.
export async function fetchMyComments(
  query: { limit: number; offset: number },
  token: string,
): Promise<MyCommentList> {
  const params = new URLSearchParams({
    limit: String(query.limit),
    offset: String(query.offset),
  });
  try {
    const response = await fetch(`/api/user/comments?${params}`, readInit(token));
    if (!response.ok) return { status: 'error', message: REQUEST_FAILED };
    const body = await response.json();
    if (!Array.isArray(body?.comments) || typeof body.commentsCount !== 'number') {
      throw new Error('invalid body');
    }
    return { status: 'ok', comments: body.comments, commentsCount: body.commentsCount };
  } catch {
    return { status: 'error', message: REQUEST_FAILED };
  }
}

// Oturum sahibinin okuma geçmişindeki bir kayıt.
export type HistoryEntry = {
  article: {
    slug: string;
    title: string;
    author: { username: string };
    contentWarning: string | null;
  };
  readAt: string;
};

export type ReadingHistory = {
  history: HistoryEntry[];
  historyCount: number;
  // false ise yeni okumalar geçmişe yazılmaz.
  enabled: boolean;
};

export type ReadingHistoryResult =
  | ({ status: 'ok' } & ReadingHistory)
  | { status: 'error'; message: string };

const HISTORY_API = '/api/user/history';

// Sıra API'nindir: son okunan başta.
export async function fetchReadingHistory(
  query: { limit: number; offset: number },
  token: string,
): Promise<ReadingHistoryResult> {
  const params = new URLSearchParams({
    limit: String(query.limit),
    offset: String(query.offset),
  });
  try {
    const response = await fetch(`${HISTORY_API}?${params}`, readInit(token));
    if (!response.ok) return { status: 'error', message: REQUEST_FAILED };
    const body = await response.json();
    if (
      !Array.isArray(body?.history) ||
      typeof body.historyCount !== 'number' ||
      typeof body.enabled !== 'boolean'
    ) {
      throw new Error('invalid body');
    }
    const { history, historyCount, enabled } = body;
    return { status: 'ok', history, historyCount, enabled };
  } catch {
    return { status: 'error', message: REQUEST_FAILED };
  }
}

export async function setReadingHistoryEnabled(
  token: string,
  enabled: boolean,
): Promise<{ ok: true; enabled: boolean } | { ok: false; errors: string[] }> {
  try {
    const response = await fetch(HISTORY_API, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Token ${token}` },
      body: JSON.stringify({ enabled }),
    });
    if (!response.ok) return { ok: false, errors: [REQUEST_FAILED] };
    const body = await response.json();
    if (typeof body?.enabled !== 'boolean') throw new Error('invalid body');
    return { ok: true, enabled: body.enabled };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

// `slug` verilmezse bütün geçmiş silinir. Başarı cevabı gövdesizdir (204).
export async function deleteReadingHistory(token: string, slug?: string): Promise<DeleteResult> {
  const path = slug === undefined ? HISTORY_API : `${HISTORY_API}/${encodeURIComponent(slug)}`;
  try {
    const response = await fetch(path, {
      method: 'DELETE',
      headers: { Authorization: `Token ${token}` },
    });
    if (response.ok) return { ok: true };
    return { ok: false, errors: [REQUEST_FAILED] };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

// Pazartesi–Pazar haftasında okunanlar; `start` ve `end` `YYYY-MM-DD` biçimindedir.
export type ReadingWeek = {
  start: string;
  end: string;
  articlesCount: number;
  tags: { name: string; count: number }[];
  authors: { username: string; count: number }[];
};

export type ReadingSummaryResult =
  // `enabled` false ise yeni okumalar geçmişe, dolayısıyla özete girmez.
  | { status: 'ok'; weeks: ReadingWeek[]; enabled: boolean }
  | { status: 'error'; message: string };

// Sıra API'nindir: haftalar yeniden eskiye, etiket ve yazarlar çoktan aza.
export async function fetchReadingSummary(token: string): Promise<ReadingSummaryResult> {
  try {
    const response = await fetch('/api/user/reading-summary', readInit(token));
    if (!response.ok) return { status: 'error', message: REQUEST_FAILED };
    const body = await response.json();
    if (!Array.isArray(body?.weeks) || typeof body.enabled !== 'boolean') {
      throw new Error('invalid body');
    }
    return { status: 'ok', weeks: body.weeks, enabled: body.enabled };
  } catch {
    return { status: 'error', message: REQUEST_FAILED };
  }
}

// `goal` hedef yoksa `null`'dır; `articlesCount` içinde bulunulan haftada okunan yazı sayısıdır.
export type ReadingGoal = { goal: number | null; articlesCount: number; enabled: boolean };

export type ReadingGoalResult =
  | ({ status: 'ok' } & ReadingGoal)
  | { status: 'error'; message: string };

const GOAL_API = '/api/user/reading-goal';
export const INVALID_GOAL = 'Hedef 1 ile 100 arasında bir tam sayı olmalı';

function readGoal(body: any): ReadingGoal {
  const { goal, articlesCount, enabled } = body ?? {};
  if (
    (goal !== null && typeof goal !== 'number') ||
    typeof articlesCount !== 'number' ||
    typeof enabled !== 'boolean'
  ) {
    throw new Error('invalid body');
  }
  return { goal, articlesCount, enabled };
}

export async function fetchReadingGoal(token: string): Promise<ReadingGoalResult> {
  try {
    const response = await fetch(GOAL_API, readInit(token));
    if (!response.ok) return { status: 'error', message: REQUEST_FAILED };
    return { status: 'ok', ...readGoal(await response.json()) };
  } catch {
    return { status: 'error', message: REQUEST_FAILED };
  }
}

export async function saveReadingGoal(
  token: string,
  goal: number,
): Promise<({ ok: true } & ReadingGoal) | { ok: false; errors: string[] }> {
  try {
    const response = await fetch(GOAL_API, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Token ${token}` },
      body: JSON.stringify({ goal }),
    });
    if (response.status === 422) return { ok: false, errors: [INVALID_GOAL] };
    if (!response.ok) return { ok: false, errors: [REQUEST_FAILED] };
    return { ok: true, ...readGoal(await response.json()) };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

// Başarı cevabı gövdesizdir (204).
export async function deleteReadingGoal(token: string): Promise<DeleteResult> {
  try {
    const response = await fetch(GOAL_API, {
      method: 'DELETE',
      headers: { Authorization: `Token ${token}` },
    });
    if (response.ok) return { ok: true };
    return { ok: false, errors: [REQUEST_FAILED] };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

// Oturum sahibinin bir yazıda sakladığı cümle.
export type MySentence = {
  text: string;
  savedAt: string;
  article: { slug: string; title: string; author: { username: string } };
};

export type MySentenceList =
  | { status: 'ok'; sentences: MySentence[]; sentencesCount: number }
  | { status: 'error'; message: string };

// Sıra API'nindir: en son saklanan başta. `q` verilirse yalnızca eşleşen cümleler gelir.
export async function fetchMySentences(
  query: { limit: number; offset: number; q?: string },
  token: string,
): Promise<MySentenceList> {
  const params = new URLSearchParams({
    limit: String(query.limit),
    offset: String(query.offset),
  });
  if (query.q !== undefined) params.set('q', query.q);
  try {
    const response = await fetch(`/api/user/sentences?${params}`, readInit(token));
    if (!response.ok) return { status: 'error', message: REQUEST_FAILED };
    const body = await response.json();
    if (!Array.isArray(body?.sentences) || typeof body.sentencesCount !== 'number') {
      throw new Error('invalid body');
    }
    return { status: 'ok', sentences: body.sentences, sentencesCount: body.sentencesCount };
  } catch {
    return { status: 'error', message: REQUEST_FAILED };
  }
}

export type ReactionType = 'funny' | 'thought' | 'surprised' | 'moved';

export type Reactions = { counts: Record<ReactionType, number>; mine: ReactionType | null };

export type ReactionResult = { ok: true; reactions: Reactions } | { ok: false; errors: string[] };

const reactionsPath = (slug: string) => `${articlePath(slug)}/reactions`;

function readReactions(body: any): Reactions {
  if (!body?.reactions?.counts) throw new Error('invalid body');
  return body.reactions;
}

// Tepkiler okunamazsa `undefined` döner.
export async function fetchReactions(
  slug: string,
  token: string | null,
): Promise<Reactions | undefined> {
  try {
    const response = await fetch(reactionsPath(slug), readInit(token));
    if (!response.ok) return undefined;
    return readReactions(await response.json());
  } catch {
    return undefined;
  }
}

// `type` `null` ise tepki kaldırılır.
export async function sendReaction(
  token: string,
  slug: string,
  type: ReactionType | null,
): Promise<ReactionResult> {
  const authorization = { Authorization: `Token ${token}` };
  try {
    const response = await fetch(
      reactionsPath(slug),
      type === null
        ? { method: 'DELETE', headers: authorization }
        : {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json', ...authorization },
            body: JSON.stringify({ reaction: { type } }),
          },
    );
    const body = await response.json();
    // Engel dışındaki her red genel cümleyle gösterilir.
    if (!response.ok) {
      const blocked = body?.errors?.reaction?.includes('blocked');
      return { ok: false, errors: blocked ? readErrors(body) : [REQUEST_FAILED] };
    }
    return { ok: true, reactions: readReactions(body) };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

export type Question = {
  id: number;
  asker: Author;
  body: string;
  // Cevaplanmamış soruda `answer` ve `answeredAt` `null`.
  answer: string | null;
  createdAt: string;
  answeredAt: string | null;
};

export type QuestionList = { questions: Question[]; questionsCount: number };

// Alınamazsa `null`.
async function fetchQuestionList(url: string, token: string | null): Promise<QuestionList | null> {
  try {
    const response = await fetch(url, readInit(token));
    if (!response.ok) return null;
    const body = await response.json();
    if (!Array.isArray(body?.questions) || typeof body.questionsCount !== 'number') return null;
    return body;
  } catch {
    return null;
  }
}

// Oturum sahibine sorulmuş, cevap bekleyen sorular; en yeni önce.
export function fetchPendingQuestions(token: string, offset: number) {
  const query = new URLSearchParams({ limit: '20', offset: String(offset) });
  return fetchQuestionList(`/api/questions/pending?${query}`, token);
}

// Yazarın cevapladığı, herkese açık sorular; en son cevaplanan önce.
export function fetchAnsweredQuestions(author: string, offset: number) {
  const query = new URLSearchParams({ author, limit: '20', offset: String(offset) });
  return fetchQuestionList(`/api/questions?${query}`, null);
}

export async function createQuestion(
  token: string,
  author: string,
  text: string,
): Promise<{ ok: true } | { ok: false; errors: string[] }> {
  try {
    const response = await fetch('/api/questions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Token ${token}` },
      body: JSON.stringify({ question: { author, body: text } }),
    });
    if (response.ok) return { ok: true };
    return { ok: false, errors: readErrors(await response.json()) };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

export type FollowGroup = {
  id: number;
  name: string;
  // Gruptaki yazarların kullanıcı adları.
  authors: string[];
};

export type FollowGroupsResult =
  | { ok: true; groups: FollowGroup[] }
  | { ok: false; errors: string[] };

export type FollowGroupResult = { ok: true; group: FollowGroup } | { ok: false; errors: string[] };

export type FollowGroupArticles =
  | { status: 'ok'; group: FollowGroup; articles: ArticlePreview[]; articlesCount: number }
  | { status: 'not-found' }
  | { status: 'error'; message: string };

const GROUPS_API = '/api/user/groups';
const groupApiPath = (id: number | string) => `${GROUPS_API}/${encodeURIComponent(id)}`;

// `name` alanı okuma listelerinde `Liste adı`, grup isteklerinde `Grup adı`dır.
const GROUP_FIELD_NAMES = new Map([['name', 'Grup adı']]);
const readGroupErrors = (body: any) => readErrors(body, undefined, GROUP_FIELD_NAMES);

// Kullanıcının grupları, ilk açılan başta.
export async function fetchGroups(token: string): Promise<FollowGroupsResult> {
  try {
    const response = await fetch(GROUPS_API, readInit(token));
    const body = await response.json();
    if (!response.ok) return { ok: false, errors: readGroupErrors(body) };
    if (!Array.isArray(body?.groups)) throw new Error('invalid body');
    return { ok: true, groups: body.groups };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

// Başarı status'tan anlaşılır; cevap gövdesine bakılmaz.
export async function answerQuestion(
  token: string,
  id: number,
  answer: string,
): Promise<{ ok: true } | { ok: false; errors: string[] }> {
  try {
    const response = await fetch(`/api/questions/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Token ${token}` },
      body: JSON.stringify({ question: { answer } }),
    });
    if (response.ok) return { ok: true };
    return { ok: false, errors: readErrors(await response.json()) };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

// Soru zaten yoksa (404) da başarılı sayılır.
export async function deleteQuestion(token: string, id: number): Promise<DeleteResult> {
  try {
    const response = await fetch(`/api/questions/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Token ${token}` },
    });
    if (response.ok || response.status === 404) return { ok: true };
    return { ok: false, errors: readErrors(await response.json()) };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

async function sendGroup(
  method: 'POST' | 'PUT' | 'DELETE',
  path: string,
  token: string,
  name?: string,
): Promise<FollowGroupResult> {
  try {
    const response = await fetch(path, {
      method,
      headers: {
        Authorization: `Token ${token}`,
        ...(name === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: name === undefined ? undefined : JSON.stringify({ group: { name } }),
    });
    const body = await response.json();
    if (!response.ok) return { ok: false, errors: readGroupErrors(body) };
    if (typeof body?.group?.id !== 'number') throw new Error('invalid body');
    return { ok: true, group: body.group };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

export function createGroup(token: string, name: string): Promise<FollowGroupResult> {
  return sendGroup('POST', GROUPS_API, token, name);
}

export function renameGroup(token: string, id: number, name: string): Promise<FollowGroupResult> {
  return sendGroup('PUT', groupApiPath(id), token, name);
}

// `included` true ise yazarı gruba ekler, false ise çıkarır.
export function setGroupAuthor(
  token: string,
  id: number,
  username: string,
  included: boolean,
): Promise<FollowGroupResult> {
  const path = `${groupApiPath(id)}/authors/${encodeURIComponent(username)}`;
  return sendGroup(included ? 'POST' : 'DELETE', path, token);
}

// Başarı cevabı gövdesizdir (204).
export async function deleteGroup(token: string, id: number): Promise<DeleteResult> {
  try {
    const response = await fetch(groupApiPath(id), {
      method: 'DELETE',
      headers: { Authorization: `Token ${token}` },
    });
    if (response.ok) return { ok: true };
    return { ok: false, errors: readGroupErrors(await response.json()) };
  } catch {
    return { ok: false, errors: [REQUEST_FAILED] };
  }
}

// `id` adresten geldiği gibidir; geçersiz kimlik de API'nin 404 cevabını alır.
export async function fetchGroupArticles(
  id: string,
  query: { limit: number; offset: number },
  token: string,
): Promise<FollowGroupArticles> {
  const params = new URLSearchParams({
    limit: String(query.limit),
    offset: String(query.offset),
  });
  try {
    const response = await fetch(`${groupApiPath(id)}/articles?${params}`, readInit(token));
    if (response.status === 404) return { status: 'not-found' };
    if (!response.ok) return { status: 'error', message: REQUEST_FAILED };
    const body = await response.json();
    if (
      typeof body?.group?.id !== 'number' ||
      !Array.isArray(body.group.authors) ||
      !Array.isArray(body.articles) ||
      typeof body.articlesCount !== 'number'
    ) {
      throw new Error('invalid body');
    }
    const { group, articles, articlesCount } = body;
    return { status: 'ok', group, articles, articlesCount };
  } catch {
    return { status: 'error', message: REQUEST_FAILED };
  }
}
