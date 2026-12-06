import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@/platform/data/use-query";
import { PageSpinner } from "@/platform/layout/states";
import { RecordHeader } from "@/platform/layout/detail-page";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { api, type Option, type Service } from "../api";
import { ClientServiceFields, clientServiceProblem, emptyClientService } from "./service-form";

/** Add a service to a client (a page: UI standard 4). ?client= preselects the client. */
export default function NewClientServicePage() {
  const q = useQuery(() => Promise.all([api.organizations(), api.services(), api.domains()]), []);
  if (!q.data) return <PageSpinner />;
  const [orgs, services, domains] = q.data;
  return <NewForm orgs={orgs} services={services} domains={domains} />;
}

function NewForm({
  orgs,
  services,
  domains,
}: {
  orgs: Option[];
  services: Service[];
  domains: (Option & { organization_id: string })[];
}) {
  const navigate = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const [value, setValue] = useState(() => emptyClientService(params.get("client") ?? ""));
  const [busy, setBusy] = useState(false);
  async function save() {
    const problem = clientServiceProblem(value);
    if (problem) return toast.error(problem);
    setBusy(true);
    try {
      const { id } = await api.createClientService({ ...value, notes: value.notes?.trim() || null });
      toast.success("Service added to the client.");
      navigate(`/admin/services/${id}`);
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
        title="New client service"
        mode="create"
        saveLabel="Add service"
        busy={busy}
        onCancel={() => navigate(-1)}
        onSave={() => void save()}
      />
      <Card className="p-5">
        <ClientServiceFields
          value={value}
          onChange={setValue}
          orgs={orgs}
          services={services}
          domains={domains}
          isNew
        />
      </Card>
    </div>
  );
}
