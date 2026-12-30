import type { KeyValue } from "../types";

type Props = {
  rows: KeyValue[];
  onChange: (rows: KeyValue[]) => void;
  keyPlaceholder?: string;
  valuePlaceholder?: string;
};

const EMPTY_ROW: KeyValue = { key: "", value: "", enabled: true };

function isBlank(row: KeyValue) {
  return !row.key.trim() && !row.value.trim();
}

/** Persist only filled rows; keep at most one trailing blank out of the saved list. */
function compact(rows: KeyValue[]): KeyValue[] {
  return rows.filter((row) => !isBlank(row));
}

export function KeyValueEditor({
  rows,
  onChange,
  keyPlaceholder = "Key",
  valuePlaceholder = "Value",
}: Props) {
  // Always show a blank row ready for typing (Postman/Bruno style).
  const displayRows = [...compact(rows), EMPTY_ROW];

  function update(index: number, patch: Partial<KeyValue>) {
    const next = displayRows.map((row, i) =>
      i === index ? { ...row, ...patch } : row,
    );
    onChange(compact(next));
  }

  function remove(index: number) {
    // Last row is the always-present blank — ignore.
    if (index >= compact(rows).length) return;
    onChange(compact(rows.filter((_, i) => i !== index)));
  }

  return (
    <div className="space-y-2">
      {displayRows.map((row, index) => {
        const isTrailing = index === displayRows.length - 1;
        return (
          <div key={index} className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={row.enabled}
              onChange={(e) => update(index, { enabled: e.target.checked })}
              className="accent-[var(--accent)]"
              disabled={isTrailing && isBlank(row)}
            />
            <input
              value={row.key}
              onChange={(e) => update(index, { key: e.target.value })}
              placeholder={keyPlaceholder}
              className="field min-w-0 flex-1 px-2 py-1.5"
            />
            <input
              value={row.value}
              onChange={(e) => update(index, { value: e.target.value })}
              placeholder={valuePlaceholder}
              className="field min-w-0 flex-[1.4] px-2 py-1.5"
            />
            <button
              type="button"
              onClick={() => remove(index)}
              className="px-2 text-[var(--text-muted)] hover:text-[var(--danger)] disabled:invisible"
              title="Remove"
              disabled={isTrailing}
            >
              ×
            </button>
          </div>
        );
      })}
    </div>
  );
}
