"use client";

import { type FormEvent, useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getOpsMe, OpsApiError, type OpsRole, setOpsTokenProvider } from "@/lib/ops-api";
import { getSupabaseClient } from "@/lib/supabase";

export function AuthGate({ children, onIdentity }: { children: React.ReactNode; onIdentity: (identity: { email: string; role: OpsRole }) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [factorId, setFactorId] = useState<string | null>(null);
  const [enrollUri, setEnrollUri] = useState<string | null>(null);
  const [enrollQr, setEnrollQr] = useState<string | null>(null);
  let supabase: SupabaseClient | null = null;
  let configurationError = "";
  try { supabase = getSupabaseClient(); } catch (error) { configurationError = error instanceof Error ? error.message : "Authentication is unavailable."; }
  const [state, setState] = useState<"loading" | "signed-out" | "mfa" | "denied" | "ready" | "error">(supabase ? "loading" : "error");
  const [message, setMessage] = useState(configurationError);

  async function verifyMembership() {
    if (!supabase) return;
    const { data: refreshed, error } = await supabase.auth.refreshSession();
    if (error || !refreshed.session) { setState("signed-out"); return; }
    setOpsTokenProvider(async () => {
      const { data } = await supabase.auth.refreshSession();
      if (!data.session) throw new Error("Your session has expired.");
      return data.session.access_token;
    });
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (aal?.currentLevel !== "aal2") { await prepareMfa(); return; }
    try {
      const me = await getOpsMe();
      onIdentity({ email: refreshed.session.user.email ?? "Internal user", role: me.role });
      setState("ready");
    } catch (error) {
      const apiError = error as OpsApiError;
      if (apiError.status === 401) setState("signed-out");
      else if (apiError.code === "ops_mfa_required") await prepareMfa();
      else { setMessage(apiError.message || "Your account is not authorized for Ops."); setState("denied"); }
    }
  }
  async function prepareMfa() {
    if (!supabase) return;
    const { data } = await supabase.auth.mfa.listFactors();
    const factor = data?.totp.find((item) => item.status === "verified") ?? data?.totp[0];
    if (factor) { setFactorId(factor.id); setEnrollUri(null); setEnrollQr(null); setState("mfa"); return; }
    const enrolled = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "Root & Foil Ops" });
    if (enrolled.error) { setMessage(enrolled.error.message); setState("error"); return; }
    setFactorId(enrolled.data.id); setEnrollUri(enrolled.data.totp.uri); setEnrollQr(enrolled.data.totp.qr_code); setState("mfa");
  }
  useEffect(() => { if (!supabase) return; const timer = window.setTimeout(() => void verifyMembership(), 0); return () => window.clearTimeout(timer); }, []); // Session is intentionally checked once; auth events below handle changes.
  useEffect(() => { if (!supabase) return; const { data } = supabase.auth.onAuthStateChange((event) => { if (event === "SIGNED_OUT") { setOpsTokenProvider(null); setState("signed-out"); } }); return () => data.subscription.unsubscribe(); }, [supabase]);
  async function signIn(event: FormEvent) { event.preventDefault(); if (!supabase) return; setState("loading"); const { error } = await supabase.auth.signInWithPassword({ email, password }); if (error) { setMessage(error.message); setState("signed-out"); return; } await verifyMembership(); }
  async function verifyMfa(event: FormEvent) { event.preventDefault(); if (!supabase || !factorId) return; setState("loading"); const challenge = await supabase.auth.mfa.challenge({ factorId }); if (challenge.error) { setMessage(challenge.error.message); setState("mfa"); return; } const result = await supabase.auth.mfa.verify({ factorId, challengeId: challenge.data.id, code }); if (result.error) { setMessage(result.error.message); setState("mfa"); return; } setCode(""); await verifyMembership(); }
  async function signOut() { if (supabase) await supabase.auth.signOut(); setOpsTokenProvider(null); setState("signed-out"); }
  if (state === "ready") return <>{children}</>;
  return <main className="auth-screen"><section className="auth-card"><p className="eyebrow">ROOT &amp; FOIL / OPERATIONS</p><h1>{state === "mfa" ? "Verify your identity" : state === "denied" ? "Ops access required" : "Internal sign in"}</h1>{message && <p className="auth-error" role="alert">{message}</p>}
    {state === "loading" && <p>Checking your secure session…</p>}
    {state === "signed-out" && <form onSubmit={signIn}><label>Email<input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" /></label><label>Password<input required type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" /></label><button className="primary" type="submit">Sign in</button></form>}
    {state === "mfa" && <form onSubmit={verifyMfa}>{enrollUri && <><p>Set up your authenticator app, then enter its six-digit code.</p>{enrollQr && <img className="mfa-qr" src={enrollQr} alt="Authenticator enrollment QR code" />}<a className="mfa-link" href={enrollUri}>Open authenticator setup</a></>}<label>Authenticator code<input required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))} autoComplete="one-time-code" /></label><button className="primary" type="submit">Verify MFA</button><button type="button" onClick={() => void signOut()}>Sign out</button></form>}
    {state === "denied" && <><p>Your account does not have an active internal Ops membership, or its role cannot access this resource.</p><button onClick={() => void signOut()}>Sign out</button></>}
    {state === "error" && <button onClick={() => void signOut()}>Return to sign in</button>}
  </section></main>;
}
