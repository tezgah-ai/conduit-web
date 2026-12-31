import { startTransition, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import {
  deleteUser,
  fetchExport,
  putUser,
  type NotificationPreferences,
  type User,
} from './api';
import { DeletedArticles } from './DeletedArticles';
import { removeAccountDrafts } from './editorDrafts';
import { filledLinks, LinksField } from './LinksField';
import { MutedAuthors } from './MutedAuthors';
import { MutedTags } from './MutedTags';
import { NotificationSettings } from './NotificationSettings';
import { OpmlDownload } from './OpmlDownload';
import { saveFile } from './saveFile';
import { storedToken } from './session';

type Props = {
  user: User;
  onUpdate: (user: User, requestToken: string) => void;
  onPreferencesSaved: (changes: Partial<NotificationPreferences>, requestToken: string) => void;
  onSignOut: () => void;
};

const formValues = (user: User) => ({
  image: user.image ?? '',
  username: user.username,
  bio: user.bio ?? '',
  email: user.email,
  password: '',
  hideCovers: Boolean(user.hideCovers),
  acceptsQuestions: user.acceptsQuestions !== false,
  // Formun açıldığı andaki seçim.
  savedAcceptsQuestions: user.acceptsQuestions !== false,
  links: user.links ?? [],
  // Formun açıldığı andaki liste; kullanıcının listeyi değiştirip değiştirmediğine bununla bakılır.
  savedLinks: user.links ?? [],
});

// Başlık ve açıklaması geniş ekranda içeriğin solunda, dar ekranda üstünde durur.
function Section(props: { title: string; description: string; children: ReactNode }) {
  return (
    <section className="settings-section">
      <div>
        <h2>{props.title}</h2>
        <p>{props.description}</p>
      </div>
      <div>{props.children}</div>
    </section>
  );
}

export function SettingsPage({ user, onUpdate, onPreferencesSaved, onSignOut }: Props) {
  const navigate = useNavigate();
  const [values, setValues] = useState(() => formValues(user));
  const [errors, setErrors] = useState<string[]>([]);
  const [currentPassword, setCurrentPassword] = useState('');
  const [deleteErrors, setDeleteErrors] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);
  const [exportErrors, setExportErrors] = useState<string[]>([]);
  const [exporting, setExporting] = useState(false);
  const errorList = useRef<HTMLUListElement>(null);

  // Buton formun altındadır: reddedilen kayıtta hata listesi görünüm alanına getirilir. Her deneme
  // yeni bir dizi verdiği için aynı hata yinelense de yeniden kaydırılır.
  useEffect(() => {
    if (errors.length === 0) return;
    errorList.current?.scrollIntoView?.({ block: 'center' });
  }, [errors]);

  const change = (field: keyof typeof values) => (event: { target: { value: string } }) => {
    const { value } = event.target;
    setValues((current) => ({ ...current, [field]: value }));
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    setErrors([]);
    const token = storedToken() ?? user.token;
    const {
      password,
      hideCovers,
      acceptsQuestions,
      savedAcceptsQuestions,
      links,
      savedLinks,
      ...fields
    } = values;
    const filled = filledLinks(links);
    // Boş şifre "değiştirme" demektir; API'ye gönderilmez. Kapak ve soru tercihleri ile adresler
    // yalnızca değiştirildiyse gönderilir: eski açılmış form başka cihazdaki seçimi ezmez.
    const result = await putUser(token, {
      ...fields,
      ...(password ? { password } : {}),
      ...(hideCovers !== Boolean(user.hideCovers) ? { hideCovers } : {}),
      ...(acceptsQuestions !== savedAcceptsQuestions ? { acceptsQuestions } : {}),
      ...(JSON.stringify(filled) !== JSON.stringify(savedLinks) ? { links: filled } : {}),
    });
    if (result.ok) {
      onUpdate(result.user, token);
      setValues(formValues(result.user));
    } else {
      setErrors(result.errors);
    }
  }

  async function downloadData() {
    setExportErrors([]);
    setExporting(true);
    const result = await fetchExport(storedToken() ?? user.token);
    if (result.ok) saveFile(result.file, 'conduit-verilerim.json');
    else setExportErrors(result.errors);
    setExporting(false);
  }

  async function deleteAccount(event: FormEvent) {
    event.preventDefault();
    setDeleteErrors([]);
    setDeleting(true);
    const token = storedToken() ?? user.token;
    const result = await deleteUser(token, currentPassword);
    if (!result.ok) {
      setDeleteErrors(result.errors);
      setDeleting(false);
      return;
    }
    removeAccountDrafts(token);
    // İstek sürerken başka bir oturum açıldıysa o oturum kapatılmaz.
    if ((storedToken() ?? token) === token) logout();
  }

  function logout() {
    // İki güncelleme birlikte işlenmeli; yoksa oturumsuz kalan /settings sayfası /login'e yönlendirir.
    startTransition(() => {
      onSignOut();
      navigate('/');
    });
  }

  return (
    <div className="settings-page">
      <div className="container page">
        <div className="row">
          <div className="col-md-10 offset-md-1 col-xs-12">
            <h1>Ayarlarınız</h1>
            <Section title="Profil" description="Makalelerinizde ve yorumlarınızda görünür.">
              {errors.length > 0 && (
                <ul className="error-messages" ref={errorList}>
                  {errors.map((error) => (
                    <li key={error}>{error}</li>
                  ))}
                </ul>
              )}
              {/* Doğrulama API'ye aittir; tarayıcı gönderimi engellemez. */}
              <form noValidate onSubmit={submit}>
                <fieldset className="form-group">
                  <input
                    className="form-control"
                    name="image"
                    type="text"
                    placeholder="Profil resmi adresi (URL)"
                    value={values.image}
                    onChange={change('image')}
                  />
                </fieldset>
                <fieldset className="form-group">
                  <input
                    className="form-control"
                    name="username"
                    type="text"
                    placeholder="Kullanıcı adı"
                    value={values.username}
                    onChange={change('username')}
                  />
                </fieldset>
                <fieldset className="form-group">
                  <textarea
                    className="form-control"
                    name="bio"
                    rows={8}
                    placeholder="Kısaca kendinizden bahsedin"
                    value={values.bio}
                    onChange={change('bio')}
                  />
                </fieldset>
                <fieldset className="form-group">
                  <input
                    className="form-control"
                    name="email"
                    type="text"
                    placeholder="E-posta"
                    value={values.email}
                    onChange={change('email')}
                  />
                </fieldset>
                <fieldset className="form-group">
                  <input
                    className="form-control"
                    name="password"
                    type="password"
                    placeholder="Yeni şifre"
                    value={values.password}
                    onChange={change('password')}
                  />
                </fieldset>
                <fieldset className="form-group">
                  <label className="settings-check">
                    <input
                      name="hideCovers"
                      type="checkbox"
                      checked={values.hideCovers}
                      onChange={(event) => {
                        const { checked } = event.target;
                        setValues((current) => ({ ...current, hideCovers: checked }));
                      }}
                    />
                    Kapakları gizle
                  </label>
                </fieldset>
                <fieldset className="form-group">
                  <label className="settings-check">
                    <input
                      name="acceptsQuestions"
                      type="checkbox"
                      checked={values.acceptsQuestions}
                      onChange={(event) => {
                        const { checked } = event.target;
                        setValues((current) => ({ ...current, acceptsQuestions: checked }));
                      }}
                    />
                    Okurlardan soru al
                  </label>
                </fieldset>
                <LinksField
                  links={values.links}
                  onChange={(links) => setValues((current) => ({ ...current, links }))}
                />
                <button className="btn btn-lg btn-primary" type="submit">
                  Ayarları Kaydet
                </button>
              </form>
            </Section>
            <Section title="Bildirimler" description="Kapattığınız türden yeni bildirim gelmez.">
              <NotificationSettings user={user} onSaved={onPreferencesSaved} />
            </Section>
            <Section
              title="Susturulan etiketler"
              description="Bu etiketli yazılar ana sayfada ve akışınızda görünmez."
            >
              <MutedTags token={user.token} />
            </Section>
            <Section
              title="Sessize alınan yazarlar"
              description="Bu yazarların yazıları ana sayfada ve akışınızda görünmez."
            >
              <MutedAuthors token={user.token} />
            </Section>
            <Section
              title="Verileriniz"
              description="Makale, yorum ve profil bilgileriniz tek dosyada."
            >
              {exportErrors.length > 0 && (
                <ul className="error-messages">
                  {exportErrors.map((error) => (
                    <li key={error}>{error}</li>
                  ))}
                </ul>
              )}
              <button
                className="btn btn-outline-secondary"
                type="button"
                disabled={exporting}
                onClick={downloadData}
              >
                Verilerimi İndir
              </button>
              <OpmlDownload token={user.token} />
            </Section>
            <Section title="Silinen yazılar" description="Silinenler 30 gün saklanır.">
              <DeletedArticles token={user.token} />
            </Section>
            <Section title="Oturum" description="Bu cihazdaki oturumu kapatır.">
              <button className="btn btn-outline-danger" type="button" onClick={logout}>
                Çıkış Yap
              </button>
            </Section>
            <Section
              title="Hesabı sil"
              description="Hesabınızı silmek kalıcıdır ve geri alınamaz. Makaleleriniz (taslaklar dahil) ve yorumlarınız da silinir."
            >
              {deleteErrors.length > 0 && (
                <ul className="error-messages">
                  {deleteErrors.map((error) => (
                    <li key={error}>{error}</li>
                  ))}
                </ul>
              )}
              <form noValidate onSubmit={deleteAccount}>
                <fieldset className="form-group">
                  <input
                    className="form-control"
                    name="currentPassword"
                    type="password"
                    placeholder="Mevcut şifre"
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                  />
                </fieldset>
                <button className="btn btn-outline-danger" type="submit" disabled={deleting}>
                  Hesabı Sil
                </button>
              </form>
            </Section>
          </div>
        </div>
      </div>
    </div>
  );
}
