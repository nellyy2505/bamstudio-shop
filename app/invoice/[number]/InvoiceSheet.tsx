import { formatDate, money } from "@/lib/format";
import type { Invoice } from "@/lib/invoice";

/** The invoice itself, as it shows on screen and prints. */
export function InvoiceSheet({ invoice }: { invoice: Invoice }) {
  const title = invoice.gst.registered ? "Tax invoice" : "Invoice";
  return (
    <article className="print-sheet card p-8 sm:p-10">
      <header className="flex flex-wrap items-start justify-between gap-6 border-b border-line pb-6">
        <div>
          {/* eslint-disable-next-line @next/next/no-img-element -- small static logo */}
          <img src="/bam-studio-logo.png" alt={invoice.seller.name} className="mb-3 h-12 w-auto" />
          <p className="text-[13.5px] leading-relaxed text-muted">
            {invoice.seller.name}
            <br />
            {invoice.seller.location}
            {invoice.seller.abn ? (
              <>
                <br />
                ABN {invoice.seller.abn}
              </>
            ) : null}
            <br />
            {invoice.seller.phone}
            {invoice.seller.email ? (
              <>
                <br />
                {invoice.seller.email}
              </>
            ) : null}
          </p>
        </div>
        <div className="text-right">
          <h1 className="text-3xl">{title}</h1>
          <dl className="mt-3 grid grid-cols-[auto_auto] justify-end gap-x-4 gap-y-1 text-[13.5px]">
            <dt className="text-muted">Invoice no.</dt>
            <dd className="font-mono font-bold">{invoice.number}</dd>
            <dt className="text-muted">Date</dt>
            <dd>{formatDate(invoice.issuedAt)}</dd>
            <dt className="text-muted">Status</dt>
            <dd className="font-bold">Paid</dd>
          </dl>
        </div>
      </header>

      <section className="grid gap-6 border-b border-line py-6 sm:grid-cols-2">
        <div>
          <h2 className="mb-1.5 text-[12px] font-extrabold tracking-wider text-muted uppercase">Billed to</h2>
          <p className="text-[14px] leading-relaxed">
            {invoice.customer.name || "Customer"}
            {invoice.customer.address.map((line) => (
              <span key={line}>
                <br />
                {line}
              </span>
            ))}
            {invoice.customer.email ? (
              <>
                <br />
                {invoice.customer.email}
              </>
            ) : null}
          </p>
        </div>
        <div>
          <h2 className="mb-1.5 text-[12px] font-extrabold tracking-wider text-muted uppercase">Payment</h2>
          <p className="text-[14px]">{invoice.paidBy}</p>
        </div>
      </section>

      <table className="mt-6 w-full text-[14px]">
        <thead>
          <tr className="border-b border-line text-left text-[12px] tracking-wider text-muted uppercase">
            <th className="pb-2 font-extrabold">Item</th>
            <th className="pb-2 text-right font-extrabold">Qty</th>
            <th className="pb-2 text-right font-extrabold">Price</th>
            <th className="pb-2 text-right font-extrabold">Amount</th>
          </tr>
        </thead>
        <tbody>
          {invoice.lines.map((line, i) => (
            <tr key={i} className="border-b border-line align-top">
              <td className="py-2.5 pr-3">
                <b>{line.description}</b>
                {line.detail ? <div className="text-[12.5px] text-muted">{line.detail}</div> : null}
              </td>
              <td className="py-2.5 text-right">{line.quantity}</td>
              <td className="py-2.5 text-right">{money(line.unitCents)}</td>
              <td className="py-2.5 text-right">{money(line.totalCents)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <dl className="mt-4 ml-auto grid max-w-[300px] grid-cols-[1fr_auto] gap-x-6 gap-y-1.5 text-[14px]">
        {invoice.adjustmentCents !== 0 ? (
          <>
            <dt className="text-muted">{invoice.adjustmentCents < 0 ? "Bundle discount" : "Adjustment"}</dt>
            <dd className="text-right">
              {invoice.adjustmentCents < 0 ? "−" : ""}
              {money(Math.abs(invoice.adjustmentCents))}
            </dd>
          </>
        ) : null}
        <dt className="text-muted">Subtotal</dt>
        <dd className="text-right">{money(invoice.subtotalCents)}</dd>
        <dt className="text-muted">Postage ({invoice.shippingLabel})</dt>
        <dd className="text-right">{money(invoice.shippingCents)}</dd>
        <dt className="border-t border-line pt-2 font-extrabold">Total paid (AUD)</dt>
        <dd className="border-t border-line pt-2 text-right font-extrabold">{money(invoice.totalCents)}</dd>
        {invoice.gst.registered && invoice.gst.amountCents !== null ? (
          <>
            <dt className="text-muted">Includes GST of</dt>
            <dd className="text-right">{money(invoice.gst.amountCents)}</dd>
          </>
        ) : null}
      </dl>

      <footer className="mt-8 border-t border-line pt-5 text-[12.5px] text-muted">
        {invoice.gst.registered ? null : (
          <p>No GST has been charged. {invoice.seller.name} is not registered for GST.</p>
        )}
        <p className="mt-1">Thank you for supporting a small Australian family business.</p>
      </footer>
    </article>
  );
}
