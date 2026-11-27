import type { Metadata } from "next";
import { productPhotos } from "@/lib/photos";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ProductGrid } from "@/components/product/ProductCard";
import { Breadcrumbs, Icon, Pill, SectionHead, Stars } from "@/components/ui";
import { ProductBuy } from "./ProductBuy";
import { ProductGallery } from "./ProductGallery";
import { ReviewsSection } from "./ReviewsSection";
import {
  getProductBySlug,
  getRelatedProducts,
  getReviews,
} from "@/lib/queries";
import {
  PRINT_LEAD_TIME,
  SHIPPING,
  SHOP,
  transitDays,
} from "@/lib/config";
import { canReachStudio } from "@/lib/contact";
import { deliveryWindow, money, pluralise } from "@/lib/format";
import { getLadder } from "@/lib/pricing/builder";
import { siteUrl } from "@/lib/stripe";
import { SITE_OPEN_GRAPH } from "../../seo";

export const revalidate = 300;

/*
 * `canReachStudio` comes from lib/contact.ts - the same mailbox-or-social test
 * /track and the legal pages use. The on-site contact form is deliberately not
 * counted: it delivers by emailing the studio mailbox, so it needs both that
 * mailbox and the Resend secrets before it is a channel at all.
 */

type Params = Promise<{ slug: string }>;

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  if (!product) return { title: "Product not found" };

  /*
   * One address per product, declared.
   *
   * A product link is the thing people actually share - out of Instagram, out
   * of a newsletter, off a market QR code - and every one of those hangs a
   * tracking parameter on it. With no canonical, `/product/x?utm_source=ig`
   * was a second product page carrying identical copy. The path is relative:
   * `metadataBase` in app/layout.tsx supplies the origin from `siteUrl()`, so
   * attaching the custom domain stays a rebuild. See `app/seo.ts`.
   *
   * `SITE_OPEN_GRAPH` is spread rather than `type` being retyped, because an
   * `openGraph` key REPLACES the root layout's wholesale - which is what the
   * previous version of this block was silently doing, losing `siteName` and
   * `locale` on every product page in the shop.
   */
  const path = `/product/${product.slug}`;
  const firstPhoto = productPhotos(product)[0];

  return {
    title: product.short_name,
    description: product.description.slice(0, 155),
    alternates: { canonical: path },
    openGraph: {
      ...SITE_OPEN_GRAPH,
      url: path,
      title: `${product.short_name} · ${SHOP.name}`,
      description: product.description.slice(0, 155),
      ...(firstPhoto ? { images: [{ url: firstPhoto.src, alt: firstPhoto.alt }] } : {}),
    },
  };
}

export default async function ProductPage({ params }: { params: Params }) {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  if (!product) notFound();

  /*
   * The ladder, for the structured data's price range. Only read for the two
   * products that need it: every other product emits a plain Offer at its own
   * price and has no business paying for this query.
   */
  const letterRungs: { units: number; priceCents: number }[] =
    product.personalisation_mode === "builder"
      ? (await getLadder("letter_caps")).rungs
      : [];

  const [related, reviews] = await Promise.all([
    getRelatedProducts(product, 4),
    getReviews(product.id),
  ]);

  const readyToShip = product.stock_on_hand > 0;

  /*
   * Nothing is warehoused by default - anything not already printed is made
   * to order, which is PreOrder, not OutOfStock. This is the same
   * `readyToShip` the visible stock line below is drawn from, deliberately:
   * Google requires the structured data to state what the page states, and
   * two derivations of "is it in stock" would eventually disagree.
   */
  const availability = readyToShip
    ? "https://schema.org/InStock"
    : "https://schema.org/PreOrder";
  const offerUrl = `${siteUrl()}/product/${product.slug}`;

  /*
   * A builder charm has no single price, and the page has never claimed one.
   *
   * Defect this closes: `offers` was a flat `Offer` with
   * `price: product.price` for every product, including the two priced by
   * name length. The headline on this very page renders "From $4.00" for
   * those (see the `personalisation_mode === "builder"` branch below), while
   * the structured data told Google the price simply WAS $4.00 - so a search
   * result could advertise $4.00 for a four-letter name that costs $7.00.
   * That is a price representation the page itself contradicts, made to a
   * consumer, by an Australian trader; the same reason `supabase/seed.sql`
   * seeds no reviews applies to it. schema.org's answer for a price that
   * varies is AggregateOffer with lowPrice/highPrice, so that is what a
   * builder product emits.
   *
   * `lowPrice` is `product.price`, which for a builder product is the ladder's
   * cheapest rung: `withBuilderPrices()` in lib/queries.ts substitutes it, so
   * this is the same figure the page prints after the word "From" and there is
   * no second opinion here. `highPrice` is the dearest rung, read from the same
   * ladder, floored at `lowPrice` so the range can never come out inverted.
   *
   * Both used to come from a constant, and the low one used to come from a
   * seeded copy of that constant in `products.price`, which is how this page
   * came to advertise $4.00 for a ladder that started at $3.50.
   */
  const priced =
    product.personalisation_mode === "builder"
      ? {
          "@type": "AggregateOffer",
          priceCurrency: "AUD",
          lowPrice: (product.price / 100).toFixed(2),
          highPrice: (
            Math.max(product.price, ...letterRungs.map((r) => r.priceCents)) / 100
          ).toFixed(2),
        }
      : {
          "@type": "Offer",
          priceCurrency: "AUD",
          price: (product.price / 100).toFixed(2),
        };

  // Structured data helps the listing show its price in search.
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.description,
    sku: product.sku,
    image: productPhotos(product).map((p) => p.src),
    brand: { "@type": "Brand", name: SHOP.name },
    /*
     * No reviews have ever been written, so `review_count` is 0 everywhere
     * and this stays absent. Keep the guard: an `aggregateRating` on a
     * product with no reviews is a fabricated rating in a search result and
     * a breach of Google's own structured-data policy, and `public.products`
     * still defaults `rating` to 5.0 - so dropping the condition would print
     * five stars for the whole catalogue.
     */
    aggregateRating:
      product.review_count > 0
        ? {
            "@type": "AggregateRating",
            ratingValue: product.rating,
            reviewCount: product.review_count,
          }
        : undefined,
    offers: { ...priced, availability, url: offerUrl },
  };

  // JSON.stringify does not escape the less-than sign, so a product name
  // containing a closing script tag would break out of the tag below and
  // inject markup. The unicode escape is still valid JSON and parses back to
  // the identical string, so consumers see no difference.
  const jsonLdHtml = JSON.stringify(jsonLd).replace(/</g, "\\u003c");

  return (
    <div className="wrap pt-7">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdHtml }}
      />

      <Breadcrumbs
        items={[
          { label: "Home", href: "/" },
          { label: "Shop", href: "/shop" },
          {
            label: product.category,
            href: `/shop?category=${encodeURIComponent(product.category)}`,
          },
          { label: product.short_name },
        ]}
      />

      <div className="grid items-start gap-10 lg:grid-cols-[1.15fr_1fr] lg:gap-14">
        <ProductGallery product={product} />

        <div>
          <div className="mb-2.5 flex flex-wrap items-center gap-2">
            {product.is_bestseller ? (
              <Pill tone="accent">
                <Icon name="trend" size={13} />
                Bestseller
              </Pill>
            ) : null}
            {product.is_new ? <Pill tone="good">New</Pill> : null}
            {product.is_personalised ? (
              <Pill tone="accent">
                <Icon name="sparkle" size={13} />
                Personalised
              </Pill>
            ) : null}
          </div>

          <h1 className="mb-2 text-[26px] leading-snug md:text-3xl">
            {product.name}
          </h1>

          {/* Nothing to show until a customer actually leaves a review. */}
          {product.review_count > 0 ? (
            <div className="mb-3.5 flex flex-wrap items-center gap-2.5">
              <Stars rating={product.rating} size={16} />
              <b className="text-[14.5px]">{product.rating.toFixed(1)}</b>
              <a
                href="#reviews"
                className="text-[13.5px] text-accent underline underline-offset-2"
              >
                {pluralise(product.review_count, "review")}
              </a>
            </div>
          ) : null}

          <div className="flex flex-wrap items-baseline gap-3">
            <b className="text-3xl">
              {/* Builder charms are priced by letter count, so the headline is
                  a "from" figure - matching the grid card. */}
              {product.personalisation_mode === "builder" ? "From " : ""}
              {money(product.price)}
            </b>
            <span className="text-[13px] text-muted">
              AUD{SHOP.gstRegistered ? " · GST included" : ""}
            </span>
          </div>

          <p
            className={`mt-1.5 mb-5 text-[13px] font-extrabold ${
              readyToShip ? "text-good" : "text-muted"
            }`}
          >
            {readyToShip ? (
              <>
                <Icon name="check" size={14} className="inline" />{" "}
                {product.stock_on_hand} ready to ship, more printed to order
              </>
            ) : (
              <>
                <Icon name="box" size={14} className="inline" /> Printed to order
                in {PRINT_LEAD_TIME.label}
              </>
            )}
          </p>

          <ProductBuy product={product} />

          <div className="card mt-5 flex flex-col gap-3 p-4 text-[13.5px]">
            <p className="flex items-start gap-2.5">
              <Icon name="truck" size={18} className="mt-0.5 shrink-0" />
              <span>
                <b>Estimated delivery {deliveryWindow(...transitDays("standard"))}</b>
                <br />
                {/* Postage is priced per basket by weight, so no per-product
                    figure can be right. The two thresholds are the shop's own
                    promotion and are true on every product page - but they are
                    read off the basket subtotal, not off this product, so the
                    sentence names the amounts and never claims this item
                    reaches them. */}
                {Math.round((1 - SHIPPING.subsidisedShare) * 100)}% off standard
                post from{" "}
                {money(SHIPPING.subsidyThreshold)}, free from{" "}
                {money(SHIPPING.freeThreshold)}.
              </span>
            </p>
            <p className="flex items-start gap-2.5">
              <Icon name="box" size={18} className="mt-0.5 shrink-0" />
              <span>
                Made in {SHOP.city}, Australia, ready to post in{" "}
                {PRINT_LEAD_TIME.label}
              </span>
            </p>
            <p className="flex items-start gap-2.5">
              <Icon name="heart" size={18} className="mt-0.5 shrink-0" />
              <span>
                Printed in safe, plant-based Bambu Lab PLA ·{" "}
                <Link
                  href="/faq#materials"
                  className="text-accent underline underline-offset-2"
                >
                  About our materials
                </Link>
              </span>
            </p>
            <p className="flex items-start gap-2.5">
              <Icon name="shield" size={18} className="mt-0.5 shrink-0" />
              <span>
                {product.is_personalised
                  ? "Personalised, so returnable only if faulty · "
                  : "30-day returns on unused items · "}
                <Link
                  href="/legal/refunds"
                  className="text-accent underline underline-offset-2"
                >
                  Refund policy
                </Link>
              </span>
            </p>
          </div>

          <div className="mt-5">
            {(product.details ?? []).map((detail, index) => (
              <details
                key={detail.title}
                open={index === 0}
                className="group border-t border-line py-4"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between text-[14.5px] font-extrabold">
                  {detail.title}
                  <Icon
                    name="plus"
                    size={16}
                    className="group-open:hidden"
                  />
                  <Icon
                    name="minus"
                    size={16}
                    className="hidden group-open:block"
                  />
                </summary>
                <p className="mt-2.5 text-sm text-muted">{detail.body}</p>
              </details>
            ))}
          </div>

          <div className="mt-5 flex items-center gap-4 rounded-2xl bg-cream p-4">
            <span className="flex h-13 w-13 items-center justify-center rounded-full bg-surface font-display text-xl font-bold">
              B
            </span>
            <div className="flex-1">
              <b className="text-[14.5px]">{SHOP.name}</b>
              {/* "Usually replies within a day" is gone: nothing measures or
                  guarantees a reply time, and /api/contact cannot even deliver
                  the enquiry unless the Resend secrets and a studio mailbox are
                  both set. Where the studio is is a fact we can stand behind, so
                  that is all the line claims now. */}
              <p className="text-[12.5px] text-muted">
                {SHOP.city}, {SHOP.country}
              </p>
            </div>
            <Link
              href="/contact"
              className="flex h-11 items-center gap-2 rounded-full border border-line2 bg-surface px-4 text-sm font-extrabold hover:border-ink"
            >
              <Icon name="msg" size={16} />
              {/* Same call as /track: with no mailbox and no social account
                  there is nothing to message, and /contact says so. */}
              {canReachStudio ? "Message" : "Contact"}
            </Link>
          </div>
        </div>
      </div>

      <ReviewsSection product={product} reviews={reviews} />

      {related.length > 0 ? (
        <section className="mt-16">
          <SectionHead
            title="You may also like"
            href="/shop"
            linkText="Shop all"
          />
          <ProductGrid products={related} />
        </section>
      ) : null}
    </div>
  );
}
