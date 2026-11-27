import Link from "next/link";
import { requireStaff } from "@/lib/auth/staff";
import { CUSTOM_MODEL } from "@/lib/custom-model";
import { SHOP } from "@/lib/config";
import { formatDate, money } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/server";
import { Alert, Pill } from "@/components/ui";
import { AdminForm, SubmitButton } from "../AdminForm";
import { setCustomRequestHandled } from "../actions";
import { NoRows, PageHead, Panel } from "../ui";

export const metadata = { title: "Custom models · Studio" };
export const dynamic = "force-dynamic";

/** How long a picture link on this screen keeps working. */
const SIGNED_SECONDS = 60 * 60;

type RequestRow = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  description: string;
  photo_paths: string[];
  received_at: string;
  handled_at: string | null;
  handling_note: string | null;
};

type Loaded =
  | { ok: true; rows: (RequestRow & { photoUrls: string[] })[] }
  | { ok: false; reason: string };

async function load(state: string): Promise<Loaded> {
  try {
    const admin = createAdminClient();
    let query = admin
      .from("custom_model_requests")
      .select(
        "id, name, email, phone, description, photo_paths, received_at, handled_at, handling_note",
      )
      .order("received_at", { ascending: false })
      .limit(100);
    if (state === "open") query = query.is("handled_at", null);
    if (state === "handled") query = query.not("handled_at", "is", null);

    const { data, error } = await query;
    if (error) return { ok: false, reason: error.message };

    const rows = (data ?? []) as RequestRow[];
    const allPaths = rows.flatMap((r) => r.photo_paths ?? []);
    const urlByPath = new Map<string, string>();
    if (allPaths.length > 0) {
      const { data: signed } = await admin.storage
        .from(CUSTOM_MODEL.bucket)
        .createSignedUrls(allPaths, SIGNED_SECONDS);
      for (const item of signed ?? []) {
        if (item.path && item.signedUrl) urlByPath.set(item.path, item.signedUrl);
      }
    }
    return {
      ok: true,
      rows: rows.map((r) => ({
        ...r,
        photoUrls: (r.photo_paths ?? []).flatMap((p) => {
          const url = urlByPath.get(p);
          return url ? [url] : [];
        }),
      })),
    };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : "unknown" };
  }
}

export default async function CustomRequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ state?: string | string[] }>;
}) {
  await requireStaff("reports");
  const raw = (await searchParams).state;
  const state = (Array.isArray(raw) ? raw[0] : raw) ?? "open";
  const loaded = await load(state);

  const tabs = [
    { value: "open", label: "Still to quote" },
    { value: "handled", label: "Dealt with" },
    { value: "all", label: "All" },
  ];

  return (
    <div className="flex flex-col gap-7">
      <PageHead
        title="Custom models"
        subtitle={`Pictures customers sent from /custom. Design the model, then contact them with a price (from ${money(CUSTOM_MODEL.fromCents)}).`}
      />

      <div className="flex flex-wrap gap-2">
        {tabs.map((tab) => (
          <Link
            key={tab.value}
            href={`/admin/custom?state=${tab.value}`}
            className={`rounded-full px-4 py-2 text-[13.5px] font-bold ${
              state === tab.value ? "bg-ink text-white" : "bg-cream text-ink hover:bg-line"
            }`}
          >
            {tab.label}
          </Link>
        ))}
      </div>

      {!loaded.ok ? (
        <Alert tone="error">
          Couldn&apos;t load requests ({loaded.reason}). If this says the table does not
          exist, migration 0020 has not run yet.
        </Alert>
      ) : (
        <Panel
          title="Requests"
          note="Newest first. Picture links on this page expire after an hour; reload for fresh ones."
          padded={false}
        >
          {loaded.rows.length === 0 ? (
            <NoRows>Nothing here yet.</NoRows>
          ) : (
            <ul className="divide-y divide-line">
              {loaded.rows.map((row) => (
                <li key={row.id}>
                  <RequestCard row={row} />
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}
    </div>
  );
}

function RequestCard({ row }: { row: RequestRow & { photoUrls: string[] } }) {
  const handled = row.handled_at !== null;
  const address = encodeURIComponent(row.email).replace(/%40/g, "@");
  const mailto = `mailto:${address}?subject=${encodeURIComponent(`${SHOP.name}, your custom 3D model`)}`;

  return (
    <article className="flex flex-col gap-3.5 px-5 py-5">
      <div className="flex flex-wrap items-center gap-2.5">
        {handled ? <Pill tone="good">Dealt with</Pill> : <Pill tone="warn">Still to quote</Pill>}
        <span className="text-[13px] text-muted">{formatDate(row.received_at)}</span>
      </div>

      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="font-display text-[17px] font-semibold">{row.name}</span>
        <a href={mailto} className="text-[14px] font-bold text-accent hover:text-accent-dark">
          {row.email}
        </a>
        {row.phone ? (
          <a href={`tel:${row.phone.replace(/[^\d+]/g, "")}`} className="text-[14px] font-bold text-accent">
            {row.phone}
          </a>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-3">
        {row.photoUrls.map((url, i) => (
          <a key={url} href={url} target="_blank" rel="noreferrer" className="block">
            {/* eslint-disable-next-line @next/next/no-img-element -- signed private URL */}
            <img
              src={url}
              alt={`Picture ${i + 1} from ${row.name}`}
              className="h-36 w-36 rounded-xl border border-line object-cover"
            />
          </a>
        ))}
        {row.photoUrls.length < row.photo_paths.length ? (
          <span className="text-[13px] text-muted">
            {row.photo_paths.length - row.photoUrls.length} picture(s) could not be loaded.
          </span>
        ) : null}
      </div>

      <blockquote className="rounded-xl border border-line bg-cream/40 px-4 py-3.5 text-[14.5px] leading-relaxed break-words whitespace-pre-wrap">
        {row.description}
      </blockquote>

      {handled ? (
        <div className="flex flex-col gap-2.5 rounded-xl border border-line bg-surface px-4 py-3.5">
          <p className="text-[13.5px] text-muted">Marked dealt with on {formatDate(row.handled_at)}.</p>
          {row.handling_note ? (
            <p className="text-[14px] break-words whitespace-pre-wrap">{row.handling_note}</p>
          ) : null}
          <AdminForm action={setCustomRequestHandled}>
            <input type="hidden" name="id" value={row.id} />
            <input type="hidden" name="state" value="open" />
            <div>
              <SubmitButton variant="soft" size="sm" pendingLabel="Reopening…">
                Put this back on the list
              </SubmitButton>
            </div>
          </AdminForm>
        </div>
      ) : (
        <AdminForm action={setCustomRequestHandled}>
          <input type="hidden" name="id" value={row.id} />
          <input type="hidden" name="state" value="handled" />
          <textarea
            name="note"
            rows={2}
            maxLength={2000}
            placeholder="Optional note, e.g. quoted $55, sent preview 28 Nov"
            className="w-full rounded-xl border border-line2 bg-surface px-3.5 py-2.5 text-[14px]"
          />
          <div>
            <SubmitButton size="sm" pendingLabel="Saving…">
              Mark as quoted / dealt with
            </SubmitButton>
          </div>
        </AdminForm>
      )}
    </article>
  );
}
