import type { Metadata } from "next";
import { Cta } from "@/components/home/cta";
import { Hero } from "@/components/home/hero";
import { Lawyer } from "@/components/home/lawyer";
import { OsSection } from "@/components/home/os-section";
import { PilotSection } from "@/components/home/pilot";
import { Problem } from "@/components/home/problem";
import { Services } from "@/components/home/services";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

export default function HomePage() {
  return (
    <>
      <Hero />
      <Problem />
      <Services />
      <PilotSection />
      <OsSection />
      <Lawyer />
      <Cta />
    </>
  );
}
