import { PageHeader } from "@/platform/layout/states";
import { ActivityFeed } from "../components/messages/activity";

/** Latest activity across the SEO projects I can see (private messages only for WebStix staff). */
export default function ActivityPage() {
  return (
    <div>
      <PageHeader title="Activity" description="Latest messages, comments and files across your SEO projects." />
      <ActivityFeed />
    </div>
  );
}
