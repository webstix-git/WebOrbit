import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@/platform/data/use-query";
import { usePermission } from "@/platform/permissions/use-permission";
import { ErrorNote, PageSpinner } from "@/platform/layout/states";
import { RecordHeader, useEditable, ViewFields } from "@/platform/layout/detail-page";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useConfirm } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import { formatDate } from "@/lib/utils";
import { api, CYCLE_LABEL, money, type ClientService, type ClientServiceInput } from "../api";
import { ClientServiceFields, clientServiceProblem, CS_STATUS } from "./service-form";

const STATUS_TONE = { active: "green", paused: "amber", cancelled: "neutral" } as const;

export default function ClientServiceDetail() {
  const { id = "" } = useParams();
  const q = useQuery(
    () => Promise.all([api.clientService(id), api.organizations(), api.services(), api.domains()]),
    [id],
  );
  if (q.loading && !q.data) return <PageSpinner />;
  if (!q.data) return <ErrorNote error={q.error} />;
  const [row, orgs, services, domains] = q.data;
  return <Record row={row} orgs={orgs} services={services} domains={domains} reload={q.reload} />;
}

function toInput(r: ClientService): ClientServiceInput {
  const { id: _id, ...input } = r;
  return input;
}

function Record({
  row,
  orgs,
  services,
  domains,
  reload,
}: {
  row: ClientService;
  orgs: Awaited<ReturnType<typeof api.organizations>>;
  services: Awaited<ReturnType<typeof api.services>>;
  domains: Awaited<ReturnType<typeof api.domains>>;
  reload: () => Promise<void>;
}) {
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const canEdit = usePermission("services.edit");
  const canDelete = usePermission("services.delete");
  const edit = useEditable(toInput(row));
  const [busy, setBusy] = useState(false);
  const client = orgs.find((o) => o.id === row.organization_id);
  const service = services.find((s) => s.id === row.service_id);
  const domain = domains.find((d) => d.id === row.domain_id);
  const title = service?.name ?? "Client service";

  async function save() {
    const v = edit.draft!;
    const problem = clientServiceProblem(v);
    if (problem) return toast.error(problem);
    setBusy(true);
    try {
      await api.updateClientService(row.id, { ...v, notes: v.notes?.trim() || null });
      toast.success("Service saved.");
      edit.done();
      await reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    const ok = await confirm({
      title: `Remove ${title} from ${client?.name ?? "this client"}?`,
      message:
        "It disappears from lists and renewal reminders. It can be restored, and the audit log keeps every change.",
      confirmLabel: "Remove service",
    });
    if (!ok) return;
    setBusy(true);
    try {
      await api.removeClientService(row.id);
      toast.success("Service removed.");
      navigate("/admin/services");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <div className="max-w-4xl">
      <RecordHeader
        backTo="/admin/services"
        backLabel="Client services"
        title={title}
        badges={<Badge tone={STATUS_TONE[row.status]}>{CS_STATUS[row.status]}</Badge>}
        subtitle={
          client && (
            <Link to={`/admin/clients/${client.id}`} className="hover:underline">
              {client.name}
            </Link>
          )
        }
        mode={edit.editing ? "edit" : "view"}
        busy={busy}
        canEdit={canEdit}
        canDelete={canDelete}
        onEdit={edit.start}
        onCancel={() => void edit.cancel()}
        onSave={() => void save()}
        onDelete={() => void remove()}
      />
      <Card className="p-5">
        {edit.editing ? (
          <ClientServiceFields
            value={edit.draft!}
            onChange={edit.setDraft}
            orgs={orgs}
            services={services}
            domains={domains}
          />
        ) : (
          <ViewFields
            items={[
              { label: "Client", value: client?.name },
              { label: "Service", value: service?.name },
              { label: "Domain", value: domain?.name },
              { label: "Billing", value: CYCLE_LABEL[row.billing_cycle] },
              { label: "Price", value: money(row.price, row.currency) },
              { label: "Status", value: CS_STATUS[row.status] },
              { label: "Start date", value: row.start_date && formatDate(row.start_date) },
              { label: "Next renewal", value: row.next_renewal_on && formatDate(row.next_renewal_on) },
              { label: "End date", value: row.end_date && formatDate(row.end_date) },
              { label: "Internal notes", wide: true, value: row.notes },
            ]}
          />
        )}
      </Card>
    </div>
  );
}
