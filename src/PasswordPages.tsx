import { useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { requestPasswordReset, resetPassword } from './api';

type FormProps = {
  title: string;
  name: 'email' | 'password';
  placeholder: string;
  button: string;
  value: string;
  errors: string[];
  onChange: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
  children?: ReactNode;
};

// İki sayfanın ortak düzeni: başlık, hata listesi ve tek alanlı form.
function PasswordForm(props: FormProps) {
  return (
    <div className="auth-page">
      <div className="container page">
        <div className="row">
          <div className="col-md-6 offset-md-3 col-xs-12">
            <h1 className="text-xs-center">{props.title}</h1>
            {props.children}
            {props.errors.length > 0 && (
              <ul className="error-messages">
                {props.errors.map((error) => (
                  <li key={error}>{error}</li>
                ))}
              </ul>
            )}
            {/* Doğrulama API'ye aittir; tarayıcı gönderimi engellemez. */}
            <form noValidate onSubmit={props.onSubmit}>
              <fieldset className="form-group">
                <input
                  className="form-control form-control-lg"
                  name={props.name}
                  type={props.name}
                  placeholder={props.placeholder}
                  value={props.value}
                  onChange={(event) => props.onChange(event.target.value)}
                />
              </fieldset>
              <button className="btn btn-lg btn-primary pull-xs-right" type="submit">
                {props.button}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [sent, setSent] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setErrors([]);
    setSent(false);
    const result = await requestPasswordReset(email);
    if (result.ok) setSent(true);
    else setErrors(result.errors);
  }

  return (
    <PasswordForm
      title="Şifremi unuttum"
      name="email"
      placeholder="E-posta"
      button="Yenileme bağlantısı gönder"
      value={email}
      errors={errors}
      onChange={setEmail}
      onSubmit={submit}
    >
      {sent && (
        <p className="text-xs-center">
          Bu e-postaya ait bir hesap varsa yenileme bağlantısı gönderdik.
        </p>
      )}
    </PasswordForm>
  );
}

export function ResetPasswordPage() {
  const token = useSearchParams()[0].get('token') ?? '';
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<string[]>([]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setErrors([]);
    const result = await resetPassword(token, password);
    if (result.ok) navigate('/login', { state: { passwordReset: true } });
    else setErrors(result.errors);
  }

  return (
    <PasswordForm
      title="Şifre yenileme"
      name="password"
      placeholder="Yeni şifre"
      button="Şifreyi yenile"
      value={password}
      errors={errors}
      onChange={setPassword}
      onSubmit={submit}
    />
  );
}
