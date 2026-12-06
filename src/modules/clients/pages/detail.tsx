import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Globe, Layers, Mail, Phone, Plus, Star } from "lucide-react";
import { useQuery } from "@/platform/data/use-query";
import { usePermission } from "@/platform/permissions/use-permission";
import { useMe } from "@/platform/auth/session";
import { ErrorNote, PageSpinner } from "@/platform/layout/states";
import { RecordHeader, useEditable, ViewFields } from "@/platform/layout/detail-page";
import { Card, CardHeader } from "@/components/ui/card";
import { Button, LinkButton } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, useTabParam } from "@/components/ui/tabs";
import { useConfirm } from "@/components/ui/confirm";
import { useToast } from "@/components/ui/toast";
import { formatDate } from "@/lib/utils";
import {
  api,
  blankToNull,
  contactName,
  type Brand,
  type Contact,
  type Market,
  type Organization,
  type OrganizationInput,
} from "../api";
import { OrganizationFields, organizationProblem } from "./org-form";
import { ContactSheet } from "./contact-sheet";

const TABS = ["overview", "contacts"] as const;

export default function ClientDetail() {
  const { id = "" } = useParams();
  const q = useQuery(() => Promise.all([api.organization(id), api.brands(), api.markets(), api.contacts(id)]), [id]);
  if (q.loading && !q.data) return <PageSpinner />;
  if (!q.data) return <ErrorNote error={q.error} />;
  const [org, brands, markets, contacts] = q.data;
  return <ClientRecord org={org} brands={brands} markets={markets} contacts={contacts} reload={q.reload} />;
}

function toInput(org: Organization): OrganizationInput {
  const { id: _id, deleted_at: _d, created_at: _c, ...input } = org;
  return input;
}

function ClientRecord({
  org,
  brands,
  markets,
  contacts,
  reload,
}: {
  org: Organization;
  brands: Brand[];
  markets: Market[];
  contacts: Contact[];
  reload: () => Promise<void>;
}) {
  const me = useMe();
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();
  const canEdit = usePermission("clients.edit");
  const canDelete = usePermission("clients.delete");
  const [tab, setTab] = useTabParam(TABS);
  const edit = useEditable(toInput(org));
  const [busy, setBusy] = useState(false);
  const seesBothBrands = me.kind === "staff" && me.brand_id === "webstix";
  const brandName = brands.find((b) => b.id === org.brand_id)?.name ?? org.brand_id;
  const marketName = markets.find((m) => m.id === org.market_id)?.name;

  async function save() {
    const value = edit.draft!;
    const problem = organizationProblem(value);
    if (problem) return toast.error(problem);
    setBusy(true);
    try {
      await api.updateOrganization(org.id, blankToNull({ ...value, name: value.name.trim() }));
      toast.success("Client saved.");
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
      title: `Delete ${org.name}?`,
      message:
        "The client disappears from lists. Nothing is lost: a Super Admin can restore it, and the audit log keeps every change.",
      confirmLabel: "Delete client",
    });
    if (!ok) return;
    setBusy(true);
    try {
      await api.deleteOrganization(org.id);
      toast.success(`${org.name} deleted.`);
      navigate("/admin/clients");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <div className="max-w-4xl">
      <RecordHeader
        backTo="/admin/clients"
        backLabel="Clients"
        title={org.name}
        badges={
          <>
            <Badge tone={org.status === "active" ? "green" : "neutral"} className="capitalize">
              {org.status}
            </Badge>
            {org.needs_review && <Badge tone="amber">Needs review</Badge>}
          </>
        }
        subtitle={[brandName, marketName, `added ${formatDate(org.created_at.slice(0, 10))}`]
          .filter(Boolean)
          .join(" · ")}
        mode={edit.editing ? "edit" : "view"}
        busy={busy}
        canEdit={canEdit && !org.deleted_at}
        canDelete={canDelete && !org.deleted_at}
        onEdit={() => {
          setTab("overview");
          edit.start();
        }}
        onCancel={() => void edit.cancel()}
        onSave={() => void save()}
        onDelete={() => void remove()}
        extra={
          <>
            {me.modules.includes("domains") && (
              <LinkButton variant="outline" to={`/admin/domains?client=${org.id}`}>
                <Globe />
                Domains
              </LinkButton>
            )}
            {me.modules.includes("services") && (
              <LinkButton variant="outline" to={`/admin/services?client=${org.id}`}>
                <Layers />
                Services
              </LinkButton>
            )}
          </>
        }
      />
      {org.deleted_at && <ErrorNote error={`This client was deleted on ${formatDate(org.deleted_at.slice(0, 10))}.`} />}
      {!edit.editing && (
        <Tabs
          items={[
            { value: "overview", label: "Overview" },
            { value: "contacts", label: "Contacts", count: contacts.length },
          ]}
          value={tab}
          onChange={setTab}
        />
      )}
      {edit.editing ? (
        <Card className="p-5">
          <OrganizationFields
            value={edit.draft!}
            onChange={edit.setDraft}
            brands={seesBothBrands ? brands : brands.filter((b) => b.id === org.brand_id)}
            markets={markets}
          />
        </Card>
      ) : tab === "overview" ? (
        <Card className="p-5">
          <ViewFields
            items={[
              { label: "Company", value: brandName, hidden: !seesBothBrands },
              { label: "Market", value: marketName },
              { label: "Type", value: org.kind === "partner" ? "Partner" : "Direct client" },
              { label: "Status", value: org.status === "active" ? "Active" : "Inactive" },
              { label: "Phone", value: org.phone },
              {
                label: "Website",
                value: org.website && (
                  <a href={org.website} target="_blank" rel="noreferrer" className="text-brand-700 hover:underline">
                    {org.website}
                  </a>
                ),
              },
              {
                label: "Address",
                wide: true,
                value:
                  org.address_line1 || org.city || org.region || org.postal_code
                    ? [
                        org.address_line1,
                        [org.city, org.region, org.postal_code].filter(Boolean).join(", "),
                        org.country,
                      ]
                        .filter(Boolean)
                        .join("\n")
                    : null,
              },
              { label: "Internal notes", wide: true, value: org.notes },
            ]}
          />
        </Card>
      ) : (
        <ContactsCard orgId={org.id} contacts={contacts} reload={reload} />
      )}
    </div>
  );
}

function ContactsCard({
  orgId,
  contacts,
  reload,
}: {
  orgId: string;
  contacts: Contact[];
  reload: () => Promise<void>;
}) {
  const canEdit = usePermission("clients.edit");
  const [editing, setEditing] = useState<Contact | "new" | null>(null);
  return (
    <Card>
      <CardHeader
        title="Contacts"
        description="People at this client. The primary contact gets renewal and account emails."
        action={
          canEdit ? (
            <Button size="sm" onClick={() => setEditing("new")}>
              <Plus />
              Add contact
            </Button>
          ) : undefined
        }
      />
      <ul className="divide-y divide-ink-100">
        {contacts.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
            <div className="min-w-0">
              <p className="flex items-center gap-2 text-sm font-medium text-ink-900">
                {contactName(c)}
                {c.is_primary && (
                  <Badge tone="brand">
                    <Star />
                    Primary
                  </Badge>
                )}
                {c.profile_id && <Badge tone="blue">Has login</Badge>}
              </p>
              <p className="mt-0.5 flex flex-wrap gap-x-4 text-xs text-ink-500">
                {c.job_title && <span>{c.job_title}</span>}
                {c.email && (
                  <span className="inline-flex items-center gap-1">
                    <Mail className="size-3" />
                    {c.email}
                  </span>
                )}
                {(c.phone || c.mobile) && (
                  <span className="inline-flex items-center gap-1">
                    <Phone className="size-3" />
                    {c.phone || c.mobile}
                  </span>
                )}
              </p>
            </div>
            {canEdit && (
              <Button size="sm" variant="ghost" onClick={() => setEditing(c)}>
                Edit
              </Button>
            )}
          </li>
        ))}
        {contacts.length === 0 && <li className="px-5 py-8 text-center text-sm text-ink-500">No contacts yet.</li>}
      </ul>
      {editing && (
        <ContactSheet
          orgId={orgId}
          contact={editing === "new" ? null : editing}
          isFirst={contacts.length === 0}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void reload();
          }}
        />
      )}
    </Card>
  );
}
