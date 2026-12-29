"use client";

import { useRef } from "react";

type Props = {
  value: string;
  /** Text shown while there is no name yet. */
  placeholder?: string;
  editing: boolean;
  onEditing: (editing: boolean) => void;
  /** Called with the new name when saved (Enter or a click outside). The caller asks for confirmation first. */
  onCommit: (name: string) => void;
  label: string;
};

/** A name edited in place: double-click, type, Enter saves, Esc cancels. */
export function EditableName({ value, placeholder = "", editing, onEditing, onCommit, label }: Props) {
  const done = useRef(false);

  if (!editing) {
    return (
      <span
        title={label}
        onDoubleClick={(event) => {
          event.preventDefault();
          done.current = false;
          onEditing(true);
        }}
        className={`min-w-0 cursor-text truncate select-none ${value ? "" : "text-text-muted"}`}
      >
        {value || placeholder}
      </span>
    );
  }

  const finish = (name: string) => {
    if (done.current) return;
    done.current = true;
    onEditing(false);
    const next = name.trim();
    // Deferred: the same Enter must not also press the button of the dialog that just received focus.
    if (next && next !== value) window.setTimeout(() => onCommit(next), 80);
  };

  return (
    <input
      autoFocus
      defaultValue={value}
      maxLength={200}
      aria-label={label}
      onFocus={(event) => event.currentTarget.select()}
      onBlur={(event) => finish(event.currentTarget.value)}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Enter") finish(event.currentTarget.value);
        if (event.key === "Escape") {
          done.current = true;
          onEditing(false);
        }
      }}
      className="min-w-0 flex-1 rounded-sm border border-accent bg-surface px-2 py-0.5 text-inherit outline-none"
    />
  );
}
