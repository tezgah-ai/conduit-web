# conduit-web

Conduit'in önyüzü: React, TypeScript ve Vite. [RealWorld](https://github.com/realworld-apps/realworld) projesinin bir uygulamasıdır ve [tezgah-ai fabrikası](https://github.com/tezgah-ai/factory-policy) tarafından geliştirilir.

Intent issue'ları, spec'ler ve acceptance test'ler burada değil, [`conduit-hub`](https://github.com/tezgah-ai/conduit-hub) reposundadır.

`src/` ve dependency listeleri coder'ın, `tests/` test writer'ın, geri kalan yollar insanlarındır.

## Yerelde çalıştırma

API'ye her zaman aynı origin'deki `/api` yolundan erişilir. Vite bu yolu `API_URL`'e iletir (varsayılan `http://127.0.0.1:8000`).

```bash
npm ci
npm run dev
npm test
npm run build
```
