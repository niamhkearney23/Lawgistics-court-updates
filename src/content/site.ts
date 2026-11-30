/**
 * Facts about the organisation that appear across the site.
 *
 * Anything set to null is NOT YET KNOWN. It is never guessed and never shown to the public; it appears in
 * the launch checklist (src/content/launch.ts, /admin/launch) until someone fills it in here.
 *
 * Where a value is filled in, the comment says where it was verified.
 */

export const site = {
  /** The brand as used on lawgistics.my. */
  name: "Lawgistics",
  descriptor: "Practice operations",
  country: "Malaysia",

  /** The existing public site. Verified: Netlify project "lawgistics" serves https://lawgistics.my. */
  mainSiteUrl: "https://lawgistics.my",

  /** Already published on lawgistics.my/contactus and /privacy-policy. Confirm both inboxes are monitored. */
  contactEmail: "hello@lawgistics.my",
  privacyEmail: "privacy@lawgistics.my",

  /**
   * The registered name of the business that will contract with customers and act as data controller,
   * its SSM registration number and its address. None of these appear anywhere in the existing site or
   * repositories, so they are left empty rather than assumed.
   */
  legalEntity: null as string | null,
  registrationNumber: null as string | null,
  registeredAddress: null as string | null,

  /** A phone or WhatsApp number for enquiries, if you want one published. */
  phone: null as string | null,

  /**
   * How quickly an enquiry gets a human reply. lawgistics.my/contactus already promises
   * "within one business day", so the same promise is used here. Change it if you cannot keep it.
   */
  replyPromise: "within one business day",

  /** How long the first conversation is, written to sit before the word "call". */
  firstCallLength: "30-minute",
} as const;

/**
 * The address the site is served from, for canonical links and social previews.
 * SITE_URL wins; on Netlify the platform's own URL variable is used; locally it falls back to localhost.
 */
export function siteUrl(): string {
  // An empty or blank value counts as not set: new URL("") would stop the build with a message that does not say why.
  const address = process.env.SITE_URL?.trim() || process.env.URL?.trim() || "http://localhost:3000";
  return address.replace(/\/+$/, "");
}

export const navigation = [
  { href: "/start", label: "Start a practice" },
  { href: "/pilot", label: "The pilot" },
  { href: "/os", label: "Lawgistics OS" },
  { href: "/about", label: "About" },
] as const;

/**
 * The one action the site asks for. `short` is the visible word where the full label does not fit (the phone header);
 * it is the first word of `label`, so the accessible name stays the whole label.
 */
export const primaryAction = { href: "/discuss", label: "Discuss your practice", short: "Discuss" } as const;

/**
 * Carried on every page. The first sentence is Lawgistics' existing public position (lawgistics.my/terms:
 * "We are not a law firm ... do not provide legal advice"); the second describes this service.
 */
export const standingDisclaimer =
  "Lawgistics is not a law firm and does not give legal advice. The Practice Operations Pilot is an operations and technology service for law practices.";
