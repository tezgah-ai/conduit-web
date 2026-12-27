import { startTransition, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { deleteUser, putUser, type User } from './api';
import { storedToken } from './session';

type Props = {
  user: User;
  onUpdate: (user: User, requestToken: string) => void;
  onSignOut: () => void;
};

const formValues = (user: User) => ({
  image: user.image ?? '',
  username: user.username,
  bio: user.bio ?? '',
  email: user.email,
  password: '',
});

export function SettingsPage({ user, onUpdate, onSignOut }: Props) {
  const navigate = useNavigate();
  const [values, setValues] = useState(() => formValues(user));
  const [errors, setErrors] = useState<string[]>([]);
  const [currentPassword, setCurrentPassword] = useState('');
  const [deleteErrors, setDeleteErrors] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);

  const change = (field: keyof typeof values) => (event: { target: { value: string } }) => {
    const { value } = event.target;
    setValues((current) => ({ ...current, [field]: value }));
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    setErrors([]);
    const token = storedToken() ?? user.token;
    const { password, ...fields } = values;
    // Boş şifre "değiştirme" demektir; API'ye gönderilmez.
    const result = await putUser(token, password ? { ...fields, password } : fields);
    if (result.ok) {
      onUpdate(result.user, token);
      setValues(formValues(result.user));
    } else {
      setErrors(result.errors);
    }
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
          <div className="col-md-6 offset-md-3 col-xs-12">
            <h1 className="text-xs-center">Your Settings</h1>
            {errors.length > 0 && (
              <ul className="error-messages">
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
                  placeholder="URL of profile picture"
                  value={values.image}
                  onChange={change('image')}
                />
              </fieldset>
              <fieldset className="form-group">
                <input
                  className="form-control form-control-lg"
                  name="username"
                  type="text"
                  placeholder="Your Name"
                  value={values.username}
                  onChange={change('username')}
                />
              </fieldset>
              <fieldset className="form-group">
                <textarea
                  className="form-control form-control-lg"
                  name="bio"
                  rows={8}
                  placeholder="Short bio about you"
                  value={values.bio}
                  onChange={change('bio')}
                />
              </fieldset>
              <fieldset className="form-group">
                <input
                  className="form-control form-control-lg"
                  name="email"
                  type="text"
                  placeholder="Email"
                  value={values.email}
                  onChange={change('email')}
                />
              </fieldset>
              <fieldset className="form-group">
                <input
                  className="form-control form-control-lg"
                  name="password"
                  type="password"
                  placeholder="New Password"
                  value={values.password}
                  onChange={change('password')}
                />
              </fieldset>
              <button className="btn btn-lg btn-primary pull-xs-right" type="submit">
                Update Settings
              </button>
            </form>
            <hr />
            <button className="btn btn-outline-danger" type="button" onClick={logout}>
              Or click here to logout.
            </button>
            <hr />
            <p>
              Deleting your account is permanent and cannot be undone. Your articles (including
              drafts) and comments will be deleted too.
            </p>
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
                  className="form-control form-control-lg"
                  name="currentPassword"
                  type="password"
                  placeholder="Current Password"
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                />
              </fieldset>
              <button className="btn btn-outline-danger" type="submit" disabled={deleting}>
                Delete Account
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
