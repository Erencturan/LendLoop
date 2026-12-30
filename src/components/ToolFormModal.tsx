"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { TOOL_CATEGORIES, TOOL_CONDITIONS } from "@/lib/constants";
import type { ToolCategory, ToolCondition } from "@convex/lib/types";

export interface ToolFormValues {
  name: string;
  category: ToolCategory;
  condition: ToolCondition;
  description: string;
}

export function ToolFormModal({
  title,
  initialValues,
  onClose,
  onSubmit,
}: {
  title: string;
  initialValues?: ToolFormValues;
  onClose: () => void;
  onSubmit: (values: ToolFormValues) => Promise<void>;
}) {
  const [name, setName] = useState(initialValues?.name ?? "");
  const [category, setCategory] = useState<ToolCategory>(
    initialValues?.category ?? "power_tools"
  );
  const [condition, setCondition] = useState<ToolCondition>(
    initialValues?.condition ?? "good"
  );
  const [description, setDescription] = useState(
    initialValues?.description ?? ""
  );
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await onSubmit({ name, category, condition, description });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save tool");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop">
      <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="tool-modal-title">
        <div className="modal-header">
          <div>
            <h2 id="tool-modal-title" className="text-xl font-semibold text-ink">{title}</h2>
            <p className="mt-1 text-sm text-muted">
              {initialValues ? "Update the details of your listing." : "Share something useful with your neighbors."}
            </p>
          </div>
          <button type="button" onClick={onClose} className="icon-close" aria-label="Close modal">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          <div>
            <label htmlFor="tool-name" className="field-label">Tool Name</label>
            <input
              id="tool-name"
              type="text"
              required
              minLength={2}
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. DeWalt 20V Cordless Drill"
              className="field"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="tool-category" className="field-label">Category</label>
              <select
                id="tool-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as ToolCategory)}
                className="field"
              >
                {TOOL_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="tool-condition" className="field-label">Condition</label>
              <select
                id="tool-condition"
                value={condition}
                onChange={(e) => setCondition(e.target.value as ToolCondition)}
                className="field"
              >
                {TOOL_CONDITIONS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="tool-description" className="field-label">Short Description</label>
            <textarea
              id="tool-description"
              required
              minLength={5}
              maxLength={500}
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Includes charger and two batteries. Pickup from porch."
              className="field resize-y"
            />
          </div>

          {error && (
            <p role="alert" className="error-message">{error}</p>
          )}

          <div className="modal-footer">
            <button type="button" onClick={onClose} className="btn-secondary px-5 py-3">
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="btn-primary">
              {submitting ? "Saving..." : "Save Tool"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
