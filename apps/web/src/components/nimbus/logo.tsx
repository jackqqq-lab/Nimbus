import { useId } from "react";

export function Logo({ className }: { className?: string }) {
  const mask = useId();
  return (
    <svg viewBox="11 -3 100 100" aria-hidden="true" className={className}>
      <defs>
        <mask id={mask}>
          <rect x="0" y="-10" width="130" height="120" fill="#fff" />
          <circle cx="60" cy="53" r="12" fill="#000" />
          <circle cx="60" cy="53" r="4.5" fill="#fff" />
        </mask>
      </defs>
      <g fill="currentColor" mask={`url(#${mask})`}>
        <circle cx="32" cy="58" r="18" />
        <circle cx="60" cy="44" r="26" />
        <circle cx="88" cy="56" r="20" />
        <rect x="32" y="56" width="56" height="20" />
      </g>
    </svg>
  );
}
