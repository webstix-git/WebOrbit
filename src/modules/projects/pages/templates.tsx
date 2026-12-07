import { Link } from "react-router-dom";
import { Plus } from "lucide-react";
import { useAuth } from "@/platform/auth/session";
import { useQuery } from "@/platform/data/use-query";
import { PageHeader } from "@/platform/layout/states";
import { LinkButton } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { DataTable, type Column } from "@/components/ui/data-table";
import { formatShort } from "@/lib/utils";
import { api, type Template } from "../api";
import { TYPES } from "../lib";

/** Project templates: the deliverables a new project starts with. */
export default function TemplatesPage() {
  const { me } = useAuth();
  const q = useQuery(() => api.templates(), []);
  const rows = (q.data ?? []).filter((t) => t.brand_id === me!.brand_id);
  const columns: Column<Template>[] = [
    {
      key: "name",
      header: "Template",
      sortValue: (t) => t.name,
      render: (t) => (
        <>
          <Link to={t.id} className="font-medium text-ink-900 hover:underline">
            {t.name}
          </Link>
          {t.description && <span className="block text-xs text-ink-500">{t.description}</span>}
        </>
      ),
    },
    {
      key: "type",
      header: "For",
      sortValue: (t) => t.type ?? "",
      render: (t) => (
        <span className="flex items-center gap-1.5">
          {t.type ? TYPES[t.type] : "Any type"}
          {t.is_default && <Badge tone="brand">Default</Badge>}
        </span>
      ),
    },
    {
      key: "items",
      header: "Deliverables",
      align: "right",
      sortValue: (t) => t.project_template_items.length,
      render: (t) => t.project_template_items.length,
    },
    {
      key: "estimate",
      header: "Estimate",
      align: "right",
      sortValue: (t) => t.project_template_items.reduce((a, i) => a + i.estimate_minutes, 0),
      render: (t) => formatShort(t.project_template_items.reduce((a, i) => a + i.estimate_minutes, 0)),
    },
    {
      key: "active",
      header: "Active",
      sortValue: (t) => Number(t.is_active),
      render: (t) => <Badge tone={t.is_active ? "green" : "neutral"}>{t.is_active ? "Active" : "Inactive"}</Badge>,
    },
  ];
  return (
    <div>
      <PageHeader
        title="Project templates"
        description="The deliverables (by stage) a new project starts with"
        primaryAction={
          <LinkButton to="new">
            <Plus />
            New template
          </LinkButton>
        }
      />
      <DataTable
        rows={rows}
        columns={columns}
        rowKey={(t) => t.id}
        rowHref={(t) => t.id}
        searchText={(t) => `${t.name} ${t.description ?? ""}`}
        defaultSort={{ key: "name", dir: "asc" }}
        loading={q.loading}
        error={q.error}
        emptyText="No templates yet."
      />
    </div>
  );
}
