import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import {
  COMMENT_TOO_LONG,
  createComment,
  createReply,
  deleteComment,
  dismissCommentReports,
  fetchCommentReports,
  fetchComments,
  reportComment,
  setCommentHidden,
  setCommentLiked,
  setCommentPicked,
  updateComment,
  type Comment,
  type CommentList,
  type CommentReports,
  type ReportReason,
  type User,
} from './api';
import { avatarSrc } from './avatar';
import { ReportControl, ReportSummary } from './CommentReport';
import { CommentText } from './CommentText';
import { formatDate } from './format';
import { HeartIcon } from './Icons';
import { storedToken } from './session';
import { holdInView } from './useSectionTarget';

type Props = {
  slug: string;
  // Makalenin yazarı yorumları gizleyip yeniden açabilir ve silebilir.
  articleAuthor: string;
  // Kapalı makalede yorum formu ve giriş linkleri yerine bilgi metni gösterilir.
  closed: boolean;
  user: User | null;
  // Oturum henüz yüklenirken ya da alınamadığında ne form ne de giriş linkleri gösterilir.
  signedOut: boolean;
};

type EditorProps = {
  initialText: string;
  // Kayıt başarılıysa düzenleyiciyi üst bileşen kapatır.
  onSave: (text: string) => Promise<void>;
  onCancel: () => void;
};

function CommentEditor({ initialText, onSave, onCancel }: EditorProps) {
  const [draft, setDraft] = useState(initialText);
  const [saving, setSaving] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    await onSave(draft);
    setSaving(false);
  }

  return (
    <form className="card-block" onSubmit={save}>
      <textarea
        className="form-control"
        aria-label="Yorumu düzenle"
        rows={3}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
      />
      <div className="btn-row">
        <button className="btn btn-sm btn-primary" type="submit" disabled={saving}>
          Kaydet
        </button>
        <button
          className="btn btn-sm btn-outline-secondary"
          type="button"
          disabled={saving}
          onClick={onCancel}
        >
          Vazgeç
        </button>
      </div>
    </form>
  );
}

type ReplyFormProps = {
  // Cevap kaydedilirse formu üst bileşen kapatır; reddedilirse metin korunur.
  onSend: (text: string) => Promise<void>;
  onCancel: () => void;
};

function ReplyForm({ onSend, onCancel }: ReplyFormProps) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  async function send(event: FormEvent) {
    event.preventDefault();
    setSending(true);
    await onSend(draft);
    setSending(false);
  }

  return (
    <form className="reply-form" onSubmit={send}>
      <textarea
        className="form-control"
        placeholder="Cevap yazın..."
        rows={3}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
      />
      <div className="btn-row">
        <button className="btn btn-sm btn-primary" type="submit" disabled={sending}>
          Cevabı Gönder
        </button>
        <button
          className="btn btn-sm btn-outline-secondary"
          type="button"
          disabled={sending}
          onClick={onCancel}
        >
          Vazgeç
        </button>
      </div>
    </form>
  );
}

type LikeButtonProps = {
  slug: string;
  comment: Comment;
  onChange: (comment: Comment) => void;
  onErrors: (errors: string[]) => void;
};

function LikeButton({ slug, comment, onChange, onErrors }: LikeButtonProps) {
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);

  async function toggle() {
    const token = storedToken();
    if (!token) {
      navigate('/login');
      return;
    }
    onErrors([]);
    setPending(true);
    const result = await setCommentLiked(token, slug, comment.id, !comment.liked);
    if (result.ok) {
      onChange(result.comment);
    } else {
      onErrors(result.errors);
    }
    setPending(false);
  }

  const action = comment.liked ? 'Yorum beğenisini geri al' : 'Yorumu beğen';

  return (
    <button
      className={`btn btn-sm ${comment.liked ? 'btn-primary' : 'btn-outline-primary'} comment-like`}
      type="button"
      disabled={pending}
      aria-label={`${action} (${comment.likesCount})`}
      onClick={toggle}
    >
      <HeartIcon filled={comment.liked} /> {comment.likesCount}
    </button>
  );
}

// Üst yorumu listede olmayan (silinmiş ya da görünmeyen) cevap üst düzeyde gösterilir.
function topLevel(comments: Comment[]) {
  const listed = new Set(comments.map((comment) => comment.id));
  return comments.filter((comment) => comment.parentId == null || !listed.has(comment.parentId));
}

// Üste alınacak yorum: gizli olmayan üst düzey yorumlardan en çok beğenileni. Liste en yeniden
// eskiye geldiği için eşitlikte en yenisi seçilir.
function mostLikedId(comments: Comment[]) {
  let best: Comment | null = null;
  for (const comment of topLevel(comments)) {
    if (!comment.hidden && comment.likesCount > (best?.likesCount ?? 0)) best = comment;
  }
  return best?.id ?? null;
}

export function Comments({ slug, articleAuthor, closed, user, signedOut }: Props) {
  const [list, setList] = useState<CommentList | { status: 'loading' }>({ status: 'loading' });
  // Sayfa açılışında seçilir; sonraki beğeni ve gizlemeler sırayı değiştirmez.
  const [topId, setTopId] = useState<number | null>(null);
  const [text, setText] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [posting, setPosting] = useState(false);
  // Düzenlemeye açık yorumların id'leri.
  const [editing, setEditing] = useState<number[]>([]);
  // Cevap formu açık olan yorumların id'leri.
  const [replying, setReplying] = useState<number[]>([]);
  // Açık şikâyetler; yalnızca makalenin yazarı için yüklenir.
  const [reports, setReports] = useState<CommentReports[]>([]);
  const isArticleAuthor = user?.username === articleAuthor;
  const errorList = useRef<HTMLUListElement>(null);
  // Metin uzun diye reddedildiyse hata listesi görünüm alanına getirilir.
  const revealErrors = useRef(false);

  useEffect(() => {
    if (!revealErrors.current || errors.length === 0) return;
    revealErrors.current = false;
    errorList.current?.scrollIntoView?.({ block: 'center' });
  }, [errors]);

  useEffect(() => {
    let active = true;
    fetchComments(slug, storedToken()).then((result) => {
      if (!active) return;
      setList(result);
      setTopId(result.status === 'ok' ? mostLikedId(result.comments) : null);
    });
    return () => {
      active = false;
    };
  }, [slug]);

  // Liste alınamazsa yorumlar şikâyet satırı olmadan gösterilir.
  useEffect(() => {
    const token = storedToken();
    if (!isArticleAuthor || !token) return;
    let active = true;
    fetchCommentReports(slug, token).then((result) => {
      if (active && result.ok) setReports(result.reports);
    });
    return () => {
      active = false;
      setReports([]);
    };
  }, [slug, isArticleAuthor]);

  // `#yorum_<id>` adresindeki yorum liste gelince görünüme getirilir ve işaretlenir.
  const { hash } = useLocation();
  const targetId = Number(/^#yorum_(\d+)$/.exec(hash)?.[1] ?? NaN);
  const targetCard = useRef<HTMLDivElement>(null);
  const loaded = list.status === 'ok';

  useEffect(() => {
    const card = targetCard.current;
    if (!loaded || !card) return;
    return holdInView(card, document);
  }, [loaded, targetId]);

  // Form, liste gelmeden gösterilmez: geç gelen liste yeni eklenen yorumu ezmesin.
  if (list.status === 'loading') return null;
  const comments = list.status === 'ok' ? list.comments : [];

  const update = (change: (current: Comment[]) => Comment[]) =>
    setList((current) => ({
      status: 'ok',
      comments: change(current.status === 'ok' ? current.comments : []),
    }));

  // Yorum, cevap ve düzenleme formlarının hataları. Liste bölümün en üstündedir; alttaki bir
  // formdan bakınca ekran dışında kalabilir.
  function showFormErrors(messages: string[]) {
    revealErrors.current = messages.includes(COMMENT_TOO_LONG);
    setErrors(messages);
  }

  async function post(event: FormEvent, token: string) {
    event.preventDefault();
    setErrors([]);
    setPosting(true);
    const result = await createComment(token, slug, text);
    if (result.ok) {
      update((current) => [result.comment, ...current]);
      setText('');
    } else {
      showFormErrors(result.errors);
    }
    setPosting(false);
  }

  async function remove(token: string, id: number) {
    setErrors([]);
    const result = await deleteComment(token, slug, id);
    if (result.ok) {
      // Silinen yorumun cevapları kalır ve API'deki gibi üst yorumsuz olur.
      update((current) =>
        current
          .filter((comment) => comment.id !== id)
          .map((comment) => (comment.parentId === id ? { ...comment, parentId: null } : comment)),
      );
    } else {
      setErrors(result.errors);
    }
  }

  const closeEditor = (id: number) =>
    setEditing((current) => current.filter((item) => item !== id));

  async function save(token: string, id: number, body: string) {
    setErrors([]);
    const result = await updateComment(token, slug, id, body);
    if (result.ok) {
      update((current) => current.map((comment) => (comment.id === id ? result.comment : comment)));
      closeEditor(id);
    } else {
      showFormErrors(result.errors);
    }
  }

  function cancel(id: number) {
    setErrors([]);
    closeEditor(id);
  }

  async function moderate(token: string, id: number, hidden: boolean) {
    setErrors([]);
    const result = await setCommentHidden(token, slug, id, hidden);
    if (result.ok) {
      update((current) => current.map((comment) => (comment.id === id ? result.comment : comment)));
    } else {
      setErrors(result.errors);
    }
  }

  async function pick(token: string, id: number, picked: boolean) {
    setErrors([]);
    const result = await setCommentPicked(token, slug, id, picked);
    if (result.ok) {
      // Makalede tek seçim vardır: yeni seçim öncekini kaldırır.
      update((current) =>
        current.map((comment) => {
          if (comment.id === id) return result.comment;
          return picked ? { ...comment, picked: false } : comment;
        }),
      );
    } else {
      setErrors(result.errors);
    }
  }

  const replace = (changed: Comment) =>
    update((current) => current.map((comment) => (comment.id === changed.id ? changed : comment)));

  const openReply = (id: number) =>
    setReplying((current) => (current.includes(id) ? current : [...current, id]));

  const closeReply = (id: number) =>
    setReplying((current) => current.filter((item) => item !== id));

  async function reply(token: string, parentId: number, body: string) {
    setErrors([]);
    const result = await createReply(token, slug, parentId, body);
    if (result.ok) {
      // Liste en yeniden eskiye sıralı kalır.
      update((current) => [result.comment, ...current]);
      closeReply(parentId);
    } else {
      showFormErrors(result.errors);
    }
  }

  function cancelReply(id: number) {
    setErrors([]);
    closeReply(id);
  }

  async function report(token: string, id: number, reason: ReportReason) {
    setErrors([]);
    const result = await reportComment(token, slug, id, reason);
    if (result.ok) {
      update((current) =>
        current.map((comment) => (comment.id === id ? { ...comment, reported: true } : comment)),
      );
    } else {
      setErrors(result.errors);
    }
  }

  async function dismiss(token: string, id: number) {
    setErrors([]);
    const result = await dismissCommentReports(token, slug, id);
    if (result.ok) {
      setReports((current) => current.filter((item) => item.commentId !== id));
    } else {
      setErrors(result.errors);
    }
  }

  function renderCard(comment: Comment, nested: boolean) {
    const { author } = comment;
    const profilePath = `/profile/${encodeURIComponent(author.username)}`;
    const openReports = isArticleAuthor
      ? reports.find((item) => item.commentId === comment.id)
      : undefined;
    return (
      <div
        className={['card', nested && 'comment-reply', comment.id === targetId && 'comment-target']
          .filter(Boolean)
          .join(' ')}
        ref={comment.id === targetId ? targetCard : undefined}
        key={comment.id}
      >
        {user?.username === author.username && editing.includes(comment.id) ? (
          <CommentEditor
            initialText={comment.body}
            onSave={(body) => save(storedToken() ?? user.token, comment.id, body)}
            onCancel={() => cancel(comment.id)}
          />
        ) : (
          <div className="card-block">
            <CommentText source={comment.body} />
          </div>
        )}
        <div className="card-footer">
          <Link to={profilePath} className="comment-author">
            <img src={avatarSrc(author)} className="comment-author-img" alt="" />
          </Link>{' '}
          <Link to={profilePath} className="comment-author">
            {author.username}
          </Link>
          <span className="date-posted">{formatDate(comment.createdAt)}</span>
          {comment.editedAt && <span className="date-posted">Düzenlendi</span>}
          {comment.hidden && <span className="tag-default tag-pill">Gizli</span>}
          {comment.picked && <span className="tag-default tag-pill">Yazarın seçimi</span>}
          {user && user.username === author.username
            ? comment.likesCount > 0 && (
                <>
                  {/* Ekran okuyucu için etiket; öğenin metni yalnızca sayıdır. */}
                  <span className="visually-hidden">Beğeni sayısı:</span>
                  <span className="comment-like-count">
                    <HeartIcon filled={false} /> {comment.likesCount}
                  </span>
                </>
              )
            : // Oturum yüklenirken yorumun kullanıcıya ait olup olmadığı bilinmez.
              (user || signedOut) && (
                <LikeButton slug={slug} comment={comment} onChange={replace} onErrors={setErrors} />
              )}
          {/* Üst yorumu görünmeyen cevap da cevaptır; ona cevap yazılamaz. */}
          {!closed && user && comment.parentId == null && (
            <button
              className="btn btn-sm btn-outline-secondary"
              type="button"
              onClick={() => openReply(comment.id)}
            >
              Cevapla
            </button>
          )}
          {user?.username === articleAuthor && (
            <button
              className="btn btn-sm btn-outline-secondary"
              type="button"
              onClick={() => moderate(storedToken() ?? user.token, comment.id, !comment.hidden)}
            >
              {comment.hidden ? 'Göster' : 'Gizle'}
            </button>
          )}
          {/* Yalnızca gizli olmayan üst düzey yorum öne çıkarılabilir. */}
          {isArticleAuthor && comment.parentId == null && !comment.hidden && (
            <button
              className="btn btn-sm btn-outline-secondary"
              type="button"
              onClick={() => pick(storedToken() ?? user.token, comment.id, !comment.picked)}
            >
              {comment.picked ? 'Seçimi kaldır' : 'Öne çıkar'}
            </button>
          )}
          {user?.username === author.username && !editing.includes(comment.id) && (
            <button
              className="btn btn-sm btn-outline-secondary"
              type="button"
              onClick={() => setEditing((current) => [...current, comment.id])}
            >
              Düzenle
            </button>
          )}
          {(user?.username === author.username || user?.username === articleAuthor) && (
            <span className="mod-options">
              {/* İkon fontu yüklenmediği için simgenin görünür bir karakteri vardır. */}
              <i
                className="ion-trash-a"
                role="button"
                tabIndex={0}
                aria-label="Yorumu sil"
                onClick={() => remove(storedToken() ?? user.token, comment.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') remove(storedToken() ?? user.token, comment.id);
                }}
              >
                🗑
              </i>
            </span>
          )}
          {/* Yorumun sahibi ve makalenin yazarı şikâyet edemez. */}
          {user && !isArticleAuthor && user.username !== author.username && (
            <ReportControl
              commentId={comment.id}
              reported={comment.reported === true}
              onSend={(reason) => report(storedToken() ?? user.token, comment.id, reason)}
            />
          )}
          {user && openReports && (
            <ReportSummary
              reasons={openReports.reasons}
              onDismiss={() => dismiss(storedToken() ?? user.token, comment.id)}
            />
          )}
        </div>
      </div>
    );
  }

  // Başta yazarın seçimi, hemen altında en çok beğenilen durur; sıralama kararlı olduğu için
  // kalanların sırası korunur.
  const rank = (comment: Comment) => (comment.picked ? 2 : comment.id === topId ? 1 : 0);
  const thread = topLevel(comments)
    .sort((a, b) => rank(b) - rank(a))
    .flatMap((comment) => [
      renderCard(comment, false),
      // Cevaplar eskiden yeniye gösterilir.
      ...comments
        .filter((item) => item.parentId === comment.id)
        .reverse()
        .map((item) => renderCard(item, true)),
      !closed && user && replying.includes(comment.id) && (
        <ReplyForm
          key={`reply-${comment.id}`}
          onSend={(body) => reply(storedToken() ?? user.token, comment.id, body)}
          onCancel={() => cancelReply(comment.id)}
        />
      ),
    ]);

  return (
    <div className="row">
      <div className="col-xs-12 col-md-8 offset-md-2">
        {errors.length > 0 && (
          <ul className="error-messages" ref={errorList}>
            {errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        )}
        {closed && <p>Yorumlar kapalı</p>}
        {!closed && user && (
          <form
            className="card comment-form"
            onSubmit={(event) => post(event, storedToken() ?? user.token)}
          >
            <div className="card-block">
              <textarea
                className="form-control"
                placeholder="Yorum yazın..."
                rows={3}
                value={text}
                onChange={(event) => setText(event.target.value)}
              />
            </div>
            <div className="card-footer">
              <img src={avatarSrc(user)} className="comment-author-img" alt="" />
              <button className="btn btn-sm btn-primary" type="submit" disabled={posting}>
                Yorum Gönder
              </button>
            </div>
          </form>
        )}
        {!closed && signedOut && (
          <p>
            Yorum eklemek için <Link to="/login">giriş yapın</Link> ya da{' '}
            <Link to="/register">kayıt olun</Link>.
          </p>
        )}
        {list.status === 'error' && <p>{list.message}</p>}
        {thread}
      </div>
    </div>
  );
}
