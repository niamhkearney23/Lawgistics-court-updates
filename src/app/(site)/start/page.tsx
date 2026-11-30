import type { Metadata } from "next";
import { faqs } from "@/content/pilot";
import { faqHeading, faqQuestions, metaDescription, start } from "@/content/start";
import { Closing } from "../pilot/closing";
import { Faq } from "../pilot/faq";
import { Alongside } from "./alongside";
import { Hero } from "./hero";
import { Opening } from "./opening";
import { Path } from "./path";
import { Stops } from "./stops";

export const metadata: Metadata = {
  title: start.name,
  description: metaDescription,
  alternates: { canonical: "/start" },
};

/** The questions a lawyer who has not opened yet asks first, in the offer's own words and in this order. */
const questions = faqQuestions.map((question) => {
  const found = faqs.find((item) => item.question === question);
  if (!found) throw new Error(`The offer page has no FAQ called "${question}"`);
  return found;
});

/**
 * The page for a lawyer about to open their own practice, and how Lawgistics can help. It restates the offer from their
 * side: the five decisions before the first client, what the pilot does before and after the day they open, where it
 * stops, and what else exists and how far along it is. Every enquiry button is the same link to the form. No script runs.
 */
export default function StartPage() {
  return (
    <>
      <Hero />
      <Path />
      <Opening />
      <Stops />
      <Alongside />
      <Faq items={questions} title={faqHeading} />
      <Closing />
    </>
  );
}
