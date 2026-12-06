import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Globe, Layers, Mail, Phone, Plus, Star, Trash2, Users } from "lucide-react";
import { useQuery } from "@/platform/data/use-query";
import { usePermission } from "@/platform/permissions/use-permission";
import { useMe } from "@/platform/auth/session";
import { ErrorNote, PageHeader, PageSpinner } from "@/platform/layout/states";
import { Card, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { formatDate } from "@/lib/utils";
import { api, blankToNull, contactName, type Brand, type Contact, type Market, type Organization } from "../api";
import { OrganizationFields, organizationProblem } from "./org-form";
import { ContactDialog } from "./contact-dialog";

export default function ClientDetail() {
  const { id = "" } = useParams();
  const q = useQuery(() => Promise.all([api.organization(id), api.brands(), api.markets(), api.contacts(id)]), [id]);
  if (q.loading && !q.data) return <PageSpinner />;
  if (!q.data) return <ErrorNote error={q.error} />;
  const [org, brands, markets, contacts] = q.data;
  return (
    <div className="max-w-4xl space-y-6">
      <Link to="/admin/clients" className="inline-flex items-center gap-1 text-sm text-ink-500 hover:text-ink-800">
        <ArrowLeft className="size-4" />
        Clients
      </Link>
      <ClientForm key={JSON.stringify(org)} org={org} brands={brands} markets={markets} reload={q.reload} />
      <ContactsCard orgId={org.id} contacts={contacts} reload={q.reload} />
    </div>
  );
}

function ClientForm({
  org,
  brands,
  markets,
  reload,
}: {
  org: Organization;
  brands: Brand[];
  markets: Market[];
  reload: () => Promise<void>;
}) {
  const me = useMe();
  const navigate = useNavigate();
  const canEdit = usePermission("clients.edit");
  const canDelete = usePermission("clients.delete");
  const { id, deleted_at, created_at, ...initial } = org;
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const seesBothBrands = me.kind === "staff" && me.brand_id === "webstix";
  const brandName = brands.find((b) => b.id === org.brand_id)?.name ?? org.brand_id;
  const marketName = markets.find((m) => m.id === org.market_id)?.name;

  async function save() {
    const problem = organizationProblem(value);
    if (problem) return setError(problem);
    setError(null);
    try {
      await api.updateOrganization(id, blankToNull({ ...value, name: value.name.trim() }));
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
      void reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }
  async function remove() {
    try {
      await api.deleteOrganization(id);
      navigate("/admin/clients");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setConfirmDelete(false);
    }
  }

  return (
    <>
      <PageHeader
        title={org.name}
        description={[brandName, marketName, `added ${formatDate(created_at.slice(0, 10))}`]
          .filter(Boolean)
          .join(" · ")}
        actions={
          <>
            {me.modules.includes("domains") && (
              <Button variant="outline" onClick={() => navigate(`/admin/domains?client=${id}`)}>
                <Globe className="size-4" />
                Domains
              </Button>
            )}
            {me.modules.includes("services") && (
              <Button variant="outline" onClick={() => navigate(`/admin/services?client=${id}`)}>
                <Layers className="size-4" />
                Services
              </Button>
            )}
            {canEdit && <Button onClick={() => void save()}>{saved ? "Saved" : "Save changes"}</Button>}
          </>
        }
      />
      {deleted_at && <ErrorNote error={`This client was deleted on ${formatDate(deleted_at.slice(0, 10))}.`} />}
      <ErrorNote error={error} />
      <Card>
        <CardHeader title="Details" action={org.needs_review ? <Badge tone="amber">Needs review</Badge> : undefined} />
        <div className="p-5">
          <OrganizationFields
            value={value}
            onChange={setValue}
            brands={seesBothBrands ? brands : brands.filter((b) => b.id === org.brand_id)}
            markets={markets}
            disabled={!canEdit}
          />
        </div>
        {canDelete && !deleted_at && (
          <div className="flex justify-end border-t border-ink-100 px-5 py-3">
            <Button variant="ghost" onClick={() => setConfirmDelete(true)}>
              <Trash2 className="size-4" />
              Delete client
            </Button>
          </div>
        )}
      </Card>
      {confirmDelete && (
        <Dialog
          title="Delete this client?"
          onClose={() => setConfirmDelete(false)}
          footer={
            <>
              <Button variant="outline" onClick={() => setConfirmDelete(false)}>
                Cancel
              </Button>
              <Button onClick={() => void remove()}>Delete</Button>
            </>
          }
        >
          <p className="text-sm text-ink-700">
            {org.name} disappears from lists. Nothing is lost: a Super Admin can restore it, and the audit log keeps
            every change.
          </p>
        </Dialog>
      )}
    </>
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
        icon={<Users className="size-4" />}
        description="People at this client. The primary contact gets renewal and account emails."
        action={
          canEdit ? (
            <Button size="sm" variant="outline" onClick={() => setEditing("new")}>
              <Plus className="size-4" />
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
        <ContactDialog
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
