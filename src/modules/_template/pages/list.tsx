// TEMPLATE list page: query through Supabase (RLS filters rows), show a table, link to detail.
import { Link } from "react-router-dom";
import { supabase } from "@/platform/supabase";
import { useQuery, unwrap } from "@/platform/data/use-query";
import { Can } from "@/platform/permissions/use-permission";
import { ErrorNote, PageHeader, PageSpinner } from "@/platform/layout/states";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

interface Item {
  id: string;
  name: string;
  brand_id: string;
  created_at: string;
}

export default function ListPage() {
  // Always list columns explicitly; never select("*") (docs/engineering/database.md).
  const q = useQuery(
    () =>
      supabase
        .from("template_items")
        .select("id, name, brand_id, created_at")
        .order("created_at", { ascending: false })
        .then(unwrap) as Promise<Item[]>,
    [],
  );
  if (q.loading && !q.data) return <PageSpinner />;
  return (
    <div>
      <PageHeader
        title="Template items"
        actions={
          <Can perm="template_items.create">
            <Button>New item</Button>
          </Can>
        }
      />
      <ErrorNote error={q.error} />
      <Card className="divide-y divide-ink-100">
        {q.data?.map((i) => (
          <Link key={i.id} to={i.id} className="block px-5 py-3 text-sm hover:bg-ink-50">
            {i.name}
          </Link>
        ))}
      </Card>
    </div>
  );
}
