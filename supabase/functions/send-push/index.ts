// あさログ：お知らせをスマホ通知（Web Push）で送る Supabase Edge Function
// 管理者がアプリから呼び出します。秘密鍵はデータベース（push_config）からサービス権限で読みます。
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  try {
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false },
    });

    const PUSH_HOST = /^https:\/\/([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)\//;
    const { data: cfg } = await db.from("push_config").select("public_key,private_key,subject,cron_secret").eq("id", 1).maybeSingle();
    const input = await req.json().catch(() => ({}));

    // ---- 毎朝のリマインド（データベースの定期実行から呼ばれる） ----
    if (input.mode === "daily") {
      const given = req.headers.get("x-cron-secret") || "";
      if (!cfg || !cfg.cron_secret || given !== cfg.cron_secret) return json({ error: "forbidden" }, 403);
      webpush.setVapidDetails(cfg.subject, cfg.public_key, cfg.private_key);
      const { data: due, error: de } = await db.rpc("reminder_due");
      if (de) throw de;
      const users = (due || []) as { user_id: string; nickname: string }[];
      if (!users.length) return json({ sent: 0, users: 0 });
      const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
      // 先に「今日送った」と記録して、二重送信を防ぐ
      await db.from("reminder_settings").upsert(users.map((u) => ({ user_id: u.user_id, last_sent: today })), { onConflict: "user_id", ignoreDuplicates: false });
      const { data: subs } = await db.from("push_subscriptions").select("endpoint,p256dh,auth,user_id").in("user_id", users.map((u) => u.user_id));
      const nameOf = Object.fromEntries(users.map((u) => [u.user_id, u.nickname]));
      let sent = 0, failed = 0; const gone: string[] = [];
      await Promise.all((subs || []).filter((s) => PUSH_HOST.test(s.endpoint)).map(async (s) => {
        const payload = JSON.stringify({
          title: "おはようございます ☀️",
          body: `${nameOf[s.user_id] || ""}さん、今朝の朝ごはんは何でしたか？ 記録しておきましょう。`,
          url: new URL("next/?record=1", cfg.subject).href,
          tag: "daily-" + today,
        });
        try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 60 * 60 * 3 }); sent++; }
        catch (e) { failed++; const c = (e as { statusCode?: number }).statusCode; if (c === 404 || c === 410) gone.push(s.endpoint); }
      }));
      if (gone.length) await db.from("push_subscriptions").delete().in("endpoint", gone);
      return json({ sent, failed, users: users.length });
    }

    // ---- お知らせの送信（管理者がアプリから呼ぶ） ----
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u, error: ue } = await db.auth.getUser(token);
    if (ue || !u?.user) return json({ error: "ログインが必要です" }, 401);
    const { data: prof } = await db.from("profiles").select("role,status").eq("id", u.user.id).maybeSingle();
    if (!prof || prof.role !== "admin" || prof.status !== "active") return json({ error: "管理者だけが送れます" }, 403);

    const { announcement_id } = input;
    if (typeof announcement_id !== "string") return json({ error: "announcement_id がありません" }, 400);
    const { data: a } = await db.from("announcements").select("id,title,body,push").eq("id", announcement_id).maybeSingle();
    if (!a) return json({ error: "お知らせが見つかりません" }, 404);
    if (!a.push) return json({ sent: 0, failed: 0, targets: 0 });

    if (!cfg) return json({ error: "スマホ通知の準備がまだです" }, 400);
    webpush.setVapidDetails(cfg.subject, cfg.public_key, cfg.private_key);

    const { data: targets, error: te } = await db.rpc("announcement_targets", { aid: a.id });
    if (te) throw te;
    const ids = (targets || []).map((t: unknown) => (typeof t === "string" ? t : Object.values(t as object)[0]));
    if (!ids.length) return json({ sent: 0, failed: 0, targets: 0 });
    const { data: subs } = await db.from("push_subscriptions").select("endpoint,p256dh,auth").in("user_id", ids);

    const payload = JSON.stringify({
      title: a.title,
      body: (a.body || "").slice(0, 140),
      url: new URL("next/?notice=" + a.id, cfg.subject).href,
      tag: a.id,
    });
    let sent = 0, failed = 0;
    const gone: string[] = [];
    await Promise.all((subs || []).filter((s) => PUSH_HOST.test(s.endpoint)).map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 60 * 60 * 24 });
        sent++;
      } catch (e) {
        failed++;
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) gone.push(s.endpoint); // 解除されたスマホは掃除
      }
    }));
    if (gone.length) await db.from("push_subscriptions").delete().in("endpoint", gone);
    return json({ sent, failed, targets: ids.length });
  } catch (e) {
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
