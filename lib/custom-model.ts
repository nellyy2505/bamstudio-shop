/**
 * Custom 3D models from a customer's picture: the rules, in one place.
 *
 * Owner's brief, 26 Nov 2026: the customer uploads a photo or a chibi drawing
 * and leaves their details; the studio designs the model, then contacts them
 * with a price. Prices are quoted after the design and start from $40.
 *
 * Safe to import from a client component: plain constants only.
 */
export const CUSTOM_MODEL = {
  /** "From $40". A floor stated to the customer, not a price charged here. */
  fromCents: 4000,
  maxPhotos: 3,
  /** Per picture, after the browser has shrunk it. */
  maxPhotoBytes: 8 * 1024 * 1024,
  photoTypes: ["image/jpeg", "image/png", "image/webp"] as readonly string[],
  /** Private. The route creates it on first use. */
  bucket: "custom-requests",
} as const;
