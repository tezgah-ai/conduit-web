// `Yeni liste adı` alanı; makale sayfasındaki panel ile Listelerim sayfası kullanır.
import { useId, useState, type FormEvent } from 'react';

type Props = {
  // true dönerse alan boşaltılır.
  onCreate: (name: string) => Promise<boolean>;
};

export function NewListForm({ onCreate }: Props) {
  const id = useId();
  const [name, setName] = useState('');
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    if (await onCreate(name)) setName('');
    setPending(false);
  }

  return (
    <form className="form-group" onSubmit={submit}>
      <div className="form-group">
        <label htmlFor={id}>Yeni liste adı</label>
        <input
          id={id}
          className="form-control"
          type="text"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </div>
      <button className="btn btn-sm btn-primary" type="submit" disabled={pending}>
        Oluştur
      </button>
    </form>
  );
}
