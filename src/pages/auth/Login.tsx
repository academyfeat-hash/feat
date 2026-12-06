import * as React from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useAuth } from "@/contexts/AuthContext";
import { supabase, isConfigured } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input, FormField } from "@/components/ui/form";
import { errMsg } from "@/lib/utils";

const schema = z.object({ email: z.string().email("Enter a valid e-mail"), password: z.string().min(6, "Password is required") });

export default function Login() {
  const { user, signIn, loading } = useAuth(); const nav = useNavigate();
  const [error, setError] = React.useState(""); const [info, setInfo] = React.useState("");
  const { register, handleSubmit, getValues, formState: { errors, isSubmitting } } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) });
  if (!loading && user) return <Navigate to="/" replace />;

  async function reset() {
    const email = getValues("email"); setError(""); setInfo("");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email ?? "")) { setError("Enter your e-mail above first, then tap “Forgot password”."); return; }
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` });
    if (error) setError(errMsg(error)); else setInfo("If that e-mail has an account, a reset link is on its way.");
  }
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden overflow-hidden bg-navy-900 lg:block">
        <div className="absolute inset-0 opacity-[0.07]" style={{ backgroundImage: "repeating-linear-gradient(135deg, #fff 0 2px, transparent 2px 22px)" }} />
        <div className="relative flex h-full flex-col justify-between p-12 text-white">
          <div className="flex items-center gap-3"><img src="/icons/logo.png" className="h-14 w-auto rounded-lg bg-white p-1" alt="" /><span className="font-display text-2xl font-bold tracking-wide">FEAT SPORTS ACADEMY</span></div>
          <div><h1 className="font-display text-6xl font-bold uppercase leading-[0.95]">Train. Pray.<br /><span className="text-accent">Grow together.</span></h1>
            <p className="mt-5 max-w-md text-white/70">One place for attendance, prayer, fees, tournaments and everything that keeps the academy moving.</p></div>
          <p className="text-xs text-white/40">Children’s data is protected by role-based access.</p>
        </div>
      </div>
      <div className="flex items-center justify-center p-6">
        <form onSubmit={handleSubmit(async (v) => { setError(""); setInfo(""); try { await signIn(v.email, v.password); nav("/", { replace: true }); } catch (e) { setError((e as Error).message === "Invalid login credentials" ? "E-mail or password is incorrect." : errMsg(e)); } })}
          className="w-full max-w-sm space-y-5" noValidate>
          <div className="lg:hidden"><img src="/icons/logo.png" className="mb-3 h-16 w-auto" alt="" /></div>
          <div><h2 className="font-display text-4xl font-bold uppercase text-primary">Sign in</h2><p className="mt-1 text-sm text-muted-foreground">Use the account your administrator created for you.</p></div>
          {!isConfigured && <p className="rounded-lg bg-warning/15 p-3 text-sm text-warning">Supabase isn't configured. Copy <code>.env.example</code> to <code>.env</code> and add your project URL and anon key.</p>}
          <FormField label="E-mail" error={errors.email?.message}><Input type="email" autoComplete="email" inputMode="email" aria-invalid={!!errors.email} {...register("email")} /></FormField>
          <FormField label="Password" error={errors.password?.message}><Input type="password" autoComplete="current-password" aria-invalid={!!errors.password} {...register("password")} /></FormField>
          {error && <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm font-medium text-destructive">{error}</p>}
          {info && <p className="rounded-lg bg-success/10 p-3 text-sm font-medium text-success">{info}</p>}
          <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>Sign in</Button>
          <button type="button" onClick={reset} className="w-full text-center text-sm font-semibold text-navy-500 hover:underline">Forgot password?</button>
        </form>
      </div>
    </div>
  );
}
