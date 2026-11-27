/**
 * What the pieces are made of, said once and reused on the home page, the
 * about page, every product page and the FAQ.
 *
 * Owner's brief, 26 Nov 2026: customers should know the filament is Bambu Lab
 * PLA, that it is safe, and that the pieces are made in Australia.
 *
 * Every sentence here has to stay true for Bambu Lab's standard PLA, which is
 * what the claims are checked against:
 *
 * - PLA is a plant-derived plastic (corn and sugarcane). True of PLA itself.
 * - Bambu Lab PLA holds an indoor air quality certification (UL GREENGUARD,
 *   UL 2904) for low emissions while printing. Bambu states this for PLA Basic
 *   as well as PLA Pure.
 * - "Made in Australia" means printed, finished and packed here. It does NOT
 *   say designed here, on purpose: see commit 152b92f, "Say nothing about where
 *   the designs come from".
 *
 * Deliberately NOT claimed, because nothing backs it for every spool we use:
 * food-safe, dishwasher-safe, or certified as a toy (EN 71). Bambu's EN 71-3
 * toy certification belongs to its PLA Pure line only. If the studio switches
 * to PLA Pure across the board, the toy-safety sentence can be added here.
 * The small-parts warning stays either way: a clicker is a choking hazard for
 * a toddler whatever it is printed in.
 */
export const MATERIAL = {
  title: "Safe, plant-based PLA",
  /** One line, for product pages and small spaces. */
  short:
    "Printed in Bambu Lab PLA, a plant-based plastic. Made in Australia.",
  body: [
    "Every piece is printed in PLA from Bambu Lab, one of the best-known names in 3D printing. PLA is a plant-based plastic made from corn and sugarcane, and Bambu Lab's PLA is certified low-emission, so it's a safe, everyday material to handle and keep around the house.",
    "We print, finish and pack everything ourselves in Wollongong, NSW, so your order is made in Australia, not shipped in from overseas.",
  ],
  care: "Not food-safe or dishwasher-safe, and keep small pieces away from children under 3.",
} as const;
