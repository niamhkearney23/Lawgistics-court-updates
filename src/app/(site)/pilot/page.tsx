import type { Metadata } from "next";
import { pilot } from "@/content/pilot";
import { After } from "./after";
import { Closing } from "./closing";
import { Deliverables } from "./deliverables";
import { Faq } from "./faq";
import { Fee } from "./fee";
import { Fit } from "./fit";
import { Hero } from "./hero";
import { Problem } from "./problem";
import { Scope } from "./scope";
import { Timeline } from "./timeline";
import { You } from "./you";

export const metadata: Metadata = {
  title: `The ${pilot.name}`,
  description:
    "What the Lawgistics Practice Operations Pilot covers: who it suits, the six deliverables, the timeline of about six weeks, what you need to provide, what is excluded and what happens afterwards.",
  alternates: { canonical: "/pilot" },
};

/**
 * The offer, drawn as a set: a title sheet, the problem, who it is for, what you receive, the six weeks, what we
 * need from you, where it stops, what happens after, the fee, the questions, and the way in. Every enquiry
 * button on the page is the same link to the enquiry form. No script runs here.
 */
export default function PilotPage() {
  return (
    <>
      <Hero />
      <Problem />
      <Fit />
      <Deliverables />
      <Timeline />
      <You />
      <Scope />
      <After />
      <Fee />
      <Faq />
      <Closing />
    </>
  );
}
