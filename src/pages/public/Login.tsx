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
    <div className="grid min-h-[100svh] bg-background lg:grid-cols-2">
      <div className="bg-warm flex flex-col px-6 py-6 sm:px-10">
        <Logo />
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}
          className="mx-auto my-auto w-full max-w-sm py-12">
          <h1 className="text-4xl font-semibold text-ink">Welcome <span className="italic text-clay-600">back</span></h1>
          <p className="mt-3 text-stone-600">Sign in to manage bookings, invoices and your team, or to view your own appointments.</p>
          <Button size="lg" variant="outline" className="mt-8 w-full bg-card" disabled={busy}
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
            <Link to="/" className="font-medium underline-offset-4 hover:text-clay-700 hover:underline">← Back to home</Link>
          </p>
        </motion.div>
      </div>
      <div className="relative hidden p-4 lg:block">
        <div className="relative h-full overflow-hidden rounded-[2.5rem]">
          <img src="/images/biz-barber.webp" alt="" className="absolute inset-0 h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#07070c]/80 via-[#07070c]/10 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 p-10 text-cream">
            <p className="font-display text-3xl leading-snug font-medium">Your calendar, reminders and invoices, <span className="italic text-clay-200">all in one friendly place.</span></p>
            <p className="mt-3 text-sm text-cream/75">For salons, barbers, tutors, repair shops and consultants.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
