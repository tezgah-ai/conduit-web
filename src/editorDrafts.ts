// Editörde yazılanın tarayıcıdaki kopyası. Kopya hesaba (token'ın `sub` alanı) ve yazıya (yeni
// makale ya da makalenin değişmeyen `id` değeri) göre ayrılır. `localStorage` kapalı ya da
// doluysa işlemler sessizce atlanır.
export type EditorDraft = {
  title: string;
  description: string;
  body: string;
  tagList: string[];
  series: string;
  // Alanın yerel saat değeri; boşsa zaman girilmemiştir.
  publishAt: string;
  // Alanı olmayan kopya eski kopyadır.
  contentWarning?: string;
  // Kaynak satırları, sırasıyla. Alanı olmayan kopya eski kopyadır.
  sources?: { name: string; url: string }[];
};

const PREFIX = 'editorDraft:';

// Hesabın bütün anahtarlarının ön eki; token okunamıyorsa null.
function accountPrefix(token: string): string | null {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const { sub } = JSON.parse(atob(payload));
    if (typeof sub !== 'string' && typeof sub !== 'number') return null;
    return `${PREFIX}${encodeURIComponent(sub)}:`;
  } catch {
    return null;
  }
}

function draftKey(token: string, id?: number | string): string | null {
  const prefix = accountPrefix(token);
  return prefix === null ? null : `${prefix}${id ?? 'new'}`;
}

// Eskiden `createdAt` ile saklanan kopyayı `id` anahtarına taşır; oradaki kopyanın üzerine yazmaz.
// Yazılamazsa eski kopya yerinde kalır.
export function moveLegacyDraft(token: string, createdAt: string, id: number) {
  const from = draftKey(token, createdAt);
  const to = draftKey(token, id);
  if (from === null || to === null) return;
  try {
    const legacy = localStorage.getItem(from);
    if (legacy === null || localStorage.getItem(to) !== null) return;
    localStorage.setItem(to, legacy);
    localStorage.removeItem(from);
  } catch {
    // Depo kapalı ya da dolu: taşıma sonraki açılışta yeniden denenir.
  }
}

export function readDraft(token: string, id?: number): EditorDraft | null {
  const key = draftKey(token, id);
  if (key === null) return null;
  try {
    const stored = JSON.parse(localStorage.getItem(key) ?? 'null');
    const { title, description, body, tagList, series, publishAt, contentWarning, sources } =
      stored ?? {};
    const texts = [title, description, body, series, publishAt];
    if (!texts.every((value) => typeof value === 'string')) return null;
    if (!Array.isArray(tagList) || !tagList.every((tag) => typeof tag === 'string')) return null;
    if (contentWarning !== undefined && typeof contentWarning !== 'string') return null;
    const draft: EditorDraft = { title, description, body, tagList, series, publishAt };
    if (contentWarning !== undefined) draft.contentWarning = contentWarning;
    if (sources === undefined) return draft;
    const isSource = (source: any) =>
      typeof source?.name === 'string' && typeof source.url === 'string';
    if (!Array.isArray(sources) || !sources.every(isSource)) return null;
    return { ...draft, sources };
  } catch {
    return null;
  }
}

export function writeDraft(token: string, id: number | undefined, draft: EditorDraft) {
  const key = draftKey(token, id);
  if (key === null) return;
  try {
    localStorage.setItem(key, JSON.stringify(draft));
  } catch {
    // Kopya saklanamasa da editör çalışmaya devam eder.
  }
}

export function removeDraft(token: string, id?: number) {
  const key = draftKey(token, id);
  if (key === null) return;
  try {
    localStorage.removeItem(key);
  } catch {
    // Depo kapalıysa silinecek bir kopya da okunamaz.
  }
}

export function removeAccountDrafts(token: string) {
  const prefix = accountPrefix(token);
  if (prefix === null) return;
  try {
    const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index));
    for (const key of keys) {
      if (key?.startsWith(prefix)) localStorage.removeItem(key);
    }
  } catch {
    // Depo kapalıysa silinecek bir kopya da okunamaz.
  }
}
