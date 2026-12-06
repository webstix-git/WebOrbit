import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@/platform/data/use-query";
import { PageSpinner } from "@/platform/layout/states";
import { RecordHeader } from "@/platform/layout/detail-page";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { api, cleanDomainName, type OrgOption } from "../api";
import { DomainFields, domainProblem, emptyDomain } from "./domain-form";

/** New domain (a page: UI standard 4). ?client= preselects the client. */
export default function NewDomainPage() {
  const q = useQuery(() => api.organizations(), []);
  if (!q.data) return <PageSpinner />;
  return <NewDomainForm orgs={q.data} />;
}

function NewDomainForm({ orgs }: { orgs: OrgOption[] }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [params] = useSearchParams();
  const [value, setValue] = useState(() => emptyDomain(params.get("client") ?? ""));
  const [busy, setBusy] = useState(false);
  async function save() {
    const v = { ...value, name: cleanDomainName(value.name) };
    const problem = domainProblem(v);
    if (problem) return toast.error(problem);
    setBusy(true);
    try {
      const { id } = await api.create({
        ...v,
        registrar: v.registrar?.trim() || null,
        dns_provider: v.dns_provider?.trim() || null,
        notes: v.notes?.trim() || null,
      });
      toast.success(`Domain ${v.name} added.`);
      navigate(`/admin/domains/${id}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }
  return (
    <div className="max-w-4xl">
      <RecordHeader
        backTo="/admin/domains"
        backLabel="Domains"
        title="New domain"
        mode="create"
        saveLabel="Add domain"
        busy={busy}
        onCancel={() => navigate(-1)}
        onSave={() => void save()}
      />
      <Card className="p-5">
        <DomainFields value={value} onChange={setValue} organizations={orgs} />
      </Card>
    </div>
  );
}
