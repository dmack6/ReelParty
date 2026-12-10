"use client";

import { useState } from "react";
import { Avatar, cx, Field, Input } from "@/components/ui/primitives";

export const EMOJIS = ["🦊", "🐸", "🦝", "🐙", "🦖", "🐌", "🦦", "🐻", "🐼", "🦉", "🐝", "🦀", "🍄", "🌵", "🍋", "🥐", "🎧", "🛹", "🎲", "🪩", "👾", "🤠", "🫠", "💀"];

// Warm, distinct, readable against the matte background. No purples.
export const COLORS = ["#E5A00D", "#E5484D", "#D9825B", "#C9A27E", "#8FA876", "#6FAE9F", "#6C9BD2", "#EDE6D6"];

export interface Identity {
  name: string;
  emoji: string;
  color: string;
}

export function randomIdentity(): Identity {
  const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]!;
  return { name: "", emoji: pick(EMOJIS), color: pick(COLORS) };
}

export function IdentityPicker({ value, onChange, nameLabel = "Your name" }: { value: Identity; onChange: (v: Identity) => void; nameLabel?: string }) {
  const [custom, setCustom] = useState("");
  return (
    <div className="flex flex-col gap-5">
      <Field label={nameLabel} htmlFor="display-name" hint="What the group calls you. 24 characters max.">
        <div className="flex items-center gap-3">
          <Avatar emoji={value.emoji} color={value.color} size={44} />
          <Input
            id="display-name"
            data-autofocus
            autoComplete="nickname"
            maxLength={24}
            value={value.name}
            onChange={(e) => onChange({ ...value, name: e.target.value })}
            placeholder="Alex"
          />
        </div>
      </Field>

      <Field label="Emoji">
        <div className="grid grid-cols-8 gap-1">
          {EMOJIS.map((e) => (
            <button
              key={e}
              type="button"
              onClick={() => onChange({ ...value, emoji: e })}
              aria-pressed={value.emoji === e}
              aria-label={`Emoji ${e}`}
              className={cx(
                "grid aspect-square place-items-center rounded-sm border text-xl transition-colors duration-150",
                value.emoji === e ? "border-accent" : "border-transparent hover:border-line",
              )}
            >
              {e}
            </button>
          ))}
        </div>
        <Input
          aria-label="Or type any emoji"
          placeholder="Or type any emoji"
          value={custom}
          maxLength={16}
          onChange={(e) => {
            setCustom(e.target.value);
            const g = [...new Intl.Segmenter("en", { granularity: "grapheme" }).segment(e.target.value)];
            const one = g.length === 1 ? g[0]!.segment : null;
            if (one && /\p{Extended_Pictographic}/u.test(one)) onChange({ ...value, emoji: one });
          }}
          className="mt-2 h-10 text-sm"
        />
      </Field>

      <Field label="Color">
        <div className="flex gap-2">
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => onChange({ ...value, color: c })}
              aria-pressed={value.color.toLowerCase() === c.toLowerCase()}
              aria-label={`Color ${c}`}
              className={cx(
                "size-9 rounded-full border-2 transition-colors duration-150",
                value.color.toLowerCase() === c.toLowerCase() ? "border-ink" : "border-transparent",
              )}
              style={{ background: c }}
            />
          ))}
        </div>
      </Field>
    </div>
  );
}
