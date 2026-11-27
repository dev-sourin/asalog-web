// あさログ service worker
// ホーム画面への追加（インストール）に対応するための最小構成です。
// ページやデータはキャッシュせず、常にネットワークから読み込みます。
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
