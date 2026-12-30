"use client";

import { useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import type { ToolCategory } from "@convex/lib/types";
import { CATEGORY_LABELS } from "@/lib/constants";
import { CategoryArtwork } from "./CategoryArt";
import { Availability } from "./Brand";

export function PublicToolCard({
  name,
  category,
}: {
  name: string;
  category: ToolCategory;
}) {
  return (
    <article className="tool-card">
      <CategoryArtwork category={category} className="h-36 sm:h-40" />
      <div className="flex flex-1 items-center justify-between gap-4 p-5">
        <div className="min-w-0">
          <h3 className="text-base font-semibold break-words text-ink">{name}</h3>
          <p className="mt-1 text-sm text-muted">{CATEGORY_LABELS[category]}</p>
        </div>
        <Availability availability="available" />
      </div>
    </article>
  );
}

export function PublicToolList() {
  const tools = useQuery(api.tools.listPublicAvailable);

  if (tools === undefined) {
    return (
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3" aria-label="Loading tools">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-64 animate-pulse rounded-2xl border border-line bg-surface"
          />
        ))}
      </div>
    );
  }

  if (tools.length === 0) {
    return (
      <div className="empty-state">
        <p className="font-semibold text-ink">
          No tools are currently listed as available.
        </p>
        <p className="mt-1">Sign in to list the first tool in your neighborhood.</p>
      </div>
    );
  }

  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {tools.map((tool) => (
        <PublicToolCard
          key={tool._id}
          name={tool.name}
          category={tool.category}
        />
      ))}
    </div>
  );
}
