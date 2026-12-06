// TEMPLATE detail page.
import { useParams } from "react-router-dom";
import { PageHeader } from "@/platform/layout/states";

export default function DetailPage() {
  const { id } = useParams();
  return <PageHeader title={`Item ${id}`} />;
}
