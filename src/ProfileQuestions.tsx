import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import {
  answerQuestion,
  createQuestion,
  deleteQuestion,
  fetchAnsweredQuestions,
  fetchPendingQuestions,
  type Question,
  type QuestionList,
} from './api';
import { storedToken } from './session';

// Cevaplanan sorulardan önce bu kadarı gösterilir.
const FIRST_ANSWERS = 3;
const LOAD_FAILED = 'Sorular yüklenemedi';

function Errors({ errors }: { errors: string[] }) {
  if (errors.length === 0) return null;
  return (
    <ul className="error-messages">
      {errors.map((error) => (
        <li key={error}>{error}</li>
      ))}
    </ul>
  );
}

// Başkasının profilindeki soru butonu ve formu.
export function AskQuestion({ author, token }: { author: string; token: string }) {
  const [state, setState] = useState<'closed' | 'open' | 'sent'>('closed');
  const [text, setText] = useState('');
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  async function send(event: FormEvent) {
    event.preventDefault();
    setErrors([]);
    setPending(true);
    const result = await createQuestion(storedToken() ?? token, author, text);
    if (result.ok) setState('sent');
    else setErrors(result.errors);
    setPending(false);
  }

  return (
    <div className="ask-question">
      {state === 'closed' && (
        <button
          className="btn btn-sm btn-outline-secondary"
          type="button"
          onClick={() => setState('open')}
        >
          Soru sor
        </button>
      )}
      {state === 'open' && (
        <>
          <Errors errors={errors} />
          <form noValidate onSubmit={send}>
            <textarea
              className="form-control"
              name="question"
              aria-label="Soru"
              rows={3}
              value={text}
              readOnly={pending}
              onChange={(event) => setText(event.target.value)}
            />
            <p>Cevaplanırsa sorunuz kullanıcı adınızla birlikte bu profilde görünür.</p>
            <button className="btn btn-sm btn-primary" type="submit" disabled={pending}>
              Soruyu Gönder
            </button>
          </form>
        </>
      )}
      {state === 'sent' && <p role="status">Sorunuz gönderildi</p>}
    </div>
  );
}

type List = { items: Question[]; total: number };

const EMPTY: List = { items: [], total: 0 };

// Gelen sayfayı listeye ekler; araya yeni soru girince kayan kayıtlar yinelenmez.
function append(list: List, page: QuestionList): List {
  const known = new Set(list.items.map((item) => item.id));
  const items = [...list.items, ...page.questions.filter((item) => !known.has(item.id))];
  return { items, total: page.questionsCount };
}

function without(list: List, id: number): List {
  const items = list.items.filter((item) => item.id !== id);
  return items.length === list.items.length ? list : { items, total: list.total - 1 };
}

function Asker({ question }: { question: Question }) {
  const { username } = question.asker;
  return (
    <p className="question-asker">
      <Link to={`/profile/${encodeURIComponent(username)}`}>{username}</Link>
    </p>
  );
}

type PendingProps = {
  question: Question;
  token: string;
  onAnswered: (question: Question) => void;
  onDeleted: (id: number) => void;
};

function PendingQuestion({ question, token, onAnswered, onDeleted }: PendingProps) {
  const [answer, setAnswer] = useState('');
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setErrors([]);
    setPending(true);
    const result = await answerQuestion(storedToken() ?? token, question.id, answer);
    if (result.ok) {
      // Sunucu cevabı kırpılmış olarak kaydeder.
      onAnswered({ ...question, answer: answer.trim(), answeredAt: new Date().toISOString() });
    } else {
      setErrors(result.errors);
      setPending(false);
    }
  }

  async function remove() {
    setErrors([]);
    setPending(true);
    const result = await deleteQuestion(storedToken() ?? token, question.id);
    if (result.ok) {
      onDeleted(question.id);
    } else {
      setErrors(result.errors);
      setPending(false);
    }
  }

  return (
    <div className="pending-question">
      <Asker question={question} />
      <p className="question-body">{question.body}</p>
      <Errors errors={errors} />
      <form noValidate onSubmit={submit}>
        <textarea
          className="form-control"
          name="answer"
          aria-label="Cevap"
          rows={3}
          value={answer}
          readOnly={pending}
          onChange={(event) => setAnswer(event.target.value)}
        />
        <button className="btn btn-sm btn-primary" type="submit" disabled={pending}>
          Cevapla
        </button>{' '}
        <button
          className="btn btn-sm btn-outline-secondary"
          type="button"
          disabled={pending}
          onClick={remove}
        >
          Soruyu Sil
        </button>
      </form>
    </div>
  );
}

type AnsweredProps = {
  question: Question;
  // Yalnızca yazara verilir: silme butonu onunla açılır.
  ownToken: string | undefined;
  onDeleted: (id: number) => void;
};

function AnsweredQuestion({ question, ownToken, onDeleted }: AnsweredProps) {
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  async function remove(token: string) {
    setErrors([]);
    setPending(true);
    const result = await deleteQuestion(storedToken() ?? token, question.id);
    if (result.ok) {
      onDeleted(question.id);
    } else {
      setErrors(result.errors);
      setPending(false);
    }
  }

  return (
    <div className="answered-question">
      <Asker question={question} />
      <p className="question-body">{question.body}</p>
      <p className="question-answer">{question.answer}</p>
      <Errors errors={errors} />
      {ownToken && (
        <button
          className="btn btn-sm btn-outline-secondary"
          type="button"
          disabled={pending}
          onClick={() => remove(ownToken)}
        >
          Soruyu Sil
        </button>
      )}
    </div>
  );
}

type Props = {
  author: string;
  // Yalnızca kendi profilinde verilir: bekleyen sorular onunla okunur.
  ownToken: string | undefined;
  // Cevaplanan sorular yalnızca `Makaleler` sekmesinde gösterilir.
  showAnswered: boolean;
};

// Kendi profilindeki bekleyen sorular ve profildeki cevaplanmış sorular. İkisi birlikte tutulur:
// cevaplanan soru sayfa yenilenmeden alttaki listeye geçer.
export function ProfileQuestions({ author, ownToken, showAnswered }: Props) {
  const [waiting, setWaiting] = useState<List>(EMPTY);
  const [answered, setAnswered] = useState<List>(EMPTY);
  const [expanded, setExpanded] = useState(false);
  const [loadingWaiting, setLoadingWaiting] = useState(false);
  const [loadingAnswered, setLoadingAnswered] = useState(false);
  const [waitingErrors, setWaitingErrors] = useState<string[]>([]);
  const [answeredErrors, setAnsweredErrors] = useState<string[]>([]);

  useEffect(() => {
    if (!ownToken) return;
    let active = true;
    fetchPendingQuestions(storedToken() ?? ownToken, 0).then((page) => {
      if (active && page) setWaiting({ items: page.questions, total: page.questionsCount });
    });
    return () => {
      active = false;
    };
  }, [ownToken]);

  useEffect(() => {
    if (!showAnswered) return;
    let active = true;
    fetchAnsweredQuestions(author, 0).then((page) => {
      if (!active || !page) return;
      // Liste beklenirken cevaplanan soru listenin başında kalır.
      setAnswered((current) => {
        const fetched = new Set(page.questions.map((item) => item.id));
        const items = [...current.items.filter((item) => !fetched.has(item.id)), ...page.questions];
        return { items, total: Math.max(page.questionsCount, items.length) };
      });
    });
    return () => {
      active = false;
    };
  }, [author, showAnswered]);

  // Kalan bekleyen soruların tümünü sayfa sayfa yükler.
  async function loadWaiting(token: string) {
    setWaitingErrors([]);
    setLoadingWaiting(true);
    let offset = waiting.items.length;
    let total = waiting.total;
    while (offset < total) {
      const page = await fetchPendingQuestions(storedToken() ?? token, offset);
      if (!page) {
        setWaitingErrors([LOAD_FAILED]);
        break;
      }
      setWaiting((current) => append(current, page));
      if (page.questions.length === 0) break;
      offset += page.questions.length;
      total = page.questionsCount;
    }
    setLoadingWaiting(false);
  }

  async function showMore() {
    setAnsweredErrors([]);
    setExpanded(true);
    if (answered.items.length >= answered.total) return;
    setLoadingAnswered(true);
    const page = await fetchAnsweredQuestions(author, answered.items.length);
    if (page) setAnswered((current) => append(current, page));
    else setAnsweredErrors([LOAD_FAILED]);
    setLoadingAnswered(false);
  }

  function moveToAnswered(question: Question) {
    setWaiting((current) => without(current, question.id));
    setAnswered((current) => ({
      items: [question, ...current.items.filter((item) => item.id !== question.id)],
      total: current.total + 1,
    }));
  }

  const visible = expanded ? answered.items : answered.items.slice(0, FIRST_ANSWERS);

  return (
    <>
      {ownToken && waiting.total > 0 && (
        <section className="profile-questions">
          <h2>Bekleyen sorular</h2>
          {waiting.items.map((question) => (
            <PendingQuestion
              key={question.id}
              question={question}
              token={ownToken}
              onAnswered={moveToAnswered}
              onDeleted={(id) => setWaiting((current) => without(current, id))}
            />
          ))}
          <Errors errors={waitingErrors} />
          {waiting.items.length < waiting.total && (
            <button
              className="btn btn-sm btn-outline-secondary"
              type="button"
              disabled={loadingWaiting}
              onClick={() => loadWaiting(ownToken)}
            >
              Kalan soruları yükle
            </button>
          )}
        </section>
      )}
      {showAnswered && answered.total > 0 && (
        <section className="profile-questions">
          <h2>Sorular ve cevaplar</h2>
          {visible.map((question) => (
            <AnsweredQuestion
              key={question.id}
              question={question}
              ownToken={ownToken}
              onDeleted={(id) => setAnswered((current) => without(current, id))}
            />
          ))}
          <Errors errors={answeredErrors} />
          {(visible.length < answered.items.length || answered.items.length < answered.total) && (
            <button
              className="btn btn-sm btn-outline-secondary"
              type="button"
              disabled={loadingAnswered}
              onClick={showMore}
            >
              Daha fazla soru göster
            </button>
          )}
        </section>
      )}
    </>
  );
}
