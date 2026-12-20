"use client";

import { useRef } from "react";

type Props = {
  value: string;
  /** Teks saat belum ada nama. */
  placeholder?: string;
  editing: boolean;
  onEditing: (editing: boolean) => void;
  /** Dipanggil dengan nama baru saat disimpan (Enter atau klik di luar). Pemanggil meminta konfirmasi lebih dulu. */
  onCommit: (name: string) => void;
  label: string;
};

/** Nama yang diganti di tempat: klik dua kali, ketik, Enter menyimpan, Esc membatalkan. */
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
    // Ditunda: Enter yang sama jangan ikut menekan tombol dialog yang baru mendapat fokus.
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
