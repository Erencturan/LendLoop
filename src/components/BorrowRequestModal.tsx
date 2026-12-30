"use client";

import { useState } from "react";
import { X } from "lucide-react";

export function BorrowRequestModal({
  toolName,
  onClose,
  onSubmit,
}: {
  toolName: string;
  onClose: () => void;
  onSubmit: (values: {
    startDate: string;
    endDate: string;
    note?: string;
  }) => Promise<void>;
}) {
  const today = new Date().toISOString().slice(0, 10);
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (startDate > endDate) {
      setError("End date must be on or after start date.");
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit({
        startDate,
        endDate,
        note: note.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to submit borrow request"
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop">
      <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="borrow-modal-title">
        <div className="modal-header">
          <div className="min-w-0">
            <h2 id="borrow-modal-title" className="text-xl font-semibold text-ink">
              Request to Borrow
            </h2>
            <p className="mt-1 text-sm break-words text-muted">{toolName}</p>
          </div>
          <button type="button" onClick={onClose} className="icon-close" aria-label="Close modal">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="borrow-start" className="field-label">Start Date</label>
              <input
                id="borrow-start"
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="field"
              />
            </div>
            <div>
              <label htmlFor="borrow-end" className="field-label">Return Date</label>
              <input
                id="borrow-end"
                type="date"
                required
                min={startDate}
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="field"
              />
            </div>
          </div>

          <div>
            <label htmlFor="borrow-note" className="field-label">Optional Note</label>
            <textarea
              id="borrow-note"
              rows={3}
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Putting up bookshelves on Saturday morning"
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
              {submitting ? "Sending..." : "Send Request"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
