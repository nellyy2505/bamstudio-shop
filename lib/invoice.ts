import { createHmac, timingSafeEqual } from "node:crypto";
import { SHOP } from "@/lib/config";
import { createAdminClient } from "@/lib/supabase/server";

/**
 * Invoices a customer can download after they have paid.
 *
 * ## Who may open one
 *
 * An invoice holds a name, a postal address and what was bought, so it is
 * never served by order number alone: order numbers are short and partly
 * sequential. Every invoice link carries a token, an HMAC of the order's
 * internal id, signed with a server secret. Only the server can make one, and
 * it hands them out only to people who have already proved the order is
 * theirs: the checkout confirmation page (they hold the Stripe session), the
 * signed-in account page (RLS says it is their order), /track (order number
 * AND email matched), the confirmation email, and the studio.
 *
 * The key is `INVOICE_SECRET` if it is set, otherwise derived from the
 * service-role key, which every deploy that can read an order already has.
 * Rotating either one invalidates every invoice link ever sent; a customer
 * whose old link stops working can get a fresh one from /track.
 *
 * ## What it says about tax
 *
 * The shop is not registered for GST (lib/config.ts `gstRegistered`). An
 * unregistered business must not issue a "tax invoice" or show a GST amount,
 * so the document is titled "Invoice" and says no GST was charged. The day
 * the flag flips, it becomes a tax invoice with GST shown as 1/11 of the
 * total, because shop prices are GST-inclusive.
 */

function secret(): string | null {
  const explicit = process.env.INVOICE_SECRET;
  if (explicit) return explicit;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!service) return null;
  return createHmac("sha256", service).update("bam-invoice-key-v1").digest("hex");
}

export function invoiceToken(orderId: string): string | null {
  const key = secret();
  if (!key) return null;
  return createHmac("sha256", key)
    .update(`invoice:v1:${orderId}`)
    .digest("base64url")
    .slice(0, 32);
}

function tokenMatches(orderId: string, given: string): boolean {
  const want = invoiceToken(orderId);
  if (!want || given.length !== want.length) return false;
  return timingSafeEqual(Buffer.from(want), Buffer.from(given));
}

/** The relative link to an order's invoice page, or null with no secret. */
export function invoicePath(order: { id: string; order_number: string | null }): string | null {
  if (!order.order_number) return null;
  const token = invoiceToken(order.id);
  if (!token) return null;
  return `/invoice/${encodeURIComponent(order.order_number)}?t=${token}`;
}

/** The PDF version of the same link. */
export function invoicePdfPath(order: { id: string; order_number: string | null }): string | null {
  const page = invoicePath(order);
  if (!page) return null;
  const [path, query] = page.split("?");
  return `${path}/pdf?${query}`;
}

/**
 * The invoice link for an order known only by its number, for pages that have
 * already established the visitor owns it (the confirmation page). Never
 * throws; null means "do not offer a link".
 */
export async function invoicePathForNumber(orderNumber: string): Promise<string | null> {
  try {
    const admin = createAdminClient();
    const { data } = await admin
      .from("orders")
      .select("id, order_number")
      .eq("order_number", orderNumber)
      .neq("status", "pending")
      .maybeSingle();
    return data ? invoicePath(data as { id: string; order_number: string }) : null;
  } catch {
    return null;
  }
}

export type InvoiceLine = {
  description: string;
  detail: string | null;
  quantity: number;
  unitCents: number;
  totalCents: number;
};

export type Invoice = {
  number: string;
  issuedAt: string;
  status: string;
  paidBy: string;
  customer: { name: string; email: string; address: string[] };
  lines: InvoiceLine[];
  subtotalCents: number;
  /** Negative when the order subtotal is below the line total (bundle discounts). */
  adjustmentCents: number;
  shippingCents: number;
  shippingLabel: string;
  totalCents: number;
  gst: { registered: boolean; amountCents: number | null };
  seller: {
    name: string;
    abn: string | null;
    location: string;
    email: string | null;
    phone: string;
  };
};

const PAYMENT_LABEL: Record<string, string> = {
  card: "Card",
  cash: "Cash",
  bank_transfer: "Bank transfer",
  other: "Other",
};

function str(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function addressLines(raw: unknown): { name: string; lines: string[] } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { name: "", lines: [] };
  const a = raw as Record<string, unknown>;
  const name = [str(a.first_name), str(a.last_name)].filter(Boolean).join(" ") || str(a.name);
  const locality = [str(a.suburb) || str(a.city), str(a.state), str(a.postcode) || str(a.postal_code)]
    .filter(Boolean)
    .join(" ");
  const lines = [str(a.line1), str(a.line2), locality, str(a.country) && str(a.country) !== "AU" ? str(a.country) : ""]
    .filter(Boolean);
  return { name, lines };
}

/**
 * Loads an invoice, or null when the number is unknown, the order is not paid,
 * or the token does not match. All three come back the same way on purpose, so
 * a guess learns nothing about which order numbers exist.
 */
export async function getInvoice(orderNumber: string, token: string): Promise<Invoice | null> {
  if (!orderNumber || !token || token.length > 64) return null;
  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return null;
  }

  const { data, error } = await admin
    .from("orders")
    .select(
      "id, order_number, email, status, subtotal, shipping, total, shipping_method, " +
        "shipping_address, created_at, channel, payment_method, " +
        "order_items(product_name, variant_label, unit_price, quantity)",
    )
    .eq("order_number", orderNumber)
    .maybeSingle();
  if (error || !data) return null;

  const order = data as unknown as {
    id: string;
    order_number: string;
    email: string;
    status: string;
    subtotal: number;
    shipping: number;
    total: number;
    shipping_method: string;
    shipping_address: unknown;
    created_at: string;
    channel: string | null;
    payment_method: string | null;
    order_items: { product_name: string; variant_label: string | null; unit_price: number; quantity: number }[] | null;
  };

  if (!tokenMatches(order.id, token)) return null;
  if (order.status === "pending") return null;

  const lines: InvoiceLine[] = (order.order_items ?? []).map((item) => ({
    description: item.product_name,
    detail: item.variant_label ? item.variant_label : null,
    quantity: item.quantity,
    unitCents: item.unit_price,
    totalCents: item.unit_price * item.quantity,
  }));
  const lineTotal = lines.reduce((sum, line) => sum + line.totalCents, 0);
  const adjustmentCents = lines.length > 0 ? order.subtotal - lineTotal : 0;

  const { name, lines: address } = addressLines(order.shipping_address);
  const paidBy =
    order.channel && order.channel !== "website"
      ? PAYMENT_LABEL[order.payment_method ?? ""] ?? "Paid in person"
      : "Card, paid online via Stripe";

  return {
    number: order.order_number,
    issuedAt: order.created_at,
    status: order.status,
    paidBy,
    customer: {
      name,
      email: order.email && order.email !== "unknown" ? order.email : "",
      address,
    },
    lines,
    subtotalCents: order.subtotal,
    adjustmentCents,
    shippingCents: order.shipping,
    shippingLabel:
      order.shipping_method === "express"
        ? "Express post"
        : order.shipping_method === "pickup"
          ? "Pick-up"
          : "Standard post",
    totalCents: order.total,
    gst: {
      registered: SHOP.gstRegistered,
      amountCents: SHOP.gstRegistered ? Math.round(order.total / 11) : null,
    },
    seller: {
      name: SHOP.name,
      abn: SHOP.abn,
      location: `${SHOP.city} NSW, ${SHOP.country}`,
      email: SHOP.hasSupportEmail ? SHOP.supportEmail : null,
      phone: SHOP.phone.display,
    },
  };
}
