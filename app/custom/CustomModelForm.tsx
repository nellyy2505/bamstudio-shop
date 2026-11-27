"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Button, Field, Icon, inputClass } from "@/components/ui";
import { SHOP } from "@/lib/config";
import { CUSTOM_MODEL } from "@/lib/custom-model";
import { shrinkPhoto } from "@/lib/shrink-photo";

type Picked = { file: File; preview: string };
type Status = "idle" | "sending" | "sent" | "error";

const TEXTAREA =
  "w-full rounded-xl border border-line2 bg-surface px-4 py-3 text-[15px] text-ink placeholder:text-faint focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20";

/**
 * The /custom request form. Pictures are shrunk in the browser first (phone
 * photos are often 5-12 MB), then posted as multipart to /api/custom-model,
 * which stores them privately before anything else happens.
 */
export function CustomModelForm() {
  const [picked, setPicked] = useState<Picked[]>([]);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(false);
  const openedAt = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    openedAt.current = Date.now();
  }, []);

  // Every preview URL ever made, freed when the form goes away.
  const previews = useRef<string[]>([]);
  useEffect(() => {
    const made = previews.current;
    return () => made.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  async function addFiles(list: FileList | null) {
    if (!list || list.length === 0) return;
    setError(null);
    const room = CUSTOM_MODEL.maxPhotos - picked.length;
    const incoming = Array.from(list).slice(0, Math.max(0, room));
    if (list.length > room) {
      setError(`Up to ${CUSTOM_MODEL.maxPhotos} pictures, please.`);
    }
    setPreparing(true);
    const next: Picked[] = [];
    for (const original of incoming) {
      if (!original.type.startsWith("image/")) continue;
      const file = await shrinkPhoto(original, 1600);
      if (file.size > CUSTOM_MODEL.maxPhotoBytes) {
        setError("One of those pictures is too large. Please use one under 8 MB.");
        continue;
      }
      const preview = URL.createObjectURL(file);
      previews.current.push(preview);
      next.push({ file, preview });
    }
    setPreparing(false);
    setPicked((cur) => [...cur, ...next]);
    if (fileInput.current) fileInput.current.value = "";
  }

  function remove(index: number) {
    setPicked((cur) => cur.filter((_, i) => i !== index));
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (picked.length === 0) {
      setError("Please add at least one picture.");
      setStatus("error");
      return;
    }
    const form = event.currentTarget;
    const data = new FormData(form);
    data.delete("photos-picker");
    for (const p of picked) data.append("photos", p.file, p.file.name);
    data.set("elapsedMs", String(openedAt.current ? Date.now() - openedAt.current : 0));

    setStatus("sending");
    setError(null);
    try {
      const res = await fetch("/api/custom-model", { method: "POST", body: data });
      const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !body?.ok) {
        setError(body?.error ?? "That didn't send. Please try again.");
        setStatus("error");
        return;
      }
      setStatus("sent");
      setPicked([]);
      form.reset();
    } catch {
      setError("That didn't send. Check your connection and try again.");
      setStatus("error");
    }
  }

  if (status === "sent") {
    return (
      <div className="card flex flex-col items-center p-9 text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-good-soft text-good">
          <Icon name="check" size={30} strokeWidth={2.4} />
        </span>
        <h2 className="mt-5 text-2xl">Thanks, we&apos;ve got your pictures</h2>
        <p className="mt-2 max-w-[46ch] text-[15px] text-muted">
          We&apos;ll have a look and get in touch with you once we&apos;ve
          sketched out the design, along with a price. Nothing to pay until
          you&apos;re happy with it.
        </p>
        <Button variant="soft" className="mt-6" onClick={() => setStatus("idle")}>
          Send another request
        </Button>
      </div>
    );
  }

  return (
    <div className="card p-7 sm:p-9">
      <h2 className="text-2xl">Send us your picture</h2>
      <p className="mt-1.5 text-[14.5px] text-muted">Fields marked * are required.</p>

      <form onSubmit={onSubmit} className="mt-7 flex flex-col gap-5">
        <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
          <label>
            Website
            <input type="text" name="website" tabIndex={-1} autoComplete="off" />
          </label>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-[13.5px] font-extrabold">
            Your pictures * <span className="font-semibold text-muted">(up to {CUSTOM_MODEL.maxPhotos})</span>
          </span>
          <div className="grid grid-cols-3 gap-3">
            {picked.map((p, i) => (
              <div key={p.preview} className="relative aspect-square overflow-hidden rounded-2xl border border-line bg-cream">
                {/* eslint-disable-next-line @next/next/no-img-element -- local preview */}
                <img src={p.preview} alt={`Picture ${i + 1}`} className="h-full w-full object-cover" />
                <button
                  type="button"
                  onClick={() => remove(i)}
                  aria-label={`Remove picture ${i + 1}`}
                  className="absolute top-1.5 right-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-ink shadow"
                >
                  <Icon name="x" size={16} />
                </button>
              </div>
            ))}
            {picked.length < CUSTOM_MODEL.maxPhotos ? (
              <label
                htmlFor="custom-photos"
                className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line2 bg-cream/50 p-3 text-center text-[13px] font-bold text-muted hover:border-accent hover:text-accent"
              >
                <Icon name={preparing ? "spinner" : "upload"} size={24} className={preparing ? "animate-spin" : undefined} />
                {preparing ? "Preparing…" : picked.length === 0 ? "Add a picture" : "Add another"}
              </label>
            ) : null}
          </div>
          <input
            ref={fileInput}
            id="custom-photos"
            name="photos-picker"
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
            multiple
            className="sr-only"
            onChange={(e) => void addFiles(e.target.files)}
          />
          <span className="text-xs text-muted">
            A clear photo of a face or a pet, or a chibi drawing, works best. JPEG, PNG or WebP.
          </span>
        </div>

        <Field
          label="What would you like made? *"
          htmlFor="custom-description"
          hint="For example: me as a keychain, our dog sitting down, about 5 cm tall."
        >
          <textarea
            id="custom-description"
            name="description"
            required
            minLength={5}
            maxLength={2000}
            rows={4}
            placeholder="Tell us who or what it is, and how you'd like it."
            className={TEXTAREA}
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Your name *" htmlFor="custom-name">
            <input id="custom-name" name="name" type="text" required maxLength={100} autoComplete="name" placeholder="Mia Nguyen" className={inputClass} />
          </Field>
          <Field label="Email *" htmlFor="custom-email">
            <input id="custom-email" name="email" type="email" required maxLength={200} autoComplete="email" placeholder="you@example.com" className={inputClass} />
          </Field>
        </div>

        <Field label="Phone" htmlFor="custom-phone" hint="Optional, if you'd rather we call or text.">
          <input id="custom-phone" name="phone" type="tel" maxLength={40} autoComplete="tel" placeholder="04xx xxx xxx" className={inputClass} />
        </Field>

        <label className="flex items-start gap-3 text-[13.5px] text-muted">
          <input type="checkbox" name="consent" value="yes" required className="mt-0.5 h-4 w-4 accent-[var(--color-accent)]" />
          <span>
            These pictures are mine to share, and I&apos;m happy for {SHOP.name} to
            use them to design my model. We only use them for your order.
          </span>
        </label>

        {status === "error" && error ? <Alert tone="error">{error}</Alert> : null}
        {status !== "error" && error ? <Alert tone="info">{error}</Alert> : null}

        <div>
          <Button type="submit" disabled={status === "sending" || preparing}>
            {status === "sending" ? "Sending…" : "Send my request"}
          </Button>
        </div>
      </form>
    </div>
  );
}
