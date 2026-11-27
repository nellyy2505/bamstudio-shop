import { readFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { formatDate, money } from "@/lib/format";
import type { Invoice } from "@/lib/invoice";

/**
 * The standard PDF fonts only encode Latin-1 (WinAnsi). A customer called
 * "Nguyễn" or a charm spelling a name with an emoji would throw, so text is
 * folded to its closest Latin form and anything left over becomes "?". The
 * HTML invoice shows the original characters.
 */
function latin(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[đĐ]/g, (c) => (c === "đ" ? "d" : "D"))
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—−]/g, "-")
    .replace(/[^\x20-\x7e\xa0-\xff]/g, "?");
}

const INK = rgb(0.17, 0.15, 0.14);
const MUTED = rgb(0.45, 0.42, 0.39);
const RULE = rgb(0.85, 0.82, 0.78);

export async function renderInvoicePdf(invoice: Invoice): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`Invoice ${invoice.number}`);
  doc.setAuthor(invoice.seller.name);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const A4: [number, number] = [595.28, 841.89];
  let page = doc.addPage(A4);
  const margin = 50;
  const right = A4[0] - margin;
  let y = A4[1] - margin;

  const text = (p: PDFPage, s: string, x: number, yy: number, size = 10, font: PDFFont = regular, color = INK) =>
    p.drawText(latin(s), { x, y: yy, size, font, color });
  const textRight = (p: PDFPage, s: string, xr: number, yy: number, size = 10, font: PDFFont = regular, color = INK) => {
    const t = latin(s);
    p.drawText(t, { x: xr - font.widthOfTextAtSize(t, size), y: yy, size, font, color });
  };
  const rule = (p: PDFPage, yy: number) =>
    p.drawLine({ start: { x: margin, y: yy }, end: { x: right, y: yy }, thickness: 0.7, color: RULE });

  // Logo, if the file is there (it is, in the image: public/ is copied in).
  try {
    const png = await readFile(path.join(process.cwd(), "public", "bam-studio-logo.png"));
    const logo = await doc.embedPng(png);
    const h = 40;
    const w = (logo.width / logo.height) * h;
    page.drawImage(logo, { x: margin, y: y - h, width: w, height: h });
  } catch {
    text(page, invoice.seller.name, margin, y - 20, 18, bold);
  }

  const title = invoice.gst.registered ? "Tax invoice" : "Invoice";
  textRight(page, title, right, y - 18, 22, bold);
  let ry = y - 40;
  for (const [label, value] of [
    ["Invoice no.", invoice.number],
    ["Date", formatDate(invoice.issuedAt)],
    ["Status", "Paid"],
  ]) {
    textRight(page, value, right, ry, 10, bold);
    textRight(page, label, right - 110, ry, 10, regular, MUTED);
    ry -= 14;
  }

  y -= 56;
  const seller = [
    invoice.seller.name,
    invoice.seller.location,
    invoice.seller.abn ? `ABN ${invoice.seller.abn}` : null,
    invoice.seller.phone,
    invoice.seller.email,
  ].filter((v): v is string => Boolean(v));
  for (const line of seller) {
    text(page, line, margin, y, 9.5, regular, MUTED);
    y -= 12.5;
  }

  y = Math.min(y, ry) - 10;
  rule(page, y);
  y -= 22;

  text(page, "BILLED TO", margin, y, 8.5, bold, MUTED);
  text(page, "PAYMENT", 320, y, 8.5, bold, MUTED);
  y -= 15;
  text(page, invoice.paidBy, 320, y, 10);
  const billed = [
    invoice.customer.name || "Customer",
    ...invoice.customer.address,
    invoice.customer.email || null,
  ].filter((v): v is string => Boolean(v));
  for (const line of billed) {
    text(page, line, margin, y, 10);
    y -= 13.5;
  }

  y -= 10;
  rule(page, y);
  y -= 18;

  const colQty = right - 170;
  const colPrice = right - 85;
  const header = (p: PDFPage, yy: number) => {
    text(p, "ITEM", margin, yy, 8.5, bold, MUTED);
    textRight(p, "QTY", colQty, yy, 8.5, bold, MUTED);
    textRight(p, "PRICE", colPrice, yy, 8.5, bold, MUTED);
    textRight(p, "AMOUNT", right, yy, 8.5, bold, MUTED);
  };
  header(page, y);
  y -= 8;
  rule(page, y);
  y -= 16;

  for (const line of invoice.lines) {
    if (y < 140) {
      page = doc.addPage(A4);
      y = A4[1] - margin;
      header(page, y);
      y -= 24;
    }
    let name = latin(line.description);
    while (name.length > 4 && bold.widthOfTextAtSize(name, 10) > colQty - margin - 40) {
      name = name.slice(0, -2);
    }
    if (name !== latin(line.description)) name = name.trimEnd() + "...";
    text(page, name, margin, y, 10, bold);
    textRight(page, String(line.quantity), colQty, y, 10);
    textRight(page, money(line.unitCents), colPrice, y, 10);
    textRight(page, money(line.totalCents), right, y, 10);
    if (line.detail) {
      y -= 12;
      let detail = latin(line.detail);
      while (detail.length > 4 && regular.widthOfTextAtSize(detail, 8.5) > colQty - margin - 40) {
        detail = detail.slice(0, -2);
      }
      text(page, detail, margin, y, 8.5, regular, MUTED);
    }
    y -= 10;
    rule(page, y);
    y -= 16;
  }

  const totals: [string, string, boolean][] = [];
  if (invoice.adjustmentCents !== 0) {
    totals.push([
      invoice.adjustmentCents < 0 ? "Bundle discount" : "Adjustment",
      `${invoice.adjustmentCents < 0 ? "-" : ""}${money(Math.abs(invoice.adjustmentCents))}`,
      false,
    ]);
  }
  totals.push(["Subtotal", money(invoice.subtotalCents), false]);
  totals.push([`Postage (${invoice.shippingLabel})`, money(invoice.shippingCents), false]);
  totals.push(["Total paid (AUD)", money(invoice.totalCents), true]);
  if (invoice.gst.registered && invoice.gst.amountCents !== null) {
    totals.push(["Includes GST of", money(invoice.gst.amountCents), false]);
  }
  for (const [label, value, strong] of totals) {
    textRight(page, label, colPrice, y, 10, strong ? bold : regular, strong ? INK : MUTED);
    textRight(page, value, right, y, strong ? 11 : 10, strong ? bold : regular);
    y -= strong ? 18 : 15;
  }

  y -= 16;
  rule(page, y);
  y -= 16;
  if (!invoice.gst.registered) {
    text(page, `No GST has been charged. ${invoice.seller.name} is not registered for GST.`, margin, y, 9, regular, MUTED);
    y -= 13;
  }
  text(page, "Thank you for supporting a small Australian family business.", margin, y, 9, regular, MUTED);

  return doc.save();
}
