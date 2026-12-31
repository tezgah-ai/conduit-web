// Makaleyi tarayıcının sesli okumasıyla dinletir: `Dinle`, `Duraklat`, `Sürdür`, `Durdur`.
import { useEffect, useRef, useState, type RefObject } from 'react';
import { speechChunks, type SpeechChunk } from './speechText';

type Props = { title: string; content: RefObject<HTMLElement | null> };

type Status = 'idle' | 'reading' | 'paused';

const speechSupported = () =>
  typeof window.speechSynthesis !== 'undefined' &&
  typeof window.SpeechSynthesisUtterance !== 'undefined';

export function SpeechControls({ title, content }: Props) {
  const [status, setStatus] = useState<Status>('idle');
  const [failed, setFailed] = useState(false);
  const chunks = useRef<SpeechChunk[]>([]);
  // Okunan parçanın sırası.
  const position = useRef(0);
  // Süren okuma; `null` ise okuma yoktur. İptal edilen okumanın sonradan gelen olayları yok sayılır.
  // Parça da burada tutulur: başvurusu kalmayan parçanın olayları bazı tarayıcılarda gelmez.
  const active = useRef<SpeechSynthesisUtterance | null>(null);
  const mainButton = useRef<HTMLButtonElement>(null);
  const stopButton = useRef<HTMLButtonElement>(null);

  function silence() {
    if (!active.current) return;
    active.current = null;
    window.speechSynthesis.cancel();
  }

  function finish() {
    silence();
    // `Durdur` kaldırılırken odak kaybolmaz.
    if (document.activeElement === stopButton.current) mainButton.current?.focus();
    setStatus('idle');
  }

  function speak(index: number) {
    if (index >= chunks.current.length) {
      active.current = null;
      finish();
      return;
    }
    position.current = index;
    const utterance = new window.SpeechSynthesisUtterance(chunks.current[index].text);
    utterance.lang = 'tr-TR';
    utterance.onend = () => {
      if (active.current === utterance) speak(index + 1);
    };
    utterance.onerror = (event) => {
      if (active.current !== utterance) return;
      // Başka bir yerden gelen iptal okumayı bitirir ama hata sayılmaz.
      if (event.error !== 'interrupted' && event.error !== 'canceled') setFailed(true);
      finish();
    };
    active.current = utterance;
    window.speechSynthesis.speak(utterance);
  }

  function start(index: number) {
    // Tarayıcıda kalmış bir okuma ya da duraklama yenisini engellemesin.
    window.speechSynthesis.cancel();
    setFailed(false);
    setStatus('reading');
    speak(index);
  }

  function press() {
    if (status === 'reading') {
      silence();
      setStatus('paused');
    } else if (status === 'paused') {
      // Yarıda kalan cümlenin başından.
      start(chunks.current[position.current].start);
    } else if (content.current) {
      chunks.current = speechChunks(title, content.current);
      start(0);
    }
  }

  // Sayfadan ayrılınca okuma susar. Geri/ileri önbelleğinden dönen sayfa `Dinle` durumundadır.
  useEffect(() => {
    function leave() {
      silence();
      setStatus('idle');
    }
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      silence();
    };
  }, []);

  if (!speechSupported()) return null;

  return (
    <div className="speech-controls">
      {/* Aynı düğme kalır, yalnızca yazısı değişir: klavye odağı kaybolmaz. */}
      <button
        ref={mainButton}
        className="btn btn-sm btn-outline-secondary"
        type="button"
        onClick={press}
      >
        {status === 'idle' ? 'Dinle' : status === 'reading' ? 'Duraklat' : 'Sürdür'}
      </button>
      {status !== 'idle' && (
        <button
          ref={stopButton}
          className="btn btn-sm btn-outline-secondary"
          type="button"
          onClick={finish}
        >
          Durdur
        </button>
      )}
      {/* Bölge hep durur ki ekran okuyucu eklenen bildirimi duyursun. */}
      <div role="status">{failed && 'Sesli okunamadı'}</div>
    </div>
  );
}
