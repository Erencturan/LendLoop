
export type EmptyArtKind = "tools" | "search" | "listings" | "requests" | "incoming";

/** Minimal monochrome line art, matching the CategoryArt style. */
function EmptyArt({ kind }: { kind: EmptyArtKind }) {
  return (
    <svg
      viewBox="0 0 180 165"
      fill="none"
      stroke="#222222"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="h-24 w-auto"
    >
      <circle cx="90" cy="86" r="65" fill="#FFFFFF" stroke="#EBEBEB" />
      <g className="category-art">
        {kind === "tools" && (
          <>
            <path d="M28 65h124v76H28zM28 91h124M65 65V45h50v20M65 65v76M115 65v76" />
            <path d="M83 87h14v15H83z" />
          </>
        )}
        {kind === "search" && (
          <>
            <circle cx="82" cy="78" r="30" />
            <path d="m104 100 24 24" />
            <path d="M72 78h20" />
          </>
        )}
        {kind === "listings" && (
          <>
            <path d="M50 50h56l26 26v62H50z" />
            <path d="M106 50v26h26" />
            <path d="M66 100h50M66 114h34" />
          </>
        )}
        {kind === "requests" && (
          <>
            <rect x="52" y="44" width="76" height="92" rx="8" />
            <path d="M70 44v-8h40v8" />
            <path d="M68 78h44M68 94h44M68 110h26" />
          </>
        )}
        {kind === "incoming" && (
          <>
            <path d="M46 92 60 52h60l14 40v40H46z" />
            <path d="M46 92h26l6 12h24l6-12h26" />
          </>
        )}
      </g>
    </svg>
  );
}

export function EmptyState({
  art,
  title,
  description,
  action,
}: {
  art: EmptyArtKind;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="empty-state flex flex-col items-center">
      <EmptyArt kind={art} />
      <p className="mt-4 text-base font-semibold text-ink">{title}</p>
      {description && <p className="mt-1 max-w-md leading-6">{description}</p>}
      {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

