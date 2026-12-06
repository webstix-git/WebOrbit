import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { X } from "lucide-react";
import { useQuery } from "@/platform/data/use-query";
import { usePermission } from "@/platform/permissions/use-permission";
import { ErrorNote, PageSpinner } from "@/platform/layout/states";
import { RecordHeader, useEditable, ViewFields } from "@/platform/layout/detail-page";
import { Card, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Combobox } from "@/components/ui/combobox";
import { useConfirm } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import { formatDate } from "@/lib/utils";
import {
  api,
  cleanDomainName,
  type ContactOption,
  type Domain,
  type DomainContact,
  type DomainInput,
  type OrgOption,
} from "../api";
import { DOMAIN_STATUS, DomainFields, domainProblem, ExpiryBadge } from "./domain-form";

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
      <DomainRecord domain={domain} orgs={orgs} reload={q.reload} />
      <ContactsCard domain={domain} links={links} contacts={contacts} reload={q.reload} />
    </div>
  );
}

function toInput(d: Domain): DomainInput {
  const { id: _i, deleted_at: _d, last_renewed_at: _r, ...input } = d;
  return input;
}

function DomainRecord({ domain, orgs, reload }: { domain: Domain; orgs: OrgOption[]; reload: () => Promise<void> }) {
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const canEdit = usePermission("domains.edit");
  const canDelete = usePermission("domains.delete");
  const edit = useEditable(toInput(domain));
  const [busy, setBusy] = useState(false);
  const client = orgs.find((o) => o.id === domain.organization_id);

  async function save() {
    const v = { ...edit.draft!, name: cleanDomainName(edit.draft!.name) };
    const problem = domainProblem(v);
    if (problem) return toast.error(problem);
    setBusy(true);
    try {
      await api.update(domain.id, {
        ...v,
        registrar: v.registrar?.trim() || null,
        dns_provider: v.dns_provider?.trim() || null,
        notes: v.notes?.trim() || null,
      });
      toast.success("Domain saved.");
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
      title: `Delete ${domain.name}?`,
      message:
        "It disappears from lists and renewal reminders. It can be restored, and the audit log keeps every change.",
      confirmLabel: "Delete domain",
    });
    if (!ok) return;
    setBusy(true);
    try {
      await api.remove(domain.id);
      toast.success(`${domain.name} deleted.`);
      navigate("/admin/domains");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <div>
      <RecordHeader
        backTo="/admin/domains"
        backLabel="Domains"
        title={domain.name}
        badges={<ExpiryBadge date={domain.expires_on} />}
        subtitle={
          client && (
            <Link to={`/admin/clients/${client.id}`} className="hover:underline">
              {client.name}
            </Link>
          )
        }
        mode={edit.editing ? "edit" : "view"}
        busy={busy}
        canEdit={canEdit && !domain.deleted_at}
        canDelete={canDelete && !domain.deleted_at}
        onEdit={edit.start}
        onCancel={() => void edit.cancel()}
        onSave={() => void save()}
        onDelete={() => void remove()}
      />
      <Card className="p-5">
        {edit.editing ? (
          <DomainFields value={edit.draft!} onChange={edit.setDraft} organizations={orgs} />
        ) : (
          <ViewFields
            items={[
              { label: "Client", value: client?.name },
              { label: "Status", value: DOMAIN_STATUS[domain.status] },
              { label: "Registrar", value: domain.registrar },
              { label: "Expires on", value: domain.expires_on && formatDate(domain.expires_on) },
              { label: "Auto-renew", value: domain.auto_renew === null ? "Unknown" : domain.auto_renew ? "Yes" : "No" },
              { label: "DNS hosted at", value: domain.dns_provider },
              { label: "Internal notes", wide: true, value: domain.notes },
            ]}
          />
        )}
      </Card>
    </div>
  );
}

const nameOf = (c?: ContactOption) => c?.name || c?.email || "Contact";
const ROLE_LABEL = { primary: "Primary", secondary: "Secondary", other: "Other" } as const;

function ContactsCard({
  domain,
  links,
  contacts,
  reload,
}: {
  domain: Domain;
  links: DomainContact[];
  contacts: ContactOption[];
  reload: () => Promise<void>;
}) {
  const canEdit = usePermission("domains.edit");
  const toast = useToast();
  const confirm = useConfirm();
  const [pick, setPick] = useState("");
  const [role, setRole] = useState<DomainContact["role"]>("primary");
  const byId = new Map(contacts.map((c) => [c.id, c]));
  const free = contacts.filter((c) => !links.some((l) => l.contact_id === c.id));
  async function run(p: Promise<void>, message: string) {
    try {
      await p;
      toast.success(message);
      setPick("");
      await reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  }
  async function unlink(contactId: string) {
    const ok = await confirm({
      title: `Remove ${nameOf(byId.get(contactId))} from ${domain.name}?`,
      message: "The contact stays on the client; only the link to this domain is removed.",
      confirmLabel: "Remove",
    });
    if (ok) await run(api.removeContact(domain.id, contactId), "Contact removed from domain.");
  }

  return (
    <Card>
      <CardHeader
        title="Contacts for this domain"
        description="Who at the client to ask about this domain. Contacts are managed on the client."
      />
      <ul className="divide-y divide-ink-100">
        {links.map((l) => {
          const c = byId.get(l.contact_id);
          return (
            <li key={l.contact_id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
              <span>
                <span className="font-medium text-ink-900">{nameOf(c)}</span>
                {c?.email && c.name && <span className="ml-2 text-ink-500">{c.email}</span>}
              </span>
              <span className="flex items-center gap-2">
                <Badge tone={l.role === "primary" ? "brand" : "neutral"}>{ROLE_LABEL[l.role]}</Badge>
                {canEdit && (
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label="Remove contact from domain"
                    onClick={() => void unlink(l.contact_id)}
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
          <Combobox
            className="min-w-52 flex-1"
            aria-label="Contact"
            placeholder="Add a contact…"
            options={free.map((c) => ({
              value: c.id,
              label: c.name || c.email || "Contact",
              hint: c.name ? (c.email ?? undefined) : undefined,
            }))}
            value={pick}
            onChange={setPick}
          />
          <Combobox
            className="w-36"
            aria-label="Role"
            clearable={false}
            options={Object.entries(ROLE_LABEL).map(([value, label]) => ({ value, label }))}
            value={role}
            onChange={(v) => v && setRole(v as DomainContact["role"])}
          />
          <Button
            variant="outline"
            disabled={!pick}
            onClick={() => void run(api.addContact(domain.id, pick, role), "Contact linked.")}
          >
            Add
          </Button>
        </div>
      )}
    </Card>
  );
}
