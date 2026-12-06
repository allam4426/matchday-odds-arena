import { useState } from "react";
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Check, ChevronLeft, ChevronRight, Eye, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { listIdentityReviews } from "@/lib/identity.functions";
import { identityStatus } from "@/lib/identity";
import { parseRpcError } from "@/lib/betting";

type Filter = "pending" | "approved" | "reupload";
const options = (status: Filter, page: number) => queryOptions({ queryKey: ["identity-reviews", status, page], queryFn: () => listIdentityReviews({ data: { status, page } }) });
export const Route = createFileRoute("/_authenticated/admin/kyc")({
  validateSearch: (search: Record<string, unknown>): { status: Filter; page: number } => ({ status: search["status"] === "approved" || search["status"] === "reupload" ? search["status"] : "pending", page: Math.min(100000, Math.max(0, Math.floor(Number(search["page"]) || 0))) }),
  loaderDeps: ({ search }) => search,
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(options(deps.status, deps.page)),
  head: () => ({ meta: [
    { title: "Identity Verification | Pitchside Admin" }, { name: "description", content: "Review private player identity documents and verification decisions." },
    { property: "og:title", content: "Identity Verification | Pitchside Admin" }, { property: "og:description", content: "Private identity verification review desk." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex, nofollow" },
  ] }),
  errorComponent: ({ error }) => { const router = useRouter(); return <div role="alert" className="space-y-3"><p>{parseRpcError(error).message}</p><Button onClick={() => router.invalidate()}>Retry</Button></div>; },
  notFoundComponent: () => <p>Identity verification page not found.</p>,
  component: IdentityDesk,
});

function IdentityDesk() {
  const { status, page } = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data } = useSuspenseQuery(options(status, page));
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-4"><h1 className="flex items-center gap-2 font-display text-2xl font-black uppercase"><ShieldCheck className="size-6 text-primary" />Identity verification</h1>
      <Select value={status} onValueChange={(value) => { if (value === "pending" || value === "approved" || value === "reupload") void navigate({ search: { status: value, page: 0 } }); }}><SelectTrigger className="w-48" aria-label="Verification status"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="pending">Under review</SelectItem><SelectItem value="approved">Verified</SelectItem><SelectItem value="reupload">Re-upload needed</SelectItem></SelectContent></Select>
    </div>
    <p className="text-sm text-muted-foreground">{data.count} {identityStatus(status).toLowerCase()}</p>
    {data.rows.length === 0 ? <p className="py-8 text-sm text-muted-foreground">No documents in this queue.</p> : data.rows.map((row) => <IdentityReview key={row.id} row={row} />)}
    <div className="flex items-center justify-between"><Button aria-label="Previous page" variant="outline" disabled={page === 0} onClick={() => navigate({ search: { status, page: page - 1 } })}><ChevronLeft className="size-4" /></Button><p className="text-sm">Page {page + 1}</p><Button aria-label="Next page" variant="outline" disabled={(page + 1) * 20 >= data.count} onClick={() => navigate({ search: { status, page: page + 1 } })}><ChevronRight className="size-4" /></Button></div>
  </div>;
}

type ReviewRow = Awaited<ReturnType<typeof listIdentityReviews>>["rows"][number];
function IdentityReview({ row }: { row: ReviewRow }) {
  const qc = useQueryClient();
  const [note, setNote] = useState("");
  const [checked, setChecked] = useState(false);
  const [preview, setPreview] = useState<{ url: string; pdf: boolean; title: string } | null>(null);
  const [loading, setLoading] = useState(false);
  async function view(path: string, title: string) {
    setLoading(true);
    try {
      const result = await supabase.storage.from("kyc-documents").createSignedUrl(path, 300);
      if (result.error) throw result.error;
      setPreview({ url: result.data.signedUrl, pdf: path.endsWith(".pdf"), title });
    } catch (error) { toast.error(parseRpcError(error).message); } finally { setLoading(false); }
  }
  const review = useMutation({
    mutationFn: async (decision: "approved" | "reupload") => {
      if (decision === "approved" && !checked) throw new Error("Confirm that you checked the identity documents.");
      if (decision === "reupload" && note.trim().length < 3) throw new Error("Enter a reason for re-upload.");
      const result = await supabase.rpc("admin_review_identity", { _id: row.id, _decision: decision, _note: note.trim() });
      if (result.error) throw result.error;
    },
    onSuccess: () => { toast.success("Identity review saved"); void qc.invalidateQueries({ queryKey: ["identity-reviews"] }); void qc.invalidateQueries({ queryKey: ["identity"] }); void qc.invalidateQueries({ queryKey: ["notifications"] }); },
    onError: (error) => toast.error(parseRpcError(error).message),
  });
  return <article className="space-y-4 rounded-lg border border-border bg-card p-4">
    <div className="min-w-0 text-sm"><p className="break-words font-bold">{row.profiles?.full_name ?? "Player"} <span className="text-muted-foreground">@{row.profiles?.username ?? row.user_id}</span></p><p className="text-muted-foreground">{row.document_type === "passport" ? "Passport" : "National ID card"} · {new Date(row.created_at).toLocaleString()}</p></div>
    <div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" disabled={loading} onClick={() => view(row.front_path, row.document_type === "passport" ? "Passport" : "ID front")}><Eye className="size-4" />{row.document_type === "passport" ? "View passport" : "View front"}</Button>{row.back_path && <Button variant="outline" size="sm" disabled={loading} onClick={() => { if (row.back_path) void view(row.back_path, "ID back"); }}><Eye className="size-4" />View back</Button>}</div>
    {row.status === "pending" ? <>
      <Label htmlFor={`note-${row.id}`}>Review note</Label><Textarea id={`note-${row.id}`} value={note} maxLength={1000} disabled={review.isPending} onChange={(e) => setNote(e.target.value)} />
      <div className="flex items-start gap-2"><Checkbox id={`confirm-${row.id}`} checked={checked} disabled={review.isPending} onCheckedChange={(v) => setChecked(v === true)} /><Label htmlFor={`confirm-${row.id}`}>I checked the document and it matches the player's identity.</Label></div>
      <div className="flex flex-wrap gap-2"><Button size="sm" disabled={review.isPending || !checked} onClick={() => review.mutate("approved")}><Check className="size-4" />Approve identity</Button><Button size="sm" variant="outline" disabled={review.isPending || note.trim().length < 3} onClick={() => review.mutate("reupload")}>Request re-upload</Button></div>
    </> : <p className="break-words text-sm text-muted-foreground">{identityStatus(row.status)}{row.review_note ? ` · ${row.review_note}` : ""}</p>}
    <Dialog open={!!preview} onOpenChange={(open) => { if (!open) setPreview(null); }}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl"><DialogHeader><DialogTitle>{preview?.title}</DialogTitle></DialogHeader>{preview && (preview.pdf ? <iframe title={preview.title} src={preview.url} className="h-[60dvh] w-full" /> : <img src={preview.url} alt={preview.title} className="max-h-[65dvh] w-full object-contain" />)}</DialogContent></Dialog>
  </article>;
}