import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileCheck, ShieldCheck, Upload } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { canSubmitIdentity, IDENTITY_ACCEPT, identityFileError, identityStatus } from "@/lib/identity";
import { parseRpcError } from "@/lib/betting";

export function IdentityVerification() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [type, setType] = useState("id_card");
  const [front, setFront] = useState<File | null>(null);
  const [back, setBack] = useState<File | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const query = useQuery({
    queryKey: ["identity", user?.id], enabled: !!user, refetchInterval: 30000,
    queryFn: async () => {
      if (!user) return null;
      const result = await supabase.from("identity_verifications").select("id,status,review_note,created_at,reviewed_at")
        .eq("user_id", user.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (result.error) throw result.error;
      return result.data;
    },
  });
  const submit = useMutation({
    mutationFn: async () => {
      if (!user || !front || (type === "id_card" && !back)) throw new Error("Upload the required document images.");
      const files = type === "id_card" && back ? [front, back] : [front];
      for (const file of files) { const error = identityFileError(file); if (error) throw new Error(error); }
      const paths: string[] = [];
      let finalized = false;
      try {
        for (const file of files) {
          const path = `${user.id}/${crypto.randomUUID()}.${file.type === "application/pdf" ? "pdf" : file.type.split("/")[1]}`;
          const result = await supabase.storage.from("kyc-documents").upload(path, file, { contentType: file.type });
          if (result.error) throw result.error;
          paths.push(path);
        }
        const frontPath = paths[0];
        if (!frontPath) throw new Error("Document upload failed.");
        const result = await supabase.rpc("submit_identity_verification", {
          _document_type: type, _front_path: frontPath, ...(paths[1] ? { _back_path: paths[1] } : {}),
        });
        if (result.error) throw result.error;
        finalized = true;
      } finally {
        if (!finalized && paths.length) await supabase.storage.from("kyc-documents").remove(paths);
      }
    },
    onSuccess: () => { toast.success("Identity documents submitted"); setFront(null); setBack(null); form.current?.reset(); void qc.invalidateQueries({ queryKey: ["identity"] }); },
    onError: (error) => toast.error(parseRpcError(error).message),
  });
  const latest = query.data;
  return <section className="space-y-4 border-y border-border py-5">
    <div className="flex items-center gap-2"><ShieldCheck className="size-5 text-primary" /><h2 className="text-lg font-bold">Identity verification</h2></div>
    {query.isPending ? <p className="text-sm text-muted-foreground">Loading verification…</p> : query.isError ? <div role="alert"><p className="text-sm text-destructive">Unable to load verification.</p><Button variant="outline" onClick={() => query.refetch()}>Retry</Button></div> : <>
      {latest && <div role="status" className="space-y-1 text-sm"><p className={latest.status === "approved" ? "font-semibold text-primary" : "font-semibold text-warning"}>{identityStatus(latest.status)}</p>{latest.review_note && <p className="break-words text-muted-foreground">{latest.review_note}</p>}</div>}
      {canSubmitIdentity(latest?.status) && <form ref={form} className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit.mutate(); }}>
        <div className="space-y-2"><Label>Document type</Label><Select value={type} onValueChange={setType} disabled={submit.isPending}><SelectTrigger aria-label="Identity document type"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="id_card">National ID card</SelectItem><SelectItem value="passport">Passport</SelectItem></SelectContent></Select></div>
        <div className="grid gap-4 sm:grid-cols-2">{(type === "id_card" ? ["front", "back"] : ["front"]).map((side) => <div key={side} className="min-w-0 space-y-2"><Label htmlFor={`identity-${side}`}>{type === "passport" ? "Passport photo page" : `${side === "front" ? "Front" : "Back"} of ID card`}</Label><Input id={`identity-${side}`} type="file" accept={IDENTITY_ACCEPT} required disabled={submit.isPending} onChange={(e) => { const file = e.target.files?.[0] ?? null; if (file) { const error = identityFileError(file); if (error) { toast.error(error); e.target.value = ""; return; } } if (side === "front") setFront(file); else setBack(file); }} /></div>)}</div>
        <p className="text-xs text-muted-foreground">JPG, PNG, WebP, HEIC or PDF · up to 10 MB each · private documents</p>
        <Button type="submit" disabled={submit.isPending}><Upload className="size-4" />{submit.isPending ? "Submitting…" : "Submit for verification"}</Button>
      </form>}
      {latest?.status === "approved" && <FileCheck className="size-8 text-primary" />}
    </>}
  </section>;
}