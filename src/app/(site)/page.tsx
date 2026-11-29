import type { Metadata } from "next";
import { Hero } from "@/components/home/hero";
import { Problem } from "@/components/home/problem";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

export default function HomePage() {
  return (
    <>
      <Hero />
      <Problem />
    </>
  );
}
