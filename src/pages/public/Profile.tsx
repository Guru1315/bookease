import { ArrowLeft, Loader2, Save } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { useAuth } from "@/lib/auth";
import { friendlyError } from "@/lib/errors";
import { supabase } from "@/lib/supabase";

export default function Profile() {
  const { profile, refreshProfile, session } = useAuth();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setName(profile?.full_name ?? ""); setPhone(profile?.phone ?? ""); }, [profile]);
  async function save() {
    setBusy(true);
    try {
      const { error } = await supabase.from("profiles").update({ full_name: name.trim() || null, phone: phone.trim() || null }).eq("id", session!.user.id);
      if (error) throw error;
      await refreshProfile(); toast.success("Profile saved");
    } catch (e) { toast.error(friendlyError(e)); } finally { setBusy(false); }
  }
  return (
    <div className="mx-auto max-w-xl px-5 py-10">
      <Link to="/app" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Back</Link>
      <Card>
        <CardHeader><CardTitle>Your profile</CardTitle><CardDescription>{session?.user.email} · signed in with Google</CardDescription></CardHeader>
        <CardContent className="grid gap-4">
          <Field label="Full name"><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} /></Field>
          <Field label="Phone"><Input value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={30} /></Field>
          <Button onClick={save} disabled={busy} className="w-fit">{busy ? <Loader2 className="animate-spin" /> : <Save />} Save</Button>
        </CardContent>
      </Card>
    </div>
  );
}
