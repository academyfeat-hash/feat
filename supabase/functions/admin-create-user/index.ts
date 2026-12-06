// Supabase Edge Function: admin-create-user
// Lets a Super Administrator create a login, assign roles and (optionally) create the
// linked coach / parent record. Uses the service-role key SERVER-SIDE ONLY (auto-injected
// by Supabase into Edge Functions — it is never sent to the browser).
//
// Deploy:  supabase functions deploy admin-create-user
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.47.10";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const ROLES = ["super_admin","academy_admin","exco_member","coach","imam","parent","finance_officer"];

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const authHeader = req.headers.get("Authorization") ?? "";

  // 1) who is calling? must be an ACTIVE super_admin (checked with the caller's own JWT through RLS helper)
  const caller = createClient(url, anon, { global: { headers: { Authorization: authHeader } } });
  const { data: u } = await caller.auth.getUser();
  if (!u?.user) return json({ error: "Not authenticated" }, 401);
  const { data: isSuper, error: roleErr } = await caller.rpc("is_super_admin");
  if (roleErr) return json({ error: "Could not verify permissions" }, 403);
  // Super admins create any account. Academy admins may ONLY create parent logins.
  const { data: isAdmin } = isSuper ? { data: true } : await caller.rpc("is_admin");
  if (!isSuper && !isAdmin) return json({ error: "Not authorised to create users" }, 403);

  // 2) validate input
  let b: any;
  try { b = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
  const email = String(b.email ?? "").trim().toLowerCase();
  const password = String(b.password ?? "");
  const fullName = String(b.full_name ?? "").trim();
  const roles: string[] = Array.isArray(b.roles) ? b.roles : [];
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "Valid e-mail required" }, 400);
  if (password.length < 8) return json({ error: "Password must be at least 8 characters" }, 400);
  if (!fullName) return json({ error: "Full name required" }, 400);
  if (!roles.length || roles.some((r) => !ROLES.includes(r))) return json({ error: "At least one valid role required" }, 400);

  if (!isSuper && (roles.length !== 1 || roles[0] !== "parent")) {
    return json({ error: "Academy administrators can only create parent accounts. Ask a Super Administrator for staff accounts." }, 403);
  }

  // 3) create with service role (server-side only)
  const admin = createClient(url, service, { auth: { persistSession: false } });
  const { data: created, error: cErr } = await admin.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { full_name: fullName, phone: b.phone ?? null },
  });
  if (cErr || !created.user) return json({ error: cErr?.message ?? "Could not create user" }, 400);
  const uid = created.user.id;

  await admin.from("profiles").update({ full_name: fullName, phone: b.phone ?? null }).eq("id", uid);
  const { error: rErr } = await admin.from("user_roles").insert(roles.map((role) => ({ user_id: uid, role, granted_by: u.user.id })));
  if (rErr) return json({ error: rErr.message }, 400);

  if (roles.includes("coach")) {
    await admin.from("coaches").insert({ profile_id: uid, full_name: fullName, phone: b.phone ?? null, email });
  }
  if (roles.includes("parent")) {
    const { data: parent } = await admin.from("parents").insert({ profile_id: uid, full_name: fullName, phone: b.phone ?? null, email }).select("id").single();
    const children: string[] = Array.isArray(b.child_ids) ? b.child_ids : [];
    if (parent && children.length) {
      await admin.from("parent_children").insert(children.map((child_id) => ({ parent_id: parent.id, child_id })));
    }
  }
  if (roles.includes("exco_member")) {
    await admin.from("exco_members").insert({ profile_id: uid, full_name: fullName, position: b.exco_position ?? "Member", phone: b.phone ?? null, email });
  }
  return json({ ok: true, user_id: uid });
});
