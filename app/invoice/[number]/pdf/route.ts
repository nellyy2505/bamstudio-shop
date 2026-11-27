import { getInvoice } from "@/lib/invoice";
import { renderInvoicePdf } from "@/lib/invoice-pdf";
import { clientKey, rateLimitDurable } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /invoice/<number>/pdf?t=<token> - the invoice as a downloadable PDF.
 *
 * Same gate as the page: getInvoice() checks the token against the order and
 * answers null for an unknown number, a wrong token or an unpaid order alike.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ number: string }> },
) {
  const limit = await rateLimitDurable(clientKey(request, "invoice-pdf"), 20, 60_000);
  if (!limit.ok) {
    return new Response("Too many requests", {
      status: 429,
      headers: { "Retry-After": String(limit.retryAfter) },
    });
  }

  const { number } = await params;
  const token = new URL(request.url).searchParams.get("t") ?? "";
  const invoice = await getInvoice(decodeURIComponent(number), token);
  if (!invoice) return new Response("Not found", { status: 404 });

  const bytes = await renderInvoicePdf(invoice);
  const filename = `BamStudio-invoice-${invoice.number.replace(/[^A-Za-z0-9-]/g, "")}.pdf`;
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}

