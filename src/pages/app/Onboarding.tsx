import { motion } from "framer-motion";
import { ArrowRight, Building2, Loader2 } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { PhotoBackdrop } from "@/components/landing/PhotoBackdrop";
import { Logo } from "@/components/layout/Logo";
import { Button } from "@/components/ui/button";
import { Input, NativeSelect } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/auth";
import { useBusiness } from "@/lib/business";
import { friendlyError } from "@/lib/errors";
import { CURRENCIES, slugify, TIMEZONES } from "@/lib/format";
import { supabase } from "@/lib/supabase";

const KINDS = ["Salon", "Barbershop", "Tutor", "Repair shop", "Consultant", "Clinic", "Studio", "Other"];

export default function Onboarding() {
  const { profile } = useAuth();
  const { refresh, select, memberships } = useBusiness();
  const navigate = useNavigate();
  const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [kind, setKind] = useState("Salon");
  const [tz, setTz] = useState(TIMEZONES.includes(browserTz) ? browserTz : "Asia/Kolkata");
  const [currency, setCurrency] = useState("INR");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);

  const effectiveSlug = slugEdited ? slug : slugify(name);
  const valid = name.trim().length >= 2 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(effectiveSlug) && effectiveSlug.length >= 3;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    try {
      const { data: id, error } = await supabase.rpc("create_business", { p_name: name.trim(), p_slug: effectiveSlug, p_timezone: tz });
      if (error) throw error;
      const { error: upErr } = await supabase.from("businesses")
        .update({ currency, phone: phone.trim() || null, description: `${kind} · bookings via LocalBiz Cloud` }).eq("id", id);
      if (upErr) throw upErr;
      await refresh();
      select(id as string);
      toast.success("Your business is ready! Add your first service.");
      navigate("/app/services?welcome=1", { replace: true });
    } catch (err) {
      toast.error(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative isolate flex min-h-[100svh] items-center justify-center overflow-hidden px-4 py-10">
      <PhotoBackdrop start={2} dim={0.6} />
      <motion.form onSubmit={submit} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }}
        className="relative z-10 w-full max-w-lg rounded-3xl bg-white/95 p-7 shadow-2xl shadow-black/40 backdrop-blur sm:p-9">
        <Logo />
        <div className="mt-6 flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-500 text-white"><Building2 className="size-5" /></span>
          <div>
            <h1 className="text-2xl font-bold">Set up your business</h1>
            <p className="text-sm text-muted-foreground">Hi {profile?.full_name?.split(" ")[0] ?? "there"}. This takes about a minute.</p>
          </div>
        </div>
        <div className="mt-7 grid gap-4">
          <div className="grid gap-1.5">
            <Label htmlFor="bn">Business name</Label>
            <Input id="bn" value={name} onChange={(e) => setName(e.target.value)} placeholder="Glow Studio" maxLength={100} required autoFocus />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="slug">Booking link</Label>
            <div className="flex items-center rounded-lg border bg-muted/40 pl-3 text-sm text-muted-foreground focus-within:ring-[3px] focus-within:ring-ring/30">
              <span className="shrink-0">{window.location.host}/b/</span>
              <input id="slug" className="h-9 min-w-0 flex-1 bg-transparent pr-3 text-foreground outline-none" value={effectiveSlug}
                onChange={(e) => { setSlugEdited(true); setSlug(slugify(e.target.value)); }} placeholder="glow-studio" maxLength={50} />
            </div>
            <p className="text-xs text-muted-foreground">Lowercase letters, numbers and dashes. You can share this link with customers.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="kind">Type of business</Label>
              <NativeSelect id="kind" value={kind} onChange={(e) => setKind(e.target.value)}>{KINDS.map((k) => <option key={k}>{k}</option>)}</NativeSelect>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="phone">Phone (optional)</Label>
              <Input id="phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+91 98765 43210" maxLength={30} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="tz">Timezone</Label>
              <NativeSelect id="tz" value={tz} onChange={(e) => setTz(e.target.value)}>{TIMEZONES.map((t) => <option key={t}>{t}</option>)}</NativeSelect>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="cur">Currency</Label>
              <NativeSelect id="cur" value={currency} onChange={(e) => setCurrency(e.target.value)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</NativeSelect>
            </div>
          </div>
        </div>
        <Button type="submit" size="lg" variant="glow" className="mt-7 w-full" disabled={!valid || busy}>
          {busy ? <Loader2 className="animate-spin" /> : null} Create business <ArrowRight />
        </Button>
        <p className="mt-4 text-center text-xs text-muted-foreground">
          You start on the Free plan. Default hours are Mon–Sat 9:00–18:00 and you can change them anytime.
          {memberships.length > 0 && <> · <button type="button" className="underline cursor-pointer" onClick={() => navigate("/app")}>Back to dashboard</button></>}
        </p>
      </motion.form>
    </div>
  );
}
