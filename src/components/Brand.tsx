/** Fiscal mark: an "F" with a full stop, on the iris → emerald tile. */
export function BrandMark({ className = "size-8 rounded-[10px]" }: { className?: string }) {
  return (
    <span className={`brand-mark ${className}`} aria-hidden="true">
      <svg viewBox="0 0 32 32" className="size-[62%]">
        <g fill="none" stroke="currentColor" strokeWidth={3.6} strokeLinecap="round" strokeLinejoin="round">
          <path d="M10 25V7h11" />
          <path d="M10 16h8" />
        </g>
        <circle cx="22.5" cy="24.5" r="2.2" fill="currentColor" />
      </svg>
    </span>
  );
}
