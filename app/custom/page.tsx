import type { Metadata } from "next";
import Link from "next/link";
import { Breadcrumbs, Icon, Pill } from "@/components/ui";
import type { IconName } from "@/components/ui";
import { SHOP } from "@/lib/config";
import { CUSTOM_MODEL } from "@/lib/custom-model";
import { money } from "@/lib/format";
import { MATERIAL } from "@/lib/material";
import { selfCanonical } from "../seo";
import { CustomModelForm } from "./CustomModelForm";

const FROM = money(CUSTOM_MODEL.fromCents);

export const metadata: Metadata = {
  ...selfCanonical("/custom"),
  title: "Your own 3D model",
  description: `Send us a photo or a chibi drawing and we'll design a 3D printed model of it. Quoted after the design, from ${FROM}. Made in ${SHOP.city}, Australia.`,
};

const STEPS: { icon: IconName; title: string; body: string }[] = [
  {
    icon: "camera",
    title: "Send us your picture",
    body: "A photo of you, your kids or your pet, or a chibi drawing. Tell us a bit about what you'd like.",
  },
  {
    icon: "sparkle",
    title: "We design it for you",
    body: "We sketch out your model in 3D, then get back to you with how it looks and what it costs.",
  },
  {
    icon: "box",
    title: "We print and post it",
    body: "Once you're happy and it's paid for, we print it, finish it by hand and post it to you.",
  },
];

export default function CustomModelPage() {
  return (
    <>
      <section className="border-b border-line bg-blush">
        <div className="wrap py-12 lg:py-16">
          <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Your own 3D model" }]} />
          <Pill tone="surface" className="text-accent-dark">
            Made just for you
          </Pill>
          <h1 className="mt-4 mb-4 max-w-[18ch] text-[36px] leading-[1.05] font-bold sm:text-[44px] lg:text-[52px]">
            Turn your picture into a little 3D model.
          </h1>
          <p className="max-w-[540px] text-[17px] text-[#5C4E45]">
            Send us a photo or a chibi version of yourself, a loved one or your
            pet, and we&apos;ll design it and print it for you here in{" "}
            {SHOP.city}.
          </p>
          <p className="mt-5 inline-flex items-baseline gap-2 rounded-2xl bg-white px-4 py-2.5">
            <span className="text-[14px] font-bold text-muted">From</span>
            <b className="text-2xl">{FROM}</b>
            <span className="text-[13px] text-muted">· quoted after we design it</span>
          </p>
        </div>
      </section>

      <section className="wrap pt-12">
        <ol className="grid gap-5 md:grid-cols-3">
          {STEPS.map((step, i) => (
            <li key={step.title} className="card p-6">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-cream">
                <Icon name={step.icon} size={22} />
              </span>
              <h2 className="mt-4 text-lg">
                {i + 1}. {step.title}
              </h2>
              <p className="mt-1.5 text-[14.5px] text-muted">{step.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="wrap pt-10">
        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
          <CustomModelForm />

          <aside className="flex flex-col gap-4">
            <section className="card p-6">
              <h2 className="text-lg">How pricing works</h2>
              <p className="mt-1.5 text-[14px] text-muted">
                Every model is different, so we price it once the design is done.
                Custom models start from {FROM}; bigger or more detailed pieces
                cost more. You&apos;ll see the price before you pay anything, and
                there&apos;s no charge for asking.
              </p>
            </section>

            <section className="card p-6">
              <h2 className="text-lg">Good to know</h2>
              <ul className="mt-2 flex flex-col gap-2 text-[14px] text-muted">
                <li className="flex items-start gap-2">
                  <Icon name="check" size={16} className="mt-0.5 shrink-0 text-good" />
                  <span>{MATERIAL.short}</span>
                </li>
                <li className="flex items-start gap-2">
                  <Icon name="check" size={16} className="mt-0.5 shrink-0 text-good" />
                  <span>Your pictures are kept private and only used for your model.</span>
                </li>
                <li className="flex items-start gap-2">
                  <Icon name="check" size={16} className="mt-0.5 shrink-0 text-good" />
                  <span>
                    We can&apos;t print licensed characters (cartoon, film, game or
                    brand), even as a custom order.
                  </span>
                </li>
              </ul>
            </section>

            <section className="card p-6">
              <h2 className="text-lg">Rather talk it through?</h2>
              <p className="mt-1.5 text-[14px] text-muted">
                Call or text{" "}
                <a href={SHOP.phone.href} className="font-bold text-accent underline underline-offset-2">
                  {SHOP.phone.display}
                </a>
                {SHOP.hasSupportEmail ? (
                  <>
                    {" "}or email{" "}
                    <a
                      href={`mailto:${SHOP.supportEmail}`}
                      className="font-bold text-accent underline underline-offset-2"
                    >
                      {SHOP.supportEmail}
                    </a>
                  </>
                ) : null}
                . Or see our{" "}
                <Link href="/faq#custom" className="font-bold text-accent underline underline-offset-2">
                  FAQ
                </Link>
                .
              </p>
            </section>
          </aside>
        </div>
      </section>
    </>
  );
}
