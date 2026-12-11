import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { CheckCircle2, Copy, Presentation, Rocket } from "lucide-react";
import { useMe } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { can } from "@/platform/permissions/can";
import { RecordHeader, ViewFields } from "@/platform/layout/detail-page";
import { ErrorNote, PageSpinner } from "@/platform/layout/states";
import { Badge } from "@/components/ui/badge";
import { Button, LinkButton } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Segmented } from "@/components/ui/field";
import { SummaryPanel } from "@/components/ui/summary-panel";
import { useConfirm } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import { api, STATUS_LABEL, type EstimateStatus } from "../api";
import { Investment } from "../components/investment";
import { canSeeCost, loadLookups, personName, placeOf, regenerateSlides, totalsOf, when } from "../data";
import { money, monthLabel } from "../lib/pricing";
import { STATUS_TONE } from "./estimates";

/** One estimate, read-only. Edit reopens the wizard; Approve turns it into a project and locks it. */
export default function EstimateDetail() {
  const { id = "" } = useParams();
  const me = useMe();
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const showCost = canSeeCost(me);
  const [busy, setBusy] = useState(false);
  const q = useQuery(async () => {
    const [e, lookups] = await Promise.all([api.estimate(id), loadLookups()]);
    const [orgs, costs] = await Promise.all([
      api.orgsByIds(e.organization_id ? [e.organization_id] : []),
      showCost ? api.itemCosts(e.seo_estimate_items.map((i) => i.id)) : Promise.resolve(null),
    ]);
    return { e, lookups, org: orgs[0] ?? null, costs };
  }, [id]);

  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <PageSpinner />;
  const { e, lookups, org, costs } = q.data;
  const approved = e.status === "approved";
  const canEdit = !approved && can(me, "seo_projects.edit");
  const canDelete = !approved && can(me, "seo_projects.delete");
  const canApprove = can(me, "seo_projects.approve");
  const totals = totalsOf(e);
  const client = org?.name ?? e.name;

  async function run(fn: () => Promise<unknown>, done: string) {
    setBusy(true);
    try {
      await fn();
      toast.success(done);
      await q.reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function changeStatus(status: EstimateStatus) {
    if (status === e.status) return;
    if (status === "approved") {
      const ok = await confirm({
        title: `Approve ${e.code}?`,
        message: "This creates the SEO project and locks the estimate. It cannot be edited or deleted afterwards.",
        confirmLabel: "Approve",
      });
      if (!ok) return;
    }
    await run(
      () => api.setStatus(e.id, status),
      status === "approved" ? "Approved. The project is ready." : `Marked ${STATUS_LABEL[status].toLowerCase()}.`,
    );
  }

  async function remove() {
    const ok = await confirm({
      title: `Delete ${e.code}?`,
      message: "The estimate and its proposal slides are removed.",
      confirmLabel: "Delete",
      tone: "danger",
    });
    if (!ok) return;
    setBusy(true);
    try {
      await api.deleteEstimate(e.id);
      toast.success(`${e.code} deleted.`);
      navigate("/admin/seo_projects");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  async function duplicate() {
    setBusy(true);
    try {
      const copy = await api.saveEstimate({
        brand_id: e.brand_id,
        market_id: e.market_id,
        organization_id: e.organization_id,
        name: e.organization_id ? "" : `${e.name} (copy)`,
        domain: e.domain ?? "",
        campaign_id: e.campaign_id,
        start_month: e.start_month,
        notes: e.notes ?? "",
        items: e.seo_estimate_items
          .filter((i) => i.product_id)
          .map((i) => ({ product_id: i.product_id!, term_months: i.term_months, start_offset: i.start_offset })),
      });
      await regenerateSlides(copy, me.display_name);
      toast.success("Copied as a new draft, at today's prices.");
      navigate(`/admin/seo_projects/${copy}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  const statuses: EstimateStatus[] = [
    "draft",
    "sent",
    "lost",
    ...(canApprove || approved ? (["approved"] as const) : []),
  ];

  return (
    <div>
      <RecordHeader
        backTo="/admin/seo_projects"
        backLabel="Estimates"
        title={client}
        subtitle={`${e.code} · ${placeOf(lookups, e.brand_id, e.market_id)}`}
        badges={<Badge tone={STATUS_TONE[e.status]}>{STATUS_LABEL[e.status]}</Badge>}
        mode="view"
        busy={busy}
        canEdit={canEdit}
        canDelete={canDelete}
        onEdit={() => navigate("edit")}
        onDelete={() => void remove()}
        extra={
          <>
            {can(me, "seo_projects.create") && (
              <Button variant="outline" disabled={busy} onClick={() => void duplicate()}>
                <Copy />
                Duplicate
              </Button>
            )}
            <LinkButton variant="outline" to="proposal">
              <Presentation />
              Proposal
            </LinkButton>
          </>
        }
      />

      {approved && e.seo_orders && (
        <Card className="mb-5 flex flex-wrap items-center justify-between gap-3 border-emerald-200 bg-emerald-50/60 p-4">
          <p className="flex items-center gap-2 text-sm text-emerald-900">
            <CheckCircle2 className="size-4" />
            Approved{e.approved_at ? ` on ${when(e.approved_at, me.timezone)}` : ""}. Project {e.seo_orders.code} is
            ready.
          </p>
          <LinkButton size="sm" to={`/admin/seo_projects/projects/${e.seo_orders.id}`}>
            <Rocket />
            Open project
          </LinkButton>
        </Card>
      )}

      <div className="grid items-start gap-5 xl:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-5">
          <Card>
            <CardHeader title="Details" />
            <div className="p-5">
              <ViewFields
                items={[
                  {
                    label: "Client",
                    value: org ? client : <span className="text-ink-500">No client · {e.name}</span>,
                  },
                  { label: "Domain", value: e.domain },
                  { label: "Market", value: placeOf(lookups, e.brand_id, e.market_id) },
                  { label: "Campaign", value: lookups.campaigns.find((c) => c.id === e.campaign_id)?.name },
                  { label: "Start month", value: monthLabel(e.start_month, 0, "long") },
                  { label: "Created by", value: personName(lookups, e.created_by) },
                  { label: "Created", value: when(e.created_at, me.timezone) },
                  { label: "Notes (staff only)", value: e.notes, wide: true },
                ]}
              />
            </div>
          </Card>
          {!approved && (canEdit || canApprove) && (
            <Card className="p-5">
              <p className="mb-3 text-sm font-medium text-ink-800">Status</p>
              <Segmented
                value={e.status}
                onChange={(v) => void changeStatus(v)}
                options={statuses.map((s) => ({ value: s, label: s === "approved" ? "Approve" : STATUS_LABEL[s] }))}
              />
            </Card>
          )}
          <Investment items={e.seo_estimate_items} startMonth={e.start_month} costs={costs} />
        </div>
        <SummaryPanel
          className="xl:sticky xl:top-20"
          title="Summary"
          lines={[
            { label: "Products", value: e.seo_estimate_items.length },
            ...(totals.oneTime ? [{ label: "One-time", value: money(totals.oneTime) }] : []),
            { label: "Contract total", value: money(totals.contractTotal) },
          ]}
          totalLabel="Per month"
          total={money(totals.monthly)}
          footer={
            !approved && canEdit ? (
              <Link to="edit" className="text-sm font-medium text-brand-700 hover:underline">
                Change products or terms
              </Link>
            ) : undefined
          }
        />
      </div>
    </div>
  );
}
