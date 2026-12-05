export function BrandMark({ size = 32, className = "" }: { size?: number; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 40 40" width={size} height={size} className={className}>
      <rect width="40" height="40" rx="11" fill="#c81e1e" />
      <path d="M10 11h20v5H22.5v14h-5V16H10z" fill="white" />
      <circle cx="29.5" cy="29" r="3" fill="#ffb606" />
    </svg>
  );
}
