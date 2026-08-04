'use client'

// A template re-mounts on every navigation within the (protected) group, so the
// entrance animation replays on each screen change — a smooth fade/slide-in.
export default function ProtectedTemplate({ children }: { children: React.ReactNode }) {
  return <div className="animate-page-in h-full">{children}</div>
}
