// Makale sayfasını en başa götüren düğme. Bir görünüm yüksekliğinden fazla inilince görünür;
// gizliyken de dar ekranın alt çubuğunda yerini korur (`visibility: hidden`).
import { useEffect, useState, type RefObject } from 'react';

export function BackToTop({ titleRef }: { titleRef: RefObject<HTMLHeadingElement | null> }) {
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const update = () => setShown(window.scrollY > window.innerHeight);
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  function goToTop() {
    const title = titleRef.current;
    if (title) {
      title.tabIndex = -1;
      title.focus({ preventScroll: true });
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  return (
    <button
      className={`btn btn-sm btn-outline-secondary back-to-top${shown ? ' shown' : ''}`}
      type="button"
      onClick={goToTop}
    >
      Başa dön
    </button>
  );
}
