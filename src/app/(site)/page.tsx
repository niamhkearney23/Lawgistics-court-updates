import type { Metadata } from "next";
import { Hero } from "@/components/home/hero";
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
    </>
  );
}
