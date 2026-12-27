const READER_ID_KEY = 'readerId';

// `crypto.randomUUID` yalnızca HTTPS'te vardır; `getRandomValues` her ortamda çalışır.
function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

// Oturumsuz okuyucunun bu tarayıcıda saklanan kimliği; ilk kullanımda üretilir.
export function readerId(): string {
  let id = localStorage.getItem(READER_ID_KEY);
  if (!id) {
    id = randomId();
    localStorage.setItem(READER_ID_KEY, id);
  }
  return id;
}
