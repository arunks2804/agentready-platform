import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Globe } from "lucide-react";
import type { MRDOutput } from "../api/client";
import type { TemplatedMRD } from "../api/mrd";
import { useSession } from "../session";
import { useToast } from "../toast";

/** After an MRD: offers to add its new markets and personas to the run's product, so the next MRD starts from them. */
export function MrdToProduct({ runId, out }: { runId: string; out: MRDOutput }) {
  const { api, has } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const run = useQuery({ queryKey: ["run", runId], queryFn: () => api.getRun(runId) });
  const pid = run.data?.product_id ?? "";
  const product = useQuery({ queryKey: ["product", pid], queryFn: () => api.getProduct(pid), enabled: !!pid });
  const save = useMutation({
    mutationFn: (body: { markets: string[]; personas: { name: string; segment: string; summary?: string }[] }) => api.setProductStandards(pid, body),
    onSuccess: (p) => (qc.setQueryData(["product", pid], p), toast(`Added to ${p.name}. The next MRD starts from them.`)),
    onError: (e) => toast(e instanceof Error ? e.message : String(e)),
  });
  const p = product.data;
  if (!p || !has("pm") || out.template?.id !== "mrd") return null;
  const m = out.mrd as unknown as TemplatedMRD;
  const have = new Set((p.markets ?? []).map((x) => x.toLowerCase()));
  const markets = (m.market_entry?.markets ?? []).map((x) => x.market).filter((x) => !have.has(x.toLowerCase()));
  const known = new Set((p.personas ?? []).map((x) => x.name.toLowerCase()));
  const personas = (m.personas?.personas ?? []).filter((x) => !x.reused && !known.has(x.name.toLowerCase()));
  if (!markets.length && !personas.length) return null;
  const what = [markets.length ? `${markets.length} market${markets.length > 1 ? "s" : ""} (${markets.join(", ")})` : "", personas.length ? `${personas.length} persona${personas.length > 1 ? "s" : ""}` : ""].filter(Boolean).join(" and ");
  return (
    <div className="notice row" role="status" style={{ gap: 10, marginTop: 16 }}>
      <Globe size={15} aria-hidden />
      <span className="grow small">This MRD adds {what} that {p.name} doesn't have yet.</span>
      <button
        type="button"
        className="btn btn-sm"
        disabled={save.isPending}
        onClick={() =>
          save.mutate({
            markets: [...(p.markets ?? []), ...markets],
            personas: [...(p.personas ?? []), ...personas.map((x) => ({ name: x.name, segment: x.segment, summary: x.role }))].slice(0, 20),
          })
        }
      >
        Add to {p.name}
      </button>
    </div>
  );
}
