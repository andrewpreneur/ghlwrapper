'use client'
import { X } from 'lucide-react'

export const WALKTHROUGH_VIDEO_URL =
  'https://assets.cdn.filesafe.space/VKlUMf4y6woZA58eR1bV/media/6a595b4ba3791820f850e62b.mp4'

export function VideoWalkthroughModal({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div className="relative w-full max-w-3xl" onClick={(e) => e.stopPropagation()}>
        <button
          onClick={onClose}
          className="absolute -top-9 right-0 flex items-center gap-1 text-sm text-white/80 hover:text-white"
        >
          <X className="h-5 w-5" /> Close
        </button>
        <div className="overflow-hidden rounded-2xl bg-black shadow-2xl">
          {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
          <video
            src={WALKTHROUGH_VIDEO_URL}
            controls
            autoPlay
            playsInline
            className="max-h-[80vh] w-full"
          />
        </div>
        <p className="mt-3 text-center text-sm font-semibold text-white">Simply SaaS Walkthrough</p>
      </div>
    </div>
  )
}
