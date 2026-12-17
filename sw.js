// あさログ service worker
// ホーム画面への追加（インストール）と、スマホ通知（Web Push）のための最小構成です。
// ページやデータはキャッシュせず、常にネットワークから読み込みます。
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "あさログ", {
    body: d.body || "",
    icon: "icon-192.png",
    badge: "icon-192.png",
    tag: d.tag || undefined,
    data: { url: d.url || "next/" },
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  let url = new URL((e.notification.data && e.notification.data.url) || "next/", self.registration.scope).href;
  if (!url.startsWith(self.registration.scope)) url = new URL("next/", self.registration.scope).href; // 自分のサイト以外は開かない
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const w of wins) { if (w.url.startsWith(self.registration.scope) && "navigate" in w) { await w.navigate(url); return w.focus(); } }
    return self.clients.openWindow(url);
  })());
});
