/* タイ語単語帳 PWA Service Worker
   単一HTMLアプリなので、初回アクセス時に本体をキャッシュし、
   以降はオフラインでも起動できるようにする(約4MBを1回だけダウンロード)。

   更新時の考え方: CACHE_VERSION を上げると古いキャッシュを破棄して取り直す。
   この値は build_site.py が公開物すべての中身のハッシュから自動で付けるので、
   手で上げる必要はない(レビュー指摘 中18)。ここに書いてある値は雛形。 */
const CACHE_VERSION = 'thai-vocab-v6.5-5785bb7b';
const CORE_ASSETS = [
  // 紹介ページ('./')はここに入れない。
  // 入れると内容を更新しても端末に古いまま残り続ける。
  // オフラインで必要なのはアプリ本体だけ。
  './app.html',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then((cache) => cache.addAll(CORE_ASSETS).catch(() => {
        // 一部アセット(アイコン等)が無くてもインストールは継続させる
        return cache.addAll(['./app.html']);
      }))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // 同一オリジンのみ扱う(Googleフォント等はブラウザ標準キャッシュに任せる)
  if (url.origin !== self.location.origin) return;

  // HTMLはネットワーク優先(更新をすぐ反映) → 失敗時キャッシュ
  const isHTML = req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html');
  if (isHTML) {
    event.respondWith(
      // cache:'no-cache' でサーバーに更新の有無を必ず問い合わせる。
      // 既定のままだとブラウザのHTTPキャッシュが古い内容を返すことがある。
      fetch(req, { cache: 'no-cache' })
        .then((res) => {
          // 成功した応答だけ保存する。
          // ファイルを削除してからアップロードする手順の合間に 404 を踏むと、
          // それを保存してしまい「消えたまま」が端末に残り続けるため。
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_VERSION).then((c) => c.put(req, copy));
            return res;
          }
          // 404 などで失敗したときも、キャッシュがあればそちらを見せる
          // (レビュー指摘 低50)。保存しないだけでは、アップロードの合間に
          // 開いた人にエラー画面が出てしまう。
          return caches.match(req)
            .then((cached) => cached || caches.match('./app.html'))
            .then((fallback) => fallback || res);
        })
        .catch(() => caches.match(req).then((r) => r || caches.match('./app.html')))
    );
    return;
  }

  // その他(アイコン・JSON等)はキャッシュ優先
  event.respondWith(
    caches.match(req).then((cached) => cached || fetch(req).then((res) => {
      if (res.ok) {                       // 同上。失敗は保存しない
        const copy = res.clone();
        caches.open(CACHE_VERSION).then((c) => c.put(req, copy));
      }
      return res;
    }).catch(() => cached))
  );
});
