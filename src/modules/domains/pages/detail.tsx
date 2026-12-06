import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Trash2, UserRound, X } from "lucide-react";
import { useQuery } from "@/platform/data/use-query";
import { usePermission } from "@/platform/permissions/use-permission";
import { ErrorNote, PageHeader, PageSpinner } from "@/platform/layout/states";
import { Card, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { Select } from "@/components/ui/field";
import { api, cleanDomainName, type ContactOption, type Domain, type DomainContact, type OrgOption } from "../api";
import { DomainFields, domainProblem, ExpiryBadge } from "./domain-form";

export default function DomainDetail() {
  const { id = "" } = useParams();
  const q = useQuery(async () => {
    const [domain, orgs, links] = await Promise.all([api.domain(id), api.organizations(), api.domainContacts(id)]);
    return { domain, orgs, links, contacts: await api.contacts(domain.organization_id) };
  }, [id]);
  if (q.loading && !q.data) return <PageSpinner />;
  if (!q.data) return <ErrorNote error={q.error} />;
  const { domain, orgs, links, contacts } = q.data;
  return (
    <div className="max-w-4xl space-y-6">
      <Link to="/admin/domains" className="inline-flex items-center gap-1 text-sm text-ink-500 hover:text-ink-800">
        <ArrowLeft className="size-4" />
        Domains
      </Link>
      <DomainForm key={JSON.stringify(domain)} domain={domain} orgs={orgs} reload={q.reload} />
      <ContactsCard domainId={domain.id} links={links} contacts={contacts} reload={q.reload} />
    </div>
  );
}

function DomainForm({ domain, orgs, reload }: { domain: Domain; orgs: OrgOption[]; reload: () => Promise<void> }) {
  const navigate = useNavigate();
  const canEdit = usePermission("domains.edit");
  const canDelete = usePermission("domains.delete");
  const { id, deleted_at, last_renewed_at: _r, ...initial } = domain;
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const client = orgs.find((o) => o.id === domain.organization_id);

  async function save() {
    const v = { ...value, name: cleanDomainName(value.name) };
    const problem = domainProblem(v);
    if (problem) return setError(problem);
    setError(null);
    try {
      await api.update(id, {
        ...v,
        registrar: v.registrar?.trim() || null,
        dns_provider: v.dns_provider?.trim() || null,
        notes: v.notes?.trim() || null,
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
      void reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <>
      <PageHeader
        title={domain.name}
        description={client ? `Client: ${client.name}` : undefined}
        actions={canEdit ? <Button onClick={() => void save()}>{saved ? "Saved" : "Save changes"}</Button> : undefined}
      />
      <ErrorNote error={error} />
      <Card>
        <CardHeader title="Details" action={<ExpiryBadge date={domain.expires_on} />} />
        <div className="p-5">
          <DomainFields value={value} onChange={setValue} organizations={orgs} disabled={!canEdit} />
        </div>
        {canDelete && !deleted_at && (
          <div className="flex justify-end border-t border-ink-100 px-5 py-3">
            <Button variant="ghost" onClick={() => setConfirm(true)}>
              <Trash2 className="size-4" />
              Delete domain
            </Button>
          </div>
        )}
      </Card>
      {confirm && (
        <Dialog
          title="Delete this domain?"
          onClose={() => setConfirm(false)}
          footer={
            <>
              <Button variant="outline" onClick={() => setConfirm(false)}>
                Cancel
              </Button>
              <Button
                onClick={() =>
                  void api
                    .remove(id)
                    .then(() => navigate("/admin/domains"))
                    .catch((e: Error) => {
                      setError(e.message);
                      setConfirm(false);
                    })
                }
              >
                Delete
              </Button>
            </>
          }
        >
          <p className="text-sm text-ink-700">
            {domain.name} disappears from lists and renewal reminders. It can be restored, and the audit log keeps every
            change.
          </p>
        </Dialog>
      )}
    </>
  );
}

const ROLE_LABEL = { primary: "Primary", secondary: "Secondary", other: "Other" } as const;

function ContactsCard({
  domainId,
  links,
  contacts,
  reload,
}: {
  domainId: string;
  links: DomainContact[];
  contacts: ContactOption[];
  reload: () => Promise<void>;
}) {
  const canEdit = usePermission("domains.edit");
  const [pick, setPick] = useState("");
  const [role, setRole] = useState<DomainContact["role"]>("primary");
  const [error, setError] = useState<string | null>(null);
  const byId = new Map(contacts.map((c) => [c.id, c]));
  const free = contacts.filter((c) => !links.some((l) => l.contact_id === c.id));
  const run = (p: Promise<void>) =>
    p.then(
      () => {
        setPick("");
        setError(null);
        return reload();
      },
      (e: Error) => setError(e.message),
    );

  return (
    <Card>
      <CardHeader
        title="Contacts for this domain"
        icon={<UserRound className="size-4" />}
        description="Who at the client to ask about this domain. Contacts are managed on the client."
      />
      <ErrorNote error={error} />
      <ul className="divide-y divide-ink-100">
        {links.map((l) => {
          const c = byId.get(l.contact_id);
          return (
            <li key={l.contact_id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
              <span>
                <span className="font-medium text-ink-900">{c?.name || c?.email || "Contact"}</span>
                {c?.email && c.name && <span className="ml-2 text-ink-500">{c.email}</span>}
              </span>
              <span className="flex items-center gap-2">
                <Badge tone={l.role === "primary" ? "brand" : "neutral"}>{ROLE_LABEL[l.role]}</Badge>
                {canEdit && (
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label="Remove contact from domain"
                    onClick={() => void run(api.removeContact(domainId, l.contact_id))}
                  >
                    <X />
                  </Button>
                )}
              </span>
            </li>
          );
        })}
        {links.length === 0 && <li className="px-5 py-6 text-center text-sm text-ink-500">No contacts linked.</li>}
      </ul>
      {canEdit && free.length > 0 && (
        <div className="flex flex-wrap gap-2 border-t border-ink-100 px-5 py-3">
          <Select
            className="min-w-52 flex-1"
            aria-label="Contact"
            value={pick}
            onChange={(e) => setPick(e.target.value)}
          >
            <option value="">Add a contact…</option>
            {free.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name || c.email}
              </option>
            ))}
          </Select>
          <Select
            className="w-36"
            aria-label="Role"
            value={role}
            onChange={(e) => setRole(e.target.value as DomainContact["role"])}
          >
            {Object.entries(ROLE_LABEL).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </Select>
          <Button variant="outline" disabled={!pick} onClick={() => void run(api.addContact(domainId, pick, role))}>
            Add
          </Button>
        </div>
      )}
    </Card>
  );
}
