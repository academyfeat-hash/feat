import * as React from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input, FormField } from "@/components/ui/form";
import { errMsg } from "@/lib/utils";

export default function ResetPassword() {
  const nav = useNavigate(); const [pw, setPw] = React.useState(""); const [pw2, setPw2] = React.useState(""); const [err, setErr] = React.useState(""); const [busy, setBusy] = React.useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr("");
    if (pw.length < 8) return setErr("Use at least 8 characters."); if (pw !== pw2) return setErr("Passwords do not match.");
    setBusy(true); const { error } = await supabase.auth.updateUser({ password: pw }); setBusy(false);
    if (error) setErr(errMsg(error)); else nav("/", { replace: true });
  }
  return (
    <div className="flex min-h-dvh items-center justify-center p-6">
      <form onSubmit={submit} className="surface w-full max-w-sm space-y-4 p-6">
        <h1 className="font-display text-3xl font-bold uppercase text-primary">Set new password</h1>
        <FormField label="New password"><Input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></FormField>
        <FormField label="Confirm password"><Input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></FormField>
        {err && <p role="alert" className="text-sm font-medium text-destructive">{err}</p>}
        <Button type="submit" className="w-full" loading={busy}>Update password</Button>
      </form>
    </div>
  );
}
