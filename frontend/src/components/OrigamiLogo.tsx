/** Compact origami bird mark — use only in title bar, never as watermark. */
export function OrigamiLogo({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden
      className="origami-logo"
    >
      <defs>
        <linearGradient id="ob1" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#a78bfa" />
          <stop offset="100%" stopColor="#6366f1" />
        </linearGradient>
        <linearGradient id="ob2" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0%" stopColor="#22d3ee" />
          <stop offset="100%" stopColor="#34d399" />
        </linearGradient>
        <linearGradient id="ob3" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#fbbf24" />
          <stop offset="100%" stopColor="#fb923c" />
        </linearGradient>
      </defs>
      <path d="M4 18 L16 6 L20 14 Z" fill="url(#ob1)" opacity="0.95" />
      <path d="M16 6 L28 14 L20 14 Z" fill="url(#ob2)" opacity="0.95" />
      <path d="M10 18 L16 26 L22 18 L16 14 Z" fill="url(#ob3)" opacity="0.9" />
      <path d="M16 14 L28 14 L22 22 Z" fill="#818cf8" opacity="0.85" />
      <path d="M4 18 L10 18 L16 14 Z" fill="#2dd4bf" opacity="0.8" />
    </svg>
  )
}
