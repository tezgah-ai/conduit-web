import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import {
  deleteReadingGoal,
  fetchReadingGoal,
  INVALID_GOAL,
  saveReadingGoal,
  type ReadingGoal,
  type ReadingGoalResult,
} from './api';
import { ErrorMessages } from './ErrorMessages';
import { HISTORY_PATH } from './paths';
import { storedToken } from './session';

function GoalForm({ initial }: { initial: ReadingGoal }) {
  const [current, setCurrent] = useState(initial);
  const [value, setValue] = useState(String(initial.goal ?? ''));
  const [errors, setErrors] = useState<string[]>([]);
  // Bir istek sürerken yenisi başlatılmaz.
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    setErrors([]);
    // Boş alan sayıya çevrilirse 0 olur; istek gönderilmez.
    if (value.trim() === '') {
      setErrors([INVALID_GOAL]);
      return;
    }
    setBusy(true);
    const result = await saveReadingGoal(storedToken() ?? '', Number(value));
    if (result.ok) {
      setCurrent(result);
      setValue(String(result.goal ?? ''));
    } else {
      setErrors(result.errors);
    }
    setBusy(false);
  }

  async function remove() {
    setBusy(true);
    setErrors([]);
    const result = await deleteReadingGoal(storedToken() ?? '');
    if (result.ok) {
      setCurrent((previous) => ({ ...previous, goal: null }));
      setValue('');
    } else {
      setErrors(result.errors);
    }
    setBusy(false);
  }

  const { goal, articlesCount, enabled } = current;

  return (
    <section className="reading-goal">
      <ErrorMessages errors={errors} />
      {/* Aralık dışı değerin mesajını tarayıcı değil sayfa gösterir. */}
      <form noValidate onSubmit={save}>
        <label htmlFor="reading-goal">Haftalık hedef (yazı)</label>
        <input
          id="reading-goal"
          className="form-control"
          type="number"
          min={1}
          max={100}
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
        <button type="submit" className="btn btn-sm btn-primary" disabled={busy}>
          Hedefi Kaydet
        </button>
        {goal !== null && (
          <button
            type="button"
            className="btn btn-sm btn-outline-secondary"
            disabled={busy}
            onClick={remove}
          >
            Hedefi Kaldır
          </button>
        )}
      </form>
      {goal !== null && (
        <>
          <p>{`Bu hafta okunan: ${articlesCount} / ${goal} yazı`}</p>
          {articlesCount >= goal && <p>Hedefe ulaştınız.</p>}
        </>
      )}
      {!enabled && (
        <p>
          Okuma geçmişi kapalı olduğu için yeni okumalar hedefe sayılmıyor.{' '}
          <Link to={HISTORY_PATH}>Okuma geçmişini aç</Link>
        </p>
      )}
    </section>
  );
}

// Hedef özetten ayrı okunur: biri okunamazsa öteki yine görünür.
export function ReadingGoalSection() {
  const [loaded, setLoaded] = useState<ReadingGoalResult | { status: 'loading' }>({
    status: 'loading',
  });

  useEffect(() => {
    let active = true;
    fetchReadingGoal(storedToken() ?? '').then((result) => {
      if (active) setLoaded(result);
    });
    return () => {
      active = false;
    };
  }, []);

  if (loaded.status === 'loading') return null;
  if (loaded.status === 'error') return <p>{loaded.message}</p>;
  return <GoalForm initial={loaded} />;
}
