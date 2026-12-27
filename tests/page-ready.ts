// speed-up-first-load: `HomePage` dışındaki sayfaların kodu sayfa açılırken gelir. Render'dan
// sonra sayfayı sorgulayan testler, "Yükleniyor…" kaybolana kadar bunu bekler.
import { configure, screen, waitFor } from '@testing-library/react';
import { expect } from 'vitest';

// Oturum yüklendikten sonra açılan sayfalarda (ayarlar, editör vb.) ilk import `findBy` ve
// `waitFor` beklerken yapılır; yüklü bir makinede 1 sn yetmeyebilir.
configure({ asyncUtilTimeout: 3000 });

export async function pageReady() {
  if (screen.queryByText('Yükleniyor…') === null) return;
  await waitFor(() => expect(screen.queryByText('Yükleniyor…')).toBeNull());
}
