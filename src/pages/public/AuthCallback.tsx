import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { supabase } from "@/lib/supabase";

/** OAuth (PKCE) landing route. supabase-js exchanges the ?code for a session automatically. */
export default function AuthCallback() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [msg, setMsg] = useState("Signing you in…");

  useEffect(() => {
    const raw = params.get("next") ?? "/app";
    const next = raw.startsWith("/") && !raw.startsWith("//") ? raw : "/app";
    const err = params.get("error_description");
    if (err) { navigate(`/login?error=${encodeURIComponent(err)}`, { replace: true }); return; }

    let done = false;
    const finish = () => { if (!done) { done = true; navigate(next, { replace: true }); } };
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (session && (event === "SIGNED_IN" || event === "INITIAL_SESSION")) finish();
    });
    supabase.auth.getSession().then(({ data }) => { if (data.session) finish(); });
    const t = setTimeout(() => { if (!done) setMsg("Still working… if this takes long, go back and try again."); }, 8000);
    return () => { sub.subscription.unsubscribe(); clearTimeout(t); };
  }, [navigate, params]);

  return (
    <div className="grid min-h-screen place-items-center bg-[#050816] text-indigo-100">
      <div className="flex items-center gap-3"><Loader2 className="size-5 animate-spin" /> {msg}</div>
    </div>
  );
}
