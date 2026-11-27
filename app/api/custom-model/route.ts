import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { SHOP } from "@/lib/config";
import { CUSTOM_MODEL } from "@/lib/custom-model";
import { isEmailConfigured, sendEmail } from "@/lib/email";
import { captureMessage } from "@/lib/observability";
import { clientKey, rateLimitDurable } from "@/lib/rate-limit";
import { siteUrl } from "@/lib/stripe";
import { createAdminClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

/**
 * POST /api/custom-model - a customer asks for a 3D model of their picture.
 *
 * multipart/form-data: name, email, phone (optional), description, consent,
 * website (honeypot), elapsedMs, and 1-3 `photos`.
 *
 * Same order as /api/contact, for the same reason: the pictures and the row
 * are written FIRST, and the studio email is a notification about a request
 * that already exists. See that route and 0006_enquiries.sql.
 *
 * The pictures go to a PRIVATE bucket with the service-role key. Nothing here
 * hands the browser a storage key or a public URL, and the type of each file
 * is decided from its first bytes, not from what the browser says it is.
 */

const FieldsSchema = z.object({
  name: z.string().trim().min(1, "Please tell us your name.").max(100),
  email: z.email("That email address does not look right.").max(200),
  phone: z
    .string()
    .trim()
    .max(40, "That phone number is too long.")
    .optional()
    .transform((value) => (value ? value : undefined)),
  description: z
    .string()
    .trim()
    .min(5, "Tell us a little about what you'd like made.")
    .max(2000),
  consent: z.literal("yes", {
    error: "Please confirm the pictures are yours to send.",
  }),
  website: z.string().max(200).optional(),
  elapsedMs: z.coerce.number().optional(),
});

/** What the first bytes of a file say it is, or null for anything else. */
function sniff(bytes: Uint8Array): { type: string; ext: string } | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { type: "image/jpeg", ext: "jpg" };
  }
  if (
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
  ) {
    return { type: "image/png", ext: "png" };
  }
  if (
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return { type: "image/webp", ext: "webp" };
  }
  return null;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function bad(message: string, status = 400) {
  return NextResponse.json({ ok: false, error: message }, { status });
}

/** Creates the private bucket the first time it is needed. Never throws. */
async function ensureBucket(admin: ReturnType<typeof createAdminClient>) {
  try {
    const { data } = await admin.storage.getBucket(CUSTOM_MODEL.bucket);
    if (data) return;
    await admin.storage.createBucket(CUSTOM_MODEL.bucket, {
      public: false,
      fileSizeLimit: CUSTOM_MODEL.maxPhotoBytes,
      allowedMimeTypes: [...CUSTOM_MODEL.photoTypes],
    });
  } catch {
    // The upload below reports the real failure if the bucket is still absent.
  }
}

export async function POST(request: Request) {
  const limit = await rateLimitDurable(clientKey(request, "custom-model"), 3, 60_000);
  if (!limit.ok) {
    return NextResponse.json(
      { ok: false, error: "Too many requests. Please wait a minute and try again." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfter) } },
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return bad("Please check the form and try again.");
  }

  const raw = Object.fromEntries(
    ["name", "email", "phone", "description", "consent", "website", "elapsedMs"].map(
      (key) => [key, typeof form.get(key) === "string" ? form.get(key) : undefined],
    ),
  );
  const parsed = FieldsSchema.safeParse(raw);
  if (!parsed.success) {
    return bad(parsed.error.issues[0]?.message ?? "Please check the form and try again.");
  }
  const body = parsed.data;

  // A bot: the normal answer, and nothing stored or sent.
  if (body.website || (typeof body.elapsedMs === "number" && body.elapsedMs < 3000)) {
    return NextResponse.json({ ok: true, stored: true });
  }

  const files = form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) return bad("Please add at least one picture.");
  if (files.length > CUSTOM_MODEL.maxPhotos) {
    return bad(`Up to ${CUSTOM_MODEL.maxPhotos} pictures, please.`);
  }

  const photos: { bytes: Uint8Array; type: string; ext: string }[] = [];
  for (const file of files) {
    if (file.size > CUSTOM_MODEL.maxPhotoBytes) {
      return bad("One of those pictures is too large. Please use one under 8 MB.");
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const kind = sniff(bytes);
    if (!kind) return bad("Pictures need to be JPEG, PNG or WebP.");
    photos.push({ bytes, ...kind });
  }

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    console.error("[custom-model] no service-role key, request NOT stored");
    return bad(
      "We couldn't take requests just now. Please try again later, or call or text us.",
      503,
    );
  }

  await ensureBucket(admin);

  // One folder per request, named by a fresh id, so a path says nothing about
  // the customer and two requests can never collide.
  const folder = `${new Date().toISOString().slice(0, 10)}/${randomUUID()}`;
  const paths: string[] = [];
  for (const [index, photo] of photos.entries()) {
    const path = `${folder}/${index + 1}.${photo.ext}`;
    const { error } = await admin.storage
      .from(CUSTOM_MODEL.bucket)
      .upload(path, photo.bytes, { contentType: photo.type, upsert: false });
    if (error) {
      console.error("[custom-model] picture upload failed", { reason: error.message });
      void captureMessage("Custom model picture could not be stored", {
        scope: "custom-model",
        level: "error",
        route: "/api/custom-model",
        tags: { reason: error.message },
      }).catch(() => {});
      if (paths.length) await admin.storage.from(CUSTOM_MODEL.bucket).remove(paths);
      return bad("We couldn't save your pictures. Please try again in a moment.", 503);
    }
    paths.push(path);
  }

  const { data: row, error: insertError } = await admin
    .from("custom_model_requests")
    .insert({
      name: body.name,
      email: body.email,
      phone: body.phone ?? null,
      description: body.description,
      photo_paths: paths,
    })
    .select("id")
    .single();

  if (insertError || !row) {
    console.error("[custom-model] request NOT stored", { reason: insertError?.message });
    void captureMessage("Custom model request could not be stored", {
      scope: "custom-model",
      level: "error",
      route: "/api/custom-model",
      tags: { reason: insertError?.message ?? "no row" },
    }).catch(() => {});
    await admin.storage.from(CUSTOM_MODEL.bucket).remove(paths);
    return bad("We couldn't save your request. Please try again in a moment.", 503);
  }

  // The notification. Its failure costs a prompt, never the request.
  if (isEmailConfigured() && SHOP.hasSupportEmail) {
    const screen = `${siteUrl()}/admin/custom`;
    const lines = [
      `New custom 3D model request`,
      ``,
      `From: ${body.name} <${body.email}>`,
      body.phone ? `Phone: ${body.phone}` : null,
      `Pictures: ${paths.length}`,
      ``,
      body.description,
      ``,
      `See the pictures and mark it done: ${screen}`,
    ].filter((line): line is string => line !== null);

    const result = await sendEmail({
      to: SHOP.supportEmail,
      subject: `[${SHOP.name}] Custom 3D model request from ${body.name}`,
      text: lines.join("\n"),
      html: `<pre style="font:14px/1.5 ui-monospace,monospace;white-space:pre-wrap">${escapeHtml(
        lines.join("\n"),
      )}</pre>`,
      replyTo: body.email,
    });
    if (result.ok) {
      await admin
        .from("custom_model_requests")
        .update({ notified_at: new Date().toISOString() })
        .eq("id", row.id);
    }
  }

  console.info("[custom-model] request stored", { photos: paths.length });
  return NextResponse.json({ ok: true, stored: true });
}
