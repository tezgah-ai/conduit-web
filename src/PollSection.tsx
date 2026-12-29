import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import {
  ALREADY_VOTED,
  deletePoll,
  fetchPoll,
  POLL_LOCKED,
  savePoll,
  votePoll,
  type Poll,
  type User,
} from './api';
import { ErrorMessages } from './ErrorMessages';
import { storedToken } from './session';

type Props = {
  slug: string;
  draft: boolean;
  own: boolean;
  user: User | null;
  signedOut: boolean;
};

const MIN_OPTIONS = 2;
const MAX_OPTIONS = 5;

// Anket sayfanın zorunlu parçası değildir: okunamazsa hiçbir şey çizilmez.
export function PollSection({ slug, draft, own, user, signedOut }: Props) {
  // `undefined`: anket henüz okunmadı ya da okunamadı; `null`: anket yok.
  const [poll, setPoll] = useState<Poll | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    fetchPoll(slug, storedToken()).then((result) => {
      if (active) setPoll(result);
    });
    return () => {
      active = false;
    };
  }, [slug, signedOut]);

  if (poll === undefined || (poll === null && !(own && user))) return null;

  const token = () => storedToken() ?? user?.token ?? '';

  // Reddedilen istek anketin değiştiğini gösteriyorsa güncel hali okunur.
  async function fail(messages: string[]) {
    setErrors(messages);
    if (!messages.includes(ALREADY_VOTED) && !messages.includes(POLL_LOCKED)) return;
    const current = await fetchPoll(slug, storedToken());
    if (current !== undefined) setPoll(current);
  }

  async function save(question: string, options: string[]) {
    setErrors([]);
    setBusy(true);
    const result = await savePoll(token(), slug, question, options);
    if (result.ok) {
      setPoll(result.poll);
      setSelected(null);
      setEditing(false);
    } else {
      await fail(result.errors);
    }
    setBusy(false);
  }

  async function remove() {
    setErrors([]);
    setBusy(true);
    const result = await deletePoll(token(), slug);
    if (result.ok) setPoll(null);
    else await fail(result.errors);
    setBusy(false);
  }

  async function vote(event: FormEvent) {
    event.preventDefault();
    if (selected === null) return;
    setErrors([]);
    setBusy(true);
    const result = await votePoll(token(), slug, selected);
    if (result.ok) setPoll(result.poll);
    else await fail(result.errors);
    setBusy(false);
  }

  function openForm() {
    setErrors([]);
    setEditing(true);
  }

  function closeForm() {
    setErrors([]);
    setEditing(false);
  }

  const locked = own && !!poll?.totalVotes;
  // Kilit cümlesi bölümde zaten duruyorsa hata olarak yinelenmez.
  const shownErrors = locked && !editing ? errors.filter((error) => error !== POLL_LOCKED) : errors;

  function content() {
    if (editing) {
      return <PollForm poll={poll ?? null} busy={busy} onSave={save} onCancel={closeForm} />;
    }
    if (!poll) {
      return (
        <button className="btn btn-sm btn-outline-secondary" type="button" onClick={openForm}>
          Anket ekle
        </button>
      );
    }

    const canVote = user !== null && !draft && poll.votedOptionId === null;
    const options = (
      <ul>
        {poll.options.map((option) => (
          <li className="poll-option" key={option.id}>
            {canVote ? (
              <label>
                <input
                  type="radio"
                  name="poll-option"
                  required
                  checked={selected === option.id}
                  onChange={() => setSelected(option.id)}
                />
                <span>{option.text}</span>
              </label>
            ) : (
              <span>{option.text}</span>
            )}
            {option.percent !== null && <strong>%{option.percent}</strong>}
            {poll.votedOptionId === option.id && <em>Senin oyun</em>}
          </li>
        ))}
      </ul>
    );

    return (
      <>
        {canVote ? (
          <form onSubmit={vote}>
            <fieldset>
              <legend className="poll-question">
                <strong>{poll.question}</strong>
              </legend>
              {options}
            </fieldset>
            <div className="poll-actions">
              <button className="btn btn-sm btn-primary" type="submit" disabled={busy}>
                Oy ver
              </button>
            </div>
          </form>
        ) : (
          <>
            <p className="poll-question">
              <strong>{poll.question}</strong>
            </p>
            {options}
          </>
        )}
        {poll.totalVotes !== null && <p>{poll.totalVotes} oy</p>}
        {signedOut && !draft && (
          <p>
            <Link to="/login">Oy vermek için giriş yap</Link>
          </p>
        )}
        {locked && <p>{POLL_LOCKED}</p>}
        {own && user && !locked && (
          <div className="poll-actions">
            <button
              className="btn btn-sm btn-outline-secondary"
              type="button"
              disabled={busy}
              onClick={openForm}
            >
              Anketi düzenle
            </button>
            <button
              className="btn btn-sm btn-outline-danger"
              type="button"
              disabled={busy}
              onClick={remove}
            >
              Anketi kaldır
            </button>
          </div>
        )}
      </>
    );
  }

  return (
    <section className="poll" aria-label="Anket">
      <ErrorMessages errors={shownErrors} />
      {content()}
    </section>
  );
}

type FormProps = {
  // Düzenlenen anket; yeni ankette `null`.
  poll: Poll | null;
  busy: boolean;
  onSave: (question: string, options: string[]) => void;
  onCancel: () => void;
};

function PollForm({ poll, busy, onSave, onCancel }: FormProps) {
  const [question, setQuestion] = useState(poll?.question ?? '');
  const [options, setOptions] = useState(() =>
    (poll?.options.map((option) => option.text) ?? ['', '']).map((text, key) => ({ key, text })),
  );
  // Alan kaldırılınca öteki alanlar yerinde kalsın diye her alanın sabit bir anahtarı vardır.
  const nextKey = useRef(options.length);

  function submit(event: FormEvent) {
    event.preventDefault();
    onSave(
      question,
      options.map((option) => option.text),
    );
  }

  return (
    <form onSubmit={submit}>
      <div className="poll-field">
        <label>
          Soru
          <input
            className="form-control"
            type="text"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
          />
        </label>
      </div>
      {options.map((option, index) => (
        <div className="poll-field" key={option.key}>
          <label>
            Seçenek {index + 1}
            <input
              className="form-control"
              type="text"
              value={option.text}
              onChange={(event) => {
                const text = event.target.value;
                setOptions((current) =>
                  current.map((item) => (item.key === option.key ? { ...item, text } : item)),
                );
              }}
            />
          </label>
          {options.length > MIN_OPTIONS && (
            <button
              className="btn btn-sm btn-outline-danger"
              type="button"
              aria-label={`${index + 1}. seçeneği kaldır`}
              onClick={() =>
                setOptions((current) => current.filter((item) => item.key !== option.key))
              }
            >
              Kaldır
            </button>
          )}
        </div>
      ))}
      <div className="poll-actions">
        {options.length < MAX_OPTIONS && (
          <button
            className="btn btn-sm btn-outline-secondary"
            type="button"
            onClick={() => {
              const key = nextKey.current++;
              setOptions((current) => [...current, { key, text: '' }]);
            }}
          >
            Seçenek ekle
          </button>
        )}
        <button className="btn btn-sm btn-primary" type="submit" disabled={busy}>
          Anketi kaydet
        </button>
        <button className="btn btn-sm btn-outline-secondary" type="button" onClick={onCancel}>
          Vazgeç
        </button>
      </div>
    </form>
  );
}
