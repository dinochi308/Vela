import { useId } from 'react';

export interface VelaLogoProps {
  readonly className?: string;
  readonly title?: string;
  readonly decorative?: boolean;
}

export function VelaLogo({
  className = 'w-5 h-5',
  title = 'Vela',
  decorative = false,
}: VelaLogoProps) {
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
        <path
          d="M252 56 L257.3 86.7 L288 92 L257.3 97.3 L252 128 L246.7 97.3 L216 92 L246.7 86.7 Z"
          fill="#FFFFFF"
        />
        <path
          d="M386 131 L388.7 145.3 L403 148 L388.7 150.7 L386 165 L383.3 150.7 L369 148 L383.3 145.3 Z"
          fill="#F0F9FF"
          fillOpacity="0.95"
        />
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
    </svg>
  );
}
