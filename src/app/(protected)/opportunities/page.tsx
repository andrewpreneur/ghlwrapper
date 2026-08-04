import { OpportunitiesClient } from '@/components/opportunities/OpportunitiesClient'

// Server component — the board itself is client-rendered and fetches from
// /api/opportunities (all CRM access stays server-side behind that route).
export default function OpportunitiesPage() {
  return <OpportunitiesClient />
}
