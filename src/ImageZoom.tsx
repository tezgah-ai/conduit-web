// Gövde resmini ekranı kaplayan bir pencerede büyük gösterir.
import { useEffect, useRef } from 'react';

type Props = {
  // Pencereyi açan gövde resmi; kapanınca odak ona döner.
  image: HTMLImageElement;
  onClose: () => void;
};

export function ImageZoom({ image, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
    closeButton.current?.focus();
  }, []);

  function close() {
    dialog.current?.close();
    // Tıklama resme odak vermemiş olabilir; kaydırma konumu değişmez.
    image.focus({ preventScroll: true });
    onClose();
  }

  return (
    <dialog
      ref={dialog}
      className="image-zoom"
      aria-label="Büyütülmüş resim"
      // Resmin kendisi dışındaki her yer (`Kapat` dahil) pencereyi kapatır.
      onClick={(event) => {
        if (!(event.target instanceof HTMLImageElement)) close();
      }}
      // `Escape`
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClose={close}
    >
      <div className="image-zoom-stage">
        <img src={image.getAttribute('src') ?? undefined} alt={image.alt} />
      </div>
      <button ref={closeButton} className="image-zoom-close" type="button">
        Kapat
      </button>
    </dialog>
  );
}
