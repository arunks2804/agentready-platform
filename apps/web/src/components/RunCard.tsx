import { Lightbulb, FileText, Search } from "lucide-react";
import { Link } from "react-router-dom";
import type { Run } from "../api/client";
import { ago, money } from "../format";
import { stageNameIn } from "../stages";
import { Avatar, MiniRail, StatusPill } from "./ui";

const KIND: Record<string, string> = { product: "New product", initiative: "Initiative", feature: "Feature", change: "Change", bug: "Bug fix" };
const START: Record<string, string> = { idea: "researched", brief: "straight to PRD", prd: "from a PRD", bug: "from a bug report" };
const MODE: Record<string, string> = { review: "Review each stage", autopilot: "Autopilot", custom: "Custom pauses" };

export function RunCard({ run, quiet = false }: { run: Run; quiet?: boolean }) {
  const Icon = run.start_from === "idea" ? Search : run.start_from === "brief" ? Lightbulb : FileText;
  return (
    <Link to={`/runs/${run.id}`} className="card run-card" style={quiet ? { background: "var(--surface-2)" } : undefined}>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <StatusPill status={run.paused ? "paused" : run.status} />
        <span className="tiny muted">{ago(run.created_at)}</span>
      </div>
      <div>
        <div className="run-card-title">{run.title}</div>
        <div className="small muted" style={{ marginTop: 4 }}>
          {run.status === "completed" ? "Finished at" : "At"} <b style={{ color: "var(--ink-2)", fontWeight: 500 }}>{stageNameIn(run.flow, run.current_stage)}</b> · {MODE[run.mode] ?? run.mode}
        </div>
      </div>
      <MiniRail current={run.current_stage} status={run.status} flow={run.flow} />
      <div className="row tiny muted">
        <Avatar name={run.created_by} size={20} />
        <span>{run.created_by}</span>
        <span>·</span>
        <Icon size={12} aria-hidden /> <span>{KIND[run.scope?.kind ?? "feature"]} · {START[run.start_from]}</span>
        <span className="num" style={{ marginLeft: "auto" }}>
          {money(run.cost_usd)}
        </span>
      </div>
    </Link>
  );
}
