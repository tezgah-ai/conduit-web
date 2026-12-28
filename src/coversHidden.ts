import { createContext } from 'react';
import type { Session } from './session';

// true ise kartlarda ve makale bandında kapak ve kapak rengi çizilmez.
export const CoversHidden = createContext(false);

// Oturum geri yüklenirken de gizlenir: tercihi açık kullanıcı kapağı bir an görüp kaybetmez.
export const coversHidden = (session: Session) =>
  session.status === 'loading' || (session.status === 'authenticated' && session.user.hideCovers);
