// Kod bloğunun `Kopyala` düğmesi: kodu panoya yazar; yazamazsa kodu seçer. Gövde HTML'i yeniden
// yazılmasın diye yalnızca basılan düğmenin yazısı değiştirilir.
import { useEffect, useState } from 'react';

// Geri bildirim yazısının ekranda kaldığı süre.
const FEEDBACK_MS = 2000;

export function useCodeCopy() {
  // Her basışta yeni nesne: süre baştan başlar.
  const [result, setResult] = useState<{ button: HTMLElement; label: string } | null>(null);

  useEffect(() => {
    if (!result) return;
    result.button.textContent = result.label;
    const timer = setTimeout(() => setResult(null), FEEDBACK_MS);
    return () => {
      clearTimeout(timer);
      result.button.textContent = 'Kopyala';
    };
  }, [result]);

  async function copy(button: HTMLElement) {
    const code = button.parentElement!.querySelector('pre code')!;
    try {
      // Clipboard API'si olmayan tarayıcıda bu satır da hata verir. Sondaki satır sonunu
      // markdown-it ekler; kodun parçası değildir.
      await navigator.clipboard.writeText(code.textContent!.replace(/\n$/, ''));
      setResult({ button, label: 'Kopyalandı' });
    } catch {
      window.getSelection()?.selectAllChildren(code);
      setResult({ button, label: 'Kopyalanamadı' });
    }
  }

  // Bölge hep durur ki ekran okuyucu eklenen bildirimi duyursun.
  const feedback = (
    <div role="status" className="visually-hidden">
      {result?.label}
    </div>
  );

  return { copy, feedback };
}
