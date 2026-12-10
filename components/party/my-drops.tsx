"use client";

import { useState } from "react";
import { Button, Chip, Input } from "@/components/ui/primitives";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { api, ApiError, partyApi } from "@/lib/client/api";
import { timeAgo, VIBE_LABEL } from "@/lib/client/format";
import { VIBES, type Vibe } from "@/lib/db/types";
import type { MemberPublic, OwnReel } from "@/components/party/types";

export function MyDrops({
  slug,
  open,
  onClose,
  drops,
  members,
  nsfwEnabled,
  editable,
  onChanged,
}: {
  slug: string;
  open: boolean;
  onClose: () => void;
  drops: OwnReel[];
  members: MemberPublic[];
  nsfwEnabled: boolean;
  editable: boolean;
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const names = new Map(members.map((m) => [m.id, m.name]));

  return (
    <Sheet open={open} onClose={onClose} title="My drops">
      {!drops.length ? (
        <p className="py-6 text-muted">Nothing yet. The vault is waiting.</p>
      ) : (
        <ul className="-mx-1">
          {drops.map((d) =>
            editing === d.id ? (
              <EditRow
                key={d.id}
                slug={slug}
                drop={d}
                nsfwEnabled={nsfwEnabled}
                onDone={() => {
                  setEditing(null);
                  onChanged();
                }}
              />
            ) : (
              <li key={d.id} className="border-b border-line px-1 py-3.5">
                <div className="flex items-baseline justify-between gap-3">
                  <a href={d.url} target="_blank" rel="noreferrer noopener" className="min-w-0 truncate font-mono text-sm text-ink hover:text-accent">
                    {d.shortcode ?? "share link"}
                  </a>
                  <span className="shrink-0 font-mono text-xs text-faint">{timeAgo(d.submittedAt)}</span>
                </div>
                <p className="mt-1 text-sm text-muted">
                  {[d.vibe ? VIBE_LABEL[d.vibe] : null, d.dedication ? `for ${d.dedication.memberId ? names.get(d.dedication.memberId) ?? "someone" : d.dedication.text}` : null, d.cosigns ? `+${d.cosigns}` : null]
                    .filter(Boolean)
                    .join(" · ") || "No vibe"}
                </p>
                {d.note ? <p className="mt-1 text-sm text-ink">&ldquo;{d.note}&rdquo;</p> : null}
                <Health h={d.health} />
                {editable ? (
                  <button onClick={() => setEditing(d.id)} className="mt-2 text-sm text-muted hover:text-ink">
                    Edit
                  </button>
                ) : null}
              </li>
            ),
          )}
        </ul>
      )}
    </Sheet>
  );
}

function Health({ h }: { h: OwnReel["health"] }) {
  if (h === "broken" || h === "private") {
    return <p className="mt-1.5 text-sm text-danger">Instagram can&apos;t find this one anymore. Delete it and drop a replacement.</p>;
  }
  if (h === "unresolved") return <p className="mt-1.5 text-sm text-faint">Still untangling this share link. Nothing to do.</p>;
  return null;
}

function EditRow({ slug, drop, nsfwEnabled, onDone }: { slug: string; drop: OwnReel; nsfwEnabled: boolean; onDone: () => void }) {
  const toast = useToast();
  const [vibe, setVibe] = useState<Vibe | null>(drop.vibe);
  const [note, setNote] = useState(drop.note ?? "");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<"save" | "delete" | null>(null);

  const save = async () => {
    setBusy("save");
    try {
      await api(`${partyApi(slug)}/reels/${drop.id}`, { slug, method: "PATCH", body: { vibe, note: note || null } });
      toast("Saved.");
      onDone();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Couldn't save.", "danger");
    } finally {
      setBusy(null);
    }
  };
  const del = async () => {
    setBusy("delete");
    try {
      await api(`${partyApi(slug)}/reels/${drop.id}`, { slug, method: "DELETE" });
      toast("Gone.");
      onDone();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Couldn't delete.", "danger");
    } finally {
      setBusy(null);
    }
  };

  return (
    <li className="flex flex-col gap-3 border-b border-line px-1 py-4">
      <p className="font-mono text-sm">{drop.shortcode ?? "share link"}</p>
      <div className="flex flex-wrap gap-1.5">
        {VIBES.filter((v) => v !== "risky" || nsfwEnabled).map((v) => (
          <Chip key={v} active={vibe === v} onClick={() => setVibe(vibe === v ? null : v)}>
            {VIBE_LABEL[v]}
          </Chip>
        ))}
      </div>
      <Input aria-label="Note" maxLength={140} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note" />
      <div className="flex items-center gap-2">
        <Button tone="primary" onClick={save} busy={busy === "save"}>
          Save
        </Button>
        <Button tone="ghost" onClick={onDone}>
          Cancel
        </Button>
        <span className="flex-1" />
        {confirming ? (
          <Button tone="danger" onClick={del} busy={busy === "delete"}>
            Delete for real
          </Button>
        ) : (
          <Button tone="ghost" onClick={() => setConfirming(true)}>
            Delete
          </Button>
        )}
      </div>
    </li>
  );
}
