import { useId } from 'react';

export interface VelaLogoChristmasProps {
  readonly className?: string;
  readonly title?: string;
  readonly decorative?: boolean;
}

/**
 * Christmas variant of VelaLogo (r2 "大帽斜戴" final layout, per
 * christmas-theme-proposal.md §1). The sail-boat body is copied 1:1 from
 * VelaLogo; only the mast four-point star and the top-right small star are
 * removed (naturally covered by the hat). The hat's three elements are drawn
 * OUTSIDE the rounded-frame clip group so they can overhang the frame edge;
 * at the TopBar's 20px container the overflow is cropped by the viewBox,
 * matching header-preview-r2.svg. Hat body color follows --xmas-hat so
 * light/dark modes swap a single variable (#B3282D / #C93A40).
 */
export function VelaLogoChristmas({
  className = 'w-5 h-5',
  title = 'Vela',
  decorative = false,
}: VelaLogoChristmasProps) {
  const uid = useId().replace(/:/g, '');
  const bgId = `${uid}-bg`;
  const cyanId = `${uid}-cyan`;
  const violetId = `${uid}-violet`;
  const mainSailId = `${uid}-main-sail`;
  const aftSailId = `${uid}-aft-sail`;
  const orbitId = `${uid}-orbit`;
  const keelId = `${uid}-keel`;
  const starHaloId = `${uid}-star-halo`;
  const clipId = `${uid}-clip`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      fill="none"
      className={className}
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : title}
      aria-hidden={decorative ? true : undefined}
      focusable={decorative ? 'false' : undefined}
    >
      <defs>
        <linearGradient id={bgId} x1="24" y1="24" x2="488" y2="488" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#070B1A" />
          <stop offset="50%" stopColor="#0D1533" />
          <stop offset="100%" stopColor="#141E46" />
        </linearGradient>
        <radialGradient id={cyanId} cx="362" cy="148" r="235" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={violetId} cx="148" cy="384" r="245" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#8B5CF6" stopOpacity="0.30" />
          <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={mainSailId} x1="210" y1="98" x2="166" y2="376" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F8FAFC" />
          <stop offset="55%" stopColor="#BAE6FD" />
          <stop offset="100%" stopColor="#38BDF8" />
        </linearGradient>
        <linearGradient id={aftSailId} x1="296" y1="166" x2="334" y2="386" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#E0E7FF" />
          <stop offset="50%" stopColor="#A78BFA" />
          <stop offset="100%" stopColor="#4F46E5" />
        </linearGradient>
        <linearGradient id={orbitId} x1="68" y1="366" x2="444" y2="176" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7DD3FC" stopOpacity="0" />
          <stop offset="45%" stopColor="#BAE6FD" stopOpacity="0.65" />
          <stop offset="100%" stopColor="#7DD3FC" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={keelId} x1="128" y1="398" x2="368" y2="376" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#BAE6FD" stopOpacity="0.15" />
          <stop offset="50%" stopColor="#F8FAFC" stopOpacity="0.92" />
          <stop offset="100%" stopColor="#BAE6FD" stopOpacity="0.15" />
        </linearGradient>
        <radialGradient id={starHaloId} cx="252" cy="92" r="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#BAE6FD" stopOpacity="0.65" />
          <stop offset="100%" stopColor="#BAE6FD" stopOpacity="0" />
        </radialGradient>
        <clipPath id={clipId}>
          <rect x="18" y="18" width="476" height="476" rx="112" />
        </clipPath>
      </defs>

      <g clipPath={`url(#${clipId})`}>
        <rect x="18" y="18" width="476" height="476" rx="112" fill={`url(#${bgId})`} />
        <rect x="18" y="18" width="476" height="476" rx="112" fill={`url(#${cyanId})`} />
        <rect x="18" y="18" width="476" height="476" rx="112" fill={`url(#${violetId})`} />
        <path
          d="M68 366 Q268 336 444 176"
          stroke={`url(#${orbitId})`}
          strokeWidth="7"
          strokeLinecap="round"
        />
        <path
          d="M274 166 C374 218 392 316 324 386 Q284 292 274 166 Z"
          fill={`url(#${aftSailId})`}
          fillOpacity="0.95"
        />
        <path
          d="M246 98 C134 174 110 294 166 376 Q218 260 246 98 Z"
          fill={`url(#${mainSailId})`}
        />
        <path
          d="M128 398 Q248 418 368 376"
          stroke={`url(#${keelId})`}
          strokeWidth="9"
          strokeLinecap="round"
        />
        <circle cx="252" cy="92" r="56" fill={`url(#${starHaloId})`} />
        <circle cx="120" cy="148" r="5" fill="#FFFFFF" fillOpacity="0.92" />
        <circle cx="96" cy="276" r="3.6" fill="#BAE6FD" fillOpacity="0.9" />
        <circle cx="404" cy="314" r="4.4" fill="#DDD6FE" fillOpacity="0.92" />
        <circle cx="204" cy="428" r="3.4" fill="#93C5FD" fillOpacity="0.9" />
        <circle cx="344" cy="108" r="3" fill="#E0E7FF" fillOpacity="0.9" />
      </g>

      <rect
        x="20"
        y="20"
        width="472"
        height="472"
        rx="110"
        stroke="#BAE6FD"
        strokeOpacity="0.22"
        strokeWidth="3"
      />

      {/* r2 hat — outside the clip so it can overhang the frame edge.
          Geometry 1:1 from hat-r2-icon-light.svg / hat-r2-icon-dark.svg. */}
      <g>
        {/* Hat body: plump arc crossing the frame top, tip drooping right */}
        <path
          d="M150 108 C156 40 230 6 312 14 C396 24 446 92 452 186 C456 252 448 306 430 334 C402 320 396 268 402 210 C380 150 300 118 210 118 C190 116 168 112 150 108 Z"
          fill="var(--xmas-hat)"
        />
        {/* Fur brim: thick rounded band angled 20° across the upper right */}
        <rect x="120" y="122" width="300" height="54" rx="27" fill="#FFFFFF" transform="rotate(20 270 149)" />
        {/* Pom-pom */}
        <circle cx="444" cy="346" r="34" fill="#FFFFFF" />
      </g>
    </svg>
  );
}

function ChristmasSnowflake({
  cx,
  cy,
  r,
}: {
  readonly cx: number;
  readonly cy: number;
  readonly r: number;
}) {
  const d = r * 0.7;
  return (
    <g stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" opacity="0.75">
      <line x1={cx - r} y1={cy} x2={cx + r} y2={cy} />
      <line x1={cx} y1={cy - r} x2={cx} y2={cy + r} />
      <line x1={cx - d} y1={cy - d} x2={cx + d} y2={cy + d} />
      <line x1={cx - d} y1={cy + d} x2={cx + d} y2={cy - d} />
    </g>
  );
}

/**
 * Christmas empty-state art: minimal static line drawing of a pine tree on a
 * snow mound with two snowflakes (muted color, no animation) — replaces the
 * brand logo in the no-document empty state when style is christmas.
 */
export function ChristmasEmptyArt({ className = 'w-12 h-12' }: { readonly className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <g stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        {/* Pine tree: two stacked tiers + trunk */}
        <path d="M32 14 L24 28 L40 28 Z" />
        <path d="M27.5 24.5 L21 38 L43 38 Z" />
        <path d="M32 38 L32 45" />
        {/* Snow mound */}
        <path d="M8 51 Q20 45 32 51 Q44 57 56 51" />
        {/* Snow cap hints on the tiers */}
        <path d="M27 21 L30 22.5 L33 21" strokeWidth="1.2" opacity="0.8" />
        <path d="M25 33 L28 34.5 L31 33" strokeWidth="1.2" opacity="0.8" />
      </g>
      {/* Static snowflakes */}
      <ChristmasSnowflake cx={14} cy={22} r={3.4} />
      <ChristmasSnowflake cx={52} cy={30} r={3} />
      <ChristmasSnowflake cx={47} cy={13} r={2.4} />
    </svg>
  );
}
