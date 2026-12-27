import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { postAuth, type User } from './api';

const pages = {
  login: {
    title: 'Sign in',
    endpoint: '/api/users/login',
    otherPath: '/register',
    otherText: 'Need an account?',
    fields: ['email', 'password'],
  },
  register: {
    title: 'Sign up',
    endpoint: '/api/users',
    otherPath: '/login',
    otherText: 'Have an account?',
    fields: ['username', 'email', 'password'],
  },
};

const placeholders: Record<string, string> = {
  username: 'Username',
  email: 'Email',
  password: 'Password',
};

type Props = {
  mode: keyof typeof pages;
  onSignIn: (user: User) => void;
};

export function AuthPage({ mode, onSignIn }: Props) {
  const page = pages[mode];
  const navigate = useNavigate();
  // `/reset-password` başarıdan sonra buraya bu işaretle yönlendirir.
  const passwordReset = useLocation().state?.passwordReset === true;
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(page.fields.map((field) => [field, ''])),
  );
  const [errors, setErrors] = useState<string[]>([]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setErrors([]);
    const result = await postAuth(page.endpoint, values);
    if (result.ok) {
      onSignIn(result.user);
      navigate('/');
    } else {
      setErrors(result.errors);
    }
  }

  return (
    <div className="auth-page">
      <div className="container page">
        <div className="row">
          <div className="col-md-6 offset-md-3 col-xs-12">
            <h1 className="text-xs-center">{page.title}</h1>
            <p className="text-xs-center">
              <Link to={page.otherPath}>{page.otherText}</Link>
            </p>
            {passwordReset && (
              <p className="text-xs-center">
                Your password has been reset. Sign in with your new password.
              </p>
            )}
            {errors.length > 0 && (
              <ul className="error-messages">
                {errors.map((error) => (
                  <li key={error}>{error}</li>
                ))}
              </ul>
            )}
            {/* Doğrulama API'ye aittir; tarayıcı gönderimi engellemez. */}
            <form noValidate onSubmit={submit}>
              {page.fields.map((field) => (
                <fieldset className="form-group" key={field}>
                  <input
                    className="form-control form-control-lg"
                    name={field}
                    type={field === 'password' ? 'password' : 'text'}
                    placeholder={placeholders[field]}
                    value={values[field]}
                    onChange={(event) => {
                      const { value } = event.target;
                      setValues((current) => ({ ...current, [field]: value }));
                    }}
                  />
                </fieldset>
              ))}
              {mode === 'login' && <Link to="/forgot-password">Forgot password?</Link>}
              <button className="btn btn-lg btn-primary pull-xs-right" type="submit">
                {page.title}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
