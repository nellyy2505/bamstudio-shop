"use client";

/** Opens the browser's print dialog, which also offers "Save as PDF". */
export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex h-11 items-center rounded-full border-2 border-ink bg-white px-5 text-[14.5px] font-extrabold hover:bg-cream"
    >
      Print
    </button>
  );
}
