import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { fetchReactions, sendReaction, type ReactionType, type Reactions, type User } from './api';
import { ErrorMessages } from './ErrorMessages';
import { storedToken } from './session';

type Props = {
  slug: string;
  own: boolean;
  user: User | null;
  signedOut: boolean;
};

const REACTIONS: [ReactionType, string][] = [
  ['funny', 'Güldürdü'],
  ['thought', 'Düşündürdü'],
  ['surprised', 'Şaşırttı'],
  ['moved', 'Duygulandırdı'],
];

// Tepkiler sayfanın zorunlu parçası değildir: okunamazsa hiçbir şey çizilmez.
export function ReactionSection({ slug, own, user, signedOut }: Props) {
  const navigate = useNavigate();
  const [reactions, setReactions] = useState<Reactions | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const section = useRef<HTMLElement>(null);

  useEffect(() => {
    let active = true;
    fetchReactions(slug, storedToken()).then((result) => {
      if (active) setReactions(result);
    });
    return () => {
      active = false;
    };
  }, [slug, signedOut]);

  // Hata listesi düğmelerin üstündedir; ekranın dışında kaldıysa görünüm alanına getirilir.
  useEffect(() => {
    if (errors.length === 0) return;
    section.current?.querySelector('.error-messages')?.scrollIntoView?.({ block: 'nearest' });
  }, [errors]);

  // Oturum henüz bilinmiyorsa yazar olup olmadığı belli değildir: alan çizilmez.
  if (!reactions || !(signedOut || user)) return null;
  const { counts, mine } = reactions;

  // Seçili tepkiye basmak onu kaldırır, ötekine basmak değiştirir.
  async function react(type: ReactionType) {
    if (!user) {
      navigate('/login');
      return;
    }
    setErrors([]);
    setBusy(true);
    const result = await sendReaction(
      storedToken() ?? user.token,
      slug,
      mine === type ? null : type,
    );
    if (result.ok) setReactions(result.reactions);
    else setErrors(result.errors);
    setBusy(false);
  }

  return (
    <section className="article-reactions" aria-label="Tepkiler" ref={section}>
      <ErrorMessages errors={errors} />
      <ul className="reaction-list">
        {REACTIONS.map(([type, name]) => (
          <li key={type}>
            {own ? (
              <span>
                {name} ({counts[type]})
              </span>
            ) : (
              <button
                className="btn btn-sm btn-outline-secondary"
                type="button"
                aria-pressed={mine === type}
                disabled={busy}
                onClick={() => react(type)}
              >
                {name} ({counts[type]})
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
