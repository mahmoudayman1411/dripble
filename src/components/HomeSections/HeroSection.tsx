"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import landingImg from "@/images/desktopLanding.png";
import mobileImg from "@/images/mobileLanding.png";

export default function HeroSection() {
  return (
    <section className="relative min-h-[calc(100svh-4rem)] w-full overflow-hidden bg-stone-950 md:min-h-screen">
      {/* Full-bleed campaign image, matching the mobile reference composition. */}
      <Image
        src={landingImg}
        alt=""
        fill
        sizes="100vw"
        className="hidden object-cover object-center md:block"
        priority
      />

      <div className="absolute inset-0 md:hidden">
        <Image
          src={mobileImg}
          alt=""
          fill
          sizes="100vw"
          className="object-cover object-center"
          priority
        />
      </div>

      {/* ── Dark overlay with gradient for better readability ── */}
      <div className="absolute inset-0 bg-gradient-to-b from-black/10 via-black/20 via-35% to-black/95 md:bg-black/30 md:bg-gradient-to-b md:from-black/40 md:via-transparent md:to-black/50" />

      {/* ── Content ── */}
      <div className="relative z-10 flex min-h-[calc(100svh-4rem)] flex-col items-center justify-end px-5 pb-24 pt-10 text-center sm:px-8 sm:pb-28 md:min-h-screen md:items-start md:justify-center md:px-16 md:py-10 md:pb-10 md:text-left lg:px-24">
        {/* Badge */}
        <div className="mb-5 flex max-w-full items-center gap-2 rounded-full border border-white/35 bg-black/35 px-3 py-1.5 text-xs text-white backdrop-blur-md sm:mb-6 sm:px-4 sm:text-sm">
          <span className="h-2 w-2 animate-pulse rounded-full bg-[#ff0004]" />
          What’s New
          <span className="ml-1 rounded-full bg-[#ff0004] px-2.5 py-0.5 text-[11px] font-bold text-amber-950 uppercase tracking-wide">
            Shop Now
          </span>
        </div>

        {/* Eyebrow */}
        <p className="mb-3 text-[11px] uppercase tracking-[0.18em] text-white/85 sm:mb-4 sm:text-xs sm:tracking-[0.2em]">
          drip your club Jersey
        </p>

        {/* Headline */}
        <h1 className="max-w-4xl text-center font-serif text-[clamp(2.8rem,11vw,4.6rem)] font-bold leading-[0.98] tracking-tight text-white md:text-left md:text-6xl md:leading-[1.1] lg:text-7xl">
          <span className="block">Where Dribble</span>
          <span className="block text-white/70">Meets Drip</span>
        </h1>

        {/* Description */}
        <p className="mt-4 max-w-xl text-center font-serif text-base leading-relaxed text-white/90 sm:mt-6 sm:text-lg md:text-left md:font-sans md:text-xl">
          Elevate your game-day style with premium football jerseys inspired by
          the world&apos;s greatest clubs.{" "}
        </p>

        {/* CTAs */}
        <div className="mt-6 flex w-full flex-wrap items-center justify-center gap-4 sm:mt-8 md:mt-10 md:justify-start">
          <Button
            asChild
            size="lg"
            className="h-12 w-full max-w-sm rounded-full bg-white px-6 font-serif text-base font-medium text-stone-900 shadow-lg transition-colors hover:bg-black hover:text-white sm:h-14 sm:text-lg sm:w-auto sm:px-10 md:font-sans md:hover:scale-105"
          >
            <Link href="/products">
              Shop the collection
              <ArrowRight className="ml-2 h-4 w-4" />
            </Link>
          </Button>
        </div>
      </div>

      {/* ── Scroll hint ── */}
      <div className="absolute bottom-3 left-1/2 z-10 hidden -translate-x-1/2 flex-col items-center gap-2 sm:flex md:bottom-8">
        <span className="text-[10px] uppercase tracking-[0.2em] text-white/50">
          Scroll
        </span>
        <div className="h-12 w-px bg-gradient-to-b from-white/50 to-transparent" />
      </div>
    </section>
  );
}
