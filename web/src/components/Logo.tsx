/** prefill_ logo: mark geometry from the visual guide (64×64 grid). */
export function Mark({ size = 32, bare = false }: { size?: number; bare?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect className="field" x="4" y="16" width="56" height="32" rx="7" strokeWidth="3" />
      <path d="M14 26 l6 6 -6 6" fill="none" stroke="#c6f24e" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="26" y="25" width="16" height="14" rx="2" fill="#c6f24e" />
      {!bare && <rect x="46" y="25" width="3" height="14" fill="#5cc8ff" />}
    </svg>
  );
}

export function Logo({ size = 24, mark = true }: { size?: number; mark?: boolean }) {
  return (
    <span className="logo" style={{ fontSize: size }} aria-label="prefill">
      {mark && <Mark size={size * 1.25} />}
      <span className="word">
        prefill<i>_</i>
      </span>
    </span>
  );
}
