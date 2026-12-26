import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import {
  createComment,
  deleteComment,
  fetchComments,
  setCommentHidden,
  updateComment,
  type Comment,
  type CommentList,
  type User,
} from './api';
import { formatDate } from './format';
import { storedToken } from './session';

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

const avatar = (image: string | null) => image || '/default-avatar.svg';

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
        aria-label="Edit comment"
        rows={3}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
      />
      <button className="btn btn-sm btn-primary" type="submit" disabled={saving}>
        Save
      </button>{' '}
      <button
        className="btn btn-sm btn-outline-secondary"
        type="button"
        disabled={saving}
        onClick={onCancel}
      >
        Cancel
      </button>
    </form>
  );
}

export function Comments({ slug, articleAuthor, closed, user, signedOut }: Props) {
  const [list, setList] = useState<CommentList | { status: 'loading' }>({ status: 'loading' });
  const [text, setText] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [posting, setPosting] = useState(false);
  // Düzenlemeye açık yorumların id'leri.
  const [editing, setEditing] = useState<number[]>([]);

  useEffect(() => {
    let active = true;
    fetchComments(slug, storedToken()).then((result) => {
      if (active) setList(result);
    });
    return () => {
      active = false;
    };
  }, [slug]);

  // Form, liste gelmeden gösterilmez: geç gelen liste yeni eklenen yorumu ezmesin.
  if (list.status === 'loading') return null;
  const comments = list.status === 'ok' ? list.comments : [];

  const update = (change: (current: Comment[]) => Comment[]) =>
    setList((current) => ({
      status: 'ok',
      comments: change(current.status === 'ok' ? current.comments : []),
    }));

  async function post(event: FormEvent, token: string) {
    event.preventDefault();
    setErrors([]);
    setPosting(true);
    const result = await createComment(token, slug, text);
    if (result.ok) {
      update((current) => [result.comment, ...current]);
      setText('');
    } else {
      setErrors(result.errors);
    }
    setPosting(false);
  }

  async function remove(token: string, id: number) {
    setErrors([]);
    const result = await deleteComment(token, slug, id);
    if (result.ok) {
      update((current) => current.filter((comment) => comment.id !== id));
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
      setErrors(result.errors);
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

  return (
    <div className="row">
      <div className="col-xs-12 col-md-8 offset-md-2">
        {errors.length > 0 && (
          <ul className="error-messages">
            {errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        )}
        {closed && <p>Comments are closed</p>}
        {!closed && user && (
          <form
            className="card comment-form"
            onSubmit={(event) => post(event, storedToken() ?? user.token)}
          >
            <div className="card-block">
              <textarea
                className="form-control"
                placeholder="Write a comment..."
                rows={3}
                value={text}
                onChange={(event) => setText(event.target.value)}
              />
            </div>
            <div className="card-footer">
              <img src={avatar(user.image)} className="comment-author-img" alt="" />
              <button className="btn btn-sm btn-primary" type="submit" disabled={posting}>
                Post Comment
              </button>
            </div>
          </form>
        )}
        {!closed && signedOut && (
          <p>
            <Link to="/login">Sign in</Link> or <Link to="/register">sign up</Link> to add comments
            on this article.
          </p>
        )}
        {list.status === 'error' && <p>{list.message}</p>}
        {comments.map((comment) => {
          const { author } = comment;
          const profilePath = `/profile/${encodeURIComponent(author.username)}`;
          return (
            <div className="card" key={comment.id}>
              {user?.username === author.username && editing.includes(comment.id) ? (
                <CommentEditor
                  initialText={comment.body}
                  onSave={(body) => save(storedToken() ?? user.token, comment.id, body)}
                  onCancel={() => cancel(comment.id)}
                />
              ) : (
                <div className="card-block">
                  <p className="card-text">{comment.body}</p>
                </div>
              )}
              <div className="card-footer">
                <Link to={profilePath} className="comment-author">
                  <img src={avatar(author.image)} className="comment-author-img" alt="" />
                </Link>{' '}
                <Link to={profilePath} className="comment-author">
                  {author.username}
                </Link>
                <span className="date-posted">{formatDate(comment.createdAt)}</span>
                {comment.editedAt && <span className="date-posted">Edited</span>}
                {comment.hidden && <span className="tag-default tag-pill">Hidden</span>}
                {user?.username === articleAuthor && (
                  <button
                    className="btn btn-sm btn-outline-secondary"
                    type="button"
                    onClick={() => moderate(storedToken() ?? user.token, comment.id, !comment.hidden)}
                  >
                    {comment.hidden ? 'Unhide' : 'Hide'}
                  </button>
                )}
                {user?.username === author.username && !editing.includes(comment.id) && (
                  <button
                    className="btn btn-sm btn-outline-secondary"
                    type="button"
                    onClick={() => setEditing((current) => [...current, comment.id])}
                  >
                    Edit
                  </button>
                )}
                {(user?.username === author.username || user?.username === articleAuthor) && (
                  <span className="mod-options">
                    {/* İkon fontu yüklenmediği için simgenin görünür bir karakteri vardır. */}
                    <i
                      className="ion-trash-a"
                      role="button"
                      tabIndex={0}
                      aria-label="Delete comment"
                      onClick={() => remove(storedToken() ?? user.token, comment.id)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') remove(storedToken() ?? user.token, comment.id);
                      }}
                    >
                      🗑
                    </i>
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
