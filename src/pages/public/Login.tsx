import { motion } from "framer-motion";
import { Loader2, Lock, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { PhotoBackdrop } from "@/components/landing/PhotoBackdrop";
import { Logo } from "@/components/layout/Logo";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { friendlyError } from "@/lib/errors";

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
      <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.24 1.4-1.66 4.1-5.5 4.1-3.31 0-6.01-2.74-6.01-6.1S8.69 6 12 6c1.88 0 3.15.8 3.87 1.49l2.64-2.54C16.82 3.38 14.62 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.54 0 9.22-3.9 9.22-9.38 0-.63-.07-1.11-.16-1.6H12z" />
    </svg>
  );
}

export default function Login() {
  const { session, signInWithGoogle, loading } = useAuth();
  const [params] = useSearchParams();
  const next = params.get("next") ?? "/app";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(params.get("error"));

  if (!loading && session) return <Navigate to={next.startsWith("/") ? next : "/app"} replace />;

  return (
    <div className="relative isolate flex min-h-[100svh] items-center justify-center overflow-hidden px-4">
      <PhotoBackdrop start={1} dim={0.62} />
      <motion.div initial={{ opacity: 0, y: 24, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.6 }}
        className="relative z-10 w-full max-w-md rounded-3xl p-8 shadow-2xl shadow-black/40 glass sm:p-10">
        <Logo dark />
        <h1 className="mt-8 text-3xl font-bold text-white">Welcome back</h1>
        <p className="mt-2 text-sm text-indigo-100/75">Sign in to manage bookings, invoices and your team, or to view your own appointments.</p>
        <Button size="lg" className="mt-8 w-full bg-white text-slate-900 shadow-lg hover:bg-indigo-50" disabled={busy}
          onClick={async () => {
            setBusy(true); setError(null);
            try { await signInWithGoogle(next); } catch (e) { setError(friendlyError(e)); setBusy(false); }
          }}>
          {busy ? <Loader2 className="animate-spin" /> : <GoogleIcon />} Continue with Google
        </Button>
        {error && <p role="alert" className="mt-4 rounded-lg bg-red-500/15 px-3 py-2 text-sm text-red-100">{error}</p>}
        <div className="mt-8 space-y-2 text-xs text-indigo-100/70">
          <p className="flex items-center gap-2"><ShieldCheck className="size-4 text-emerald-300" /> OAuth 2.0 with PKCE. We never see your Google password.</p>
          <p className="flex items-center gap-2"><Lock className="size-4 text-cyan-300" /> Your data is isolated per business with Row Level Security.</p>
        </div>
        <p className="mt-8 text-center text-xs text-indigo-100/60">
          <Link to="/" className="underline-offset-4 hover:text-white hover:underline">Back to home</Link>
        </p>
      </motion.div>
    </div>
  );
}
