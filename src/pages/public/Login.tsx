import { motion } from "framer-motion";
import { Loader2, Lock, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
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
    <div className="relative isolate flex min-h-[100svh] flex-col overflow-hidden bg-neon px-6 py-6 sm:px-10">
      <div className="absolute inset-0 -z-10 bg-grid" aria-hidden="true" />
      <div className="lb-aurora absolute top-1/4 left-1/2 -z-10 h-[30rem] w-[40rem] -translate-x-1/2 rounded-full bg-[conic-gradient(from_180deg,#7c3aed,#c026d3,#0891b2,#7c3aed)] opacity-20 blur-[120px]" aria-hidden="true" />
      <Logo />
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}
        className="glass mx-auto my-auto w-full max-w-md rounded-3xl p-8 shadow-[0_30px_80px_-30px_rgb(124_58_237/.5)] sm:p-10">
          <h1 className="text-4xl font-semibold text-white">Welcome <span className="text-neon">back</span></h1>
          <p className="mt-3 text-stone-600">Sign in to manage bookings, invoices and your team, or to view your own appointments.</p>
          <Button size="lg" variant="outline" className="mt-8 w-full" disabled={busy}
            onClick={async () => {
              setBusy(true); setError(null);
              try { await signInWithGoogle(next); } catch (e) { setError(friendlyError(e)); setBusy(false); }
            }}>
            {busy ? <Loader2 className="animate-spin" /> : <GoogleIcon />} Continue with Google
          </Button>
          {error && <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <div className="mt-8 space-y-3 rounded-2xl border bg-card/70 p-4 text-sm text-stone-600">
            <p className="flex items-start gap-2.5"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-teal-600" /> OAuth 2.0 with PKCE. We never see your Google password.</p>
            <p className="flex items-start gap-2.5"><Lock className="mt-0.5 size-4 shrink-0 text-teal-600" /> Your data is isolated per business with Row Level Security.</p>
          </div>
          <p className="mt-8 text-center text-sm text-muted-foreground">
            <Link to="/" className="font-medium underline-offset-4 hover:text-violet-300 hover:underline">← Back to home</Link>
          </p>
      </motion.div>
      <p className="mx-auto mt-6 text-center text-xs text-stone-500">For salons, barbers, tutors, repair shops and consultants.</p>
    </div>
  );
}
