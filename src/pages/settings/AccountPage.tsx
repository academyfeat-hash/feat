import * as React from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input, FormField } from "@/components/ui/form";
import { Card, CardContent } from "@/components/ui/card";
import { Badge, PageHeader } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { ROLE_LABELS } from "@/types";
import { errMsg } from "@/lib/utils";

export default function AccountPage() {
  const { profile, roles, refresh, signOut } = useAuth(); const { toast } = useToast();
  const [name, setName] = React.useState(profile?.full_name ?? ""); const [phone, setPhone] = React.useState(profile?.phone ?? ""); const [pw, setPw] = React.useState(""); const [busy, setBusy] = React.useState(false);
  async function saveProfile() { setBusy(true); const { error } = await supabase.from("profiles").update({ full_name: name.trim(), phone: phone.trim() || null }).eq("id", profile!.id); setBusy(false); if (error) toast(errMsg(error), "error"); else { toast("Profile saved"); refresh(); } }
  async function changePw() { if (pw.length < 8) return toast("Use at least 8 characters", "error"); setBusy(true); const { error } = await supabase.auth.updateUser({ password: pw }); setBusy(false); if (error) toast(errMsg(error), "error"); else { toast("Password updated"); setPw(""); } }
  return (<div className="mx-auto max-w-xl space-y-4"><PageHeader title="My Account" />
    <Card><CardContent className="space-y-4"><div className="flex flex-wrap gap-1.5">{roles.map((r) => <Badge key={r} tone="blue">{ROLE_LABELS[r]}</Badge>)}</div>
      <FormField label="E-mail"><Input disabled value={profile?.email ?? ""} /></FormField><FormField label="Full name"><Input value={name} onChange={(e) => setName(e.target.value)} /></FormField><FormField label="Phone"><Input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></FormField>
      <Button loading={busy} onClick={saveProfile}>Save profile</Button></CardContent></Card>
    <Card><CardContent className="space-y-4"><h3 className="font-semibold">Change password</h3><FormField label="New password" hint="At least 8 characters"><Input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></FormField><Button variant="outline" loading={busy} onClick={changePw}>Update password</Button></CardContent></Card>
    <Button variant="destructive" className="w-full md:hidden" onClick={signOut}>Sign out</Button></div>);
}
