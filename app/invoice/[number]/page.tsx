import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getInvoice } from "@/lib/invoice";
import { InvoiceSheet } from "./InvoiceSheet";
import { PrintButton } from "./PrintButton";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Invoice",
  robots: { index: false, follow: false },
  // The URL carries the token that opens this invoice; keep it out of Referer.
  referrer: "no-referrer",
};

type Params = Promise<{ number: string }>;
type Search = Promise<{ t?: string | string[] }>;

export default async function InvoicePage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: Search;
}) {
  const { number } = await params;
  const raw = (await searchParams).t;
  const token = (Array.isArray(raw) ? raw[0] : raw) ?? "";
  const orderNumber = decodeURIComponent(number);

  const invoice = await getInvoice(orderNumber, token);
  if (!invoice) notFound();

  // The same token opens the PDF; it was just checked against this order.
  const pdf = `/invoice/${encodeURIComponent(invoice.number)}/pdf?t=${encodeURIComponent(token)}`;

  return (
    <div className="mx-auto max-w-[820px] px-5 py-8">
      <div className="no-print mb-6 flex flex-wrap items-center justify-between gap-3">
        <Link href="/" className="text-[14px] font-bold text-accent">
          ← Back to the shop
        </Link>
        <div className="flex flex-wrap gap-2.5">
          <a
            href={pdf}
            className="inline-flex h-11 items-center rounded-full bg-accent px-5 text-[14.5px] font-extrabold text-white hover:bg-accent-dark"
          >
            Download PDF
          </a>
          <PrintButton />
        </div>
      </div>

      <InvoiceSheet invoice={invoice} />
    </div>
  );
}
