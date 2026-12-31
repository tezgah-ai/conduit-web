import { useState } from 'react';
import { putUser, type NotificationPreferences, type User } from './api';
import { storedToken } from './session';

type Type = keyof NotificationPreferences;

const LABELS: [Type, string][] = [
  ['follow', 'Yeni takipçi'],
  ['comment', 'Makalelerime yorum'],
  ['reply', 'Yorumlarıma cevap'],
  ['mention', 'Yorumda benden bahsedilmesi'],
  ['favorite', 'Makalelerimin favorilenmesi'],
  ['article', 'Takip ettiklerimden yeni makale'],
  ['announcement', 'Takip ettiklerimden duyuru'],
  ['recommendation', 'Takip ettiklerimden yazı önerisi'],
  ['goal', 'Haftalık okuma hedefine ulaşınca'],
];

type Props = {
  user: User;
  onSaved: (changes: Partial<NotificationPreferences>, requestToken: string) => void;
};

// Her kutu değiştiği anda yalnızca kendi türünü kaydeder.
export function NotificationSettings({ user, onSaved }: Props) {
  // Kaydı süren türlerin istenen değeri; hata olursa kutu hesaptaki değere döner.
  const [pending, setPending] = useState<Partial<NotificationPreferences>>({});
  const [errors, setErrors] = useState<string[]>([]);

  async function save(type: Type, enabled: boolean) {
    setErrors([]);
    setPending((current) => ({ ...current, [type]: enabled }));
    const token = storedToken() ?? user.token;
    const result = await putUser(token, { notificationPreferences: { [type]: enabled } });
    if (result.ok) onSaved({ [type]: enabled }, token);
    else setErrors(result.errors);
    setPending(({ [type]: _done, ...rest }) => rest);
  }

  return (
    <>
      {errors.length > 0 && (
        <ul className="error-messages">
          {errors.map((error) => (
            <li key={error}>{error}</li>
          ))}
        </ul>
      )}
      {LABELS.map(([type, label]) => (
        <div key={type}>
          <label className="settings-check">
            <input
              name={`notify-${type}`}
              type="checkbox"
              checked={pending[type] ?? user.notificationPreferences?.[type] ?? true}
              disabled={type in pending}
              onChange={(event) => save(type, event.target.checked)}
            />
            {label}
          </label>
        </div>
      ))}
    </>
  );
}
