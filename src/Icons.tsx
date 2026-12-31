import { EXTERNAL_PATH, NEW_TAB_LABEL } from './externalLink';

// İşlem çubuğunun simgeleri. Süstür: ekran okuyucuya söylenmez, düğmenin adını metni verir.
function Icon({ path, filled = false }: { path: string; filled?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={path} />
    </svg>
  );
}

export const HeartIcon = ({ filled }: { filled: boolean }) => (
  <Icon
    filled={filled}
    path="M12 20s-8-4.6-8-10.4A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 8 2.6C20 15.4 12 20 12 20z"
  />
);

export const BookmarkIcon = ({ filled }: { filled: boolean }) => (
  <Icon filled={filled} path="M6 4h12v17l-6-4-6 4z" />
);

// Gövdenin HTML'indeki bölüm linki düğmesi de bu çizimi kullanır.
export const LINK_PATH =
  'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1';

export const LinkIcon = () => <Icon path={LINK_PATH} />;

export const AddToListIcon = () => <Icon path="M4 6h13M4 12h9M4 18h9M18 14v6M15 17h6" />;

export const RecommendIcon = () => <Icon path="M21 3 10 14M21 3l-7 18-4-7-7-4z" />;

export const MoreIcon = () => <Icon path="M5 12h.01M12 12h.01M19 12h.01" />;

// Dış link işareti: linkin erişilebilir adına eklenir, metnine yazı eklemez. Gövdenin HTML'indeki
// işaret de aynı yapıdadır.
export const ExternalLinkMark = () => (
  <span className="external-link-mark" role="img" aria-label={NEW_TAB_LABEL}>
    <svg
      viewBox="0 0 24 24"
      width="10"
      height="10"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={EXTERNAL_PATH} />
    </svg>
  </span>
);
