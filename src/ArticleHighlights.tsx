// Okuyucunun yazıdan sakladığı cümleler: `Sakla` butonu, gövdedeki işaretler ve liste.
import { useEffect, useLayoutEffect, useState, type RefObject } from 'react';
import { deleteHighlight, fetchHighlights, saveHighlight, type Highlight } from './api';
import { ErrorMessages } from './ErrorMessages';
import { markPassages, readPassage, type Passage } from './highlightText';
import { storedToken } from './session';

type Props = {
  content: RefObject<HTMLElement | null>;
  body: string;
  slug: string;
  sessionToken: string;
};

type Pending = Passage & { top: number; left: number };

// Alt işlem çubuğu ve butonun kendisi için ekranın altında bırakılan pay.
const BOTTOM_SPACE_PX = 130;

// Buton seçimin altında durur (telefonun seçim menüsü üstte açılır); alta sığmazsa üstüne geçer.
function place(rect: DOMRect) {
  const limit = window.innerHeight - BOTTOM_SPACE_PX;
  const below = rect.bottom + 8;
  const top = below <= limit ? below : Math.min(rect.top - 48, limit);
  return {
    top: Math.max(8, top),
    left: Math.max(8, Math.min(rect.left, window.innerWidth - 96)),
  };
}

// Yazı ya da kullanıcı değişince yeniden kurulur.
export function ArticleHighlights({ content, body, slug, sessionToken }: Props) {
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  // Gövdede artık bulunmayan cümlelerin id'leri.
  const [missing, setMissing] = useState<number[]>([]);
  const [pending, setPending] = useState<Pending | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState<number[]>([]);

  useEffect(() => {
    let active = true;
    fetchHighlights(slug, storedToken() ?? sessionToken).then((result) => {
      if (!active) return;
      if (!result.ok) {
        setErrors(result.errors);
        return;
      }
      // Liste gelmeden saklanan cümle kaybolmaz.
      setHighlights((current) => [
        ...result.highlights,
        ...current.filter((item) => !result.highlights.some(({ id }) => id === item.id)),
      ]);
    });
    return () => {
      active = false;
    };
  }, [slug]);

  useLayoutEffect(() => {
    if (!content.current) return;
    const marked = markPassages(content.current, highlights);
    setMissing(marked.missing.map((index) => highlights[index].id));
    return marked.unmark;
  }, [content, body, highlights]);

  useEffect(() => {
    function update() {
      const selection = window.getSelection();
      const root = content.current;
      const range =
        selection && selection.rangeCount > 0 && !selection.isCollapsed
          ? selection.getRangeAt(0)
          : null;
      const passage = root && range ? readPassage(root, range) : null;
      setPending(passage && { ...passage, ...place(range!.getBoundingClientRect()) });
    }
    document.addEventListener('selectionchange', update);
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      document.removeEventListener('selectionchange', update);
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [content]);

  async function save({ text, occurrence }: Passage) {
    setErrors([]);
    setSaving(true);
    const result = await saveHighlight(storedToken() ?? sessionToken, slug, { text, occurrence });
    if (result.ok) {
      const { highlight } = result;
      setHighlights((current) =>
        current.some(({ id }) => id === highlight.id) ? current : [...current, highlight],
      );
      window.getSelection()?.removeAllRanges();
      setPending(null);
    } else {
      setErrors(result.errors);
    }
    setSaving(false);
  }

  async function remove(id: number) {
    setErrors([]);
    setRemoving((current) => [...current, id]);
    const result = await deleteHighlight(storedToken() ?? sessionToken, slug, id);
    if (result.ok) {
      setHighlights((current) => current.filter((item) => item.id !== id));
    } else {
      setErrors(result.errors);
    }
    setRemoving((current) => current.filter((item) => item !== id));
  }

  return (
    <>
      {pending && (
        <button
          className="btn btn-sm btn-primary highlight-save"
          type="button"
          style={{ top: pending.top, left: pending.left }}
          disabled={saving}
          // Basmak seçimi kaldırmaz.
          onPointerDown={(event) => event.preventDefault()}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => save(pending)}
        >
          Sakla
        </button>
      )}
      {(highlights.length > 0 || errors.length > 0) && (
        <section className="article-highlights">
          <hr />
          <h5>Sakladığım cümleler</h5>
          <p>Bunları yalnızca siz görürsünüz</p>
          <ErrorMessages errors={errors} />
          <ul>
            {highlights.map(({ id, text }) => (
              <li key={id}>
                <p>{text}</p>
                {missing.includes(id) && <p className="highlight-missing">Yazıda artık yok</p>}
                <button
                  className="btn btn-sm btn-outline-secondary"
                  type="button"
                  disabled={removing.includes(id)}
                  onClick={() => remove(id)}
                >
                  Kaldır
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
