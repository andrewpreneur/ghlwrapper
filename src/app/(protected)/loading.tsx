// Shown instantly while a server-rendered screen fetches its data — improves
// perceived speed by giving immediate feedback on navigation.
export default function Loading() {
  return (
    <div className="flex h-full min-h-[60vh] items-center justify-center">
      <div className="flex flex-col items-center gap-3 animate-fade-in">
        <div className="h-8 w-8 rounded-full border-2 border-gray-200 border-t-[#171717] animate-spin" />
        <p className="text-sm text-gray-400">Loading…</p>
      </div>
    </div>
  )
}
