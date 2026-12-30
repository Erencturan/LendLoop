import Link from "next/link";

export function Brand() {
  return (
    <Link href="/" className="inline-flex shrink-0 items-center gap-2.5" aria-label="LendLoop home">
      <svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <rect width="32" height="32" rx="9" fill="#FF385C" />
        <path d="M9 12.5A7.5 7.5 0 0 1 22.7 12M23 19.5A7.5 7.5 0 0 1 9.3 20" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M23 7.8V12h-4.2M9 24.2V20h4.2" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className="text-[21px] leading-none font-bold tracking-[-0.04em] text-brand">
        LendLoop
      </span>
    </Link>
  );
}

export function Availability({ availability }: { availability: string }) {
  const available = availability === "available";
  return (
    <span className={`status ${available ? "status-available" : "status-pending"}`}>
      {available ? "Available" : "Borrowed"}
    </span>
  );
}

export function SetupScreen({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-white px-4">
      <div className="panel max-w-md p-8 text-center">
        <div className="mb-6 flex justify-center">
          <Brand />
        </div>
        <h1 className="text-xl font-semibold text-ink">{title}</h1>
        <p className="mt-3 text-sm leading-6 text-muted [&_code]:rounded [&_code]:bg-surface-strong [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-xs [&_code]:text-ink">
          {children}
        </p>
        <Link href="/" className="btn-primary mt-6">
          Back to LendLoop
        </Link>
      </div>
    </div>
  );
}
