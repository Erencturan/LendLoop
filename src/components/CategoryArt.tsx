import type { ToolCategory } from "@convex/lib/types";

const paths: Record<ToolCategory, React.ReactNode> = {
  power_tools: (
    <>
      <path d="M38 48h62a10 10 0 0 1 10 10v20a10 10 0 0 1-10 10H68l-7 40H37l8-40h-7a10 10 0 0 1-10-10V58a10 10 0 0 1 10-10Z" />
      <path d="M110 57h15v22h-15M125 64h25v8h-25M150 68h18M34 128h32l3 17H30l4-17ZM65 88l-3 17H45M48 58v20M57 58v20M86 48V36h15v12" />
    </>
  ),
  garden: (
    <>
      <path d="M91 145V78M91 103c-30 0-45-17-45-43 28 0 45 15 45 43Z" />
      <path d="M91 83c0-29 16-47 46-50 3 32-15 50-46 50Z" />
      <path d="M91 126c25 0 39-13 42-33-23 0-38 11-42 33Z" />
      <path d="M48 145h94" />
    </>
  ),
  kitchen: (
    <>
      <path d="M43 70h94v52a20 20 0 0 1-20 20H63a20 20 0 0 1-20-20V70ZM35 70h110M43 57c8-12 86-12 94 0M82 48v-9h16v9M35 85H23v20h20M137 85h12v20h-12" />
      <path d="M74 29c-5-5 5-8 0-14M103 29c-5-5 5-8 0-14" />
    </>
  ),
  camping: (
    <>
      <path d="M90 29 29 139h122L90 29ZM90 29v110M90 66l-33 73M90 66l33 73M90 66 57 139h66L90 66ZM16 139h150M90 29 77 17M90 29l13-12" />
    </>
  ),
  automotive: (
    <>
      <path d="m34 79 14-34c2-5 6-8 12-8h60c6 0 10 3 12 8l14 34M26 79h128v43H26zM39 122v16h17v-16M124 122h17v16h-17M44 96h20M116 96h20M76 104h28" />
    </>
  ),
  other: (
    <>
      <path d="M28 65h124v76H28zM28 91h124M65 65V45h50v20M65 65v76M115 65v76" />
      <path d="M83 87h14v15H83z" />
    </>
  ),
};

export function CategoryArtwork({
  category,
  className = "",
}: {
  category: ToolCategory;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={`flex items-center justify-center bg-surface ${className}`}
    >
      <svg
        viewBox="0 0 180 165"
        fill="none"
        stroke="#222222"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-[72%] w-auto"
      >
        <circle cx="90" cy="86" r="65" fill="#FFFFFF" stroke="none" />
        <g className="category-art">{paths[category]}</g>
      </svg>
    </div>
  );
}

export function CategoryIcon({
  category,
  className = "h-12 w-12",
}: {
  category: ToolCategory;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-xl bg-surface ${className}`}
    >
      <svg
        viewBox="0 0 180 165"
        fill="none"
        stroke="#222222"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-[70%] w-[70%]"
      >
        <g className="category-art">{paths[category]}</g>
      </svg>
    </div>
  );
}
