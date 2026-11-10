"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import Image, { getImageProps, type StaticImageData } from "next/image";
import Link from "next/link";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import useEmblaCarousel from "embla-carousel-react";
import { Button } from "@/components/ui/button";
import blackFridayDesktop from "@/images/blcakFridayDesktop.png";
import blackFridayMobile from "@/images/blcakFridayMobile.png";
import landingImg from "@/images/desktopLanding.png";
import mobileImg from "@/images/mobileLanding.png";

type HeroCopy = {
  eyebrow: string;
  titleLines: [string, string];
  description: string;
  badge: string;
  badgeLabel: string;
};

type HeroSlide = {
  id: string;
  desktopImage: StaticImageData;
  mobileImage: StaticImageData;
  alt: string;
  imageFit: "contain" | "cover";
  overlayClassName?: string;
  ctaPositionClassName?: string;
  content?: HeroCopy;
};

const imagePairs = {
  blackFriday: {
    desktopImage: blackFridayDesktop,
    mobileImage: blackFridayMobile,
  },
  mainHero: {
    desktopImage: landingImg,
    mobileImage: mobileImg,
  },
};

const slides: HeroSlide[] = [
  {
    id: "black-friday",
    ...imagePairs.blackFriday,
    alt: "Black Friday offers on Dripble football jerseys",
    imageFit: "contain",
ctaPositionClassName:
  "inset-x-5 bottom-24 flex justify-center sm:inset-x-8 sm:bottom-28 md:left-[4%] md:right-auto md:bottom-[7%] md:justify-start",
  },
  {
    id: "main-hero",
    ...imagePairs.mainHero,
    alt: "Dripble football jerseys",
    imageFit: "cover",
    overlayClassName:
      "bg-gradient-to-b from-black/10 via-black/20 via-35% to-black/95 md:bg-black/30 md:bg-gradient-to-b md:from-black/40 md:via-transparent md:to-black/50",
    content: {
      badge: "What’s New",
      badgeLabel: "Shop Now",
      eyebrow: "drip your club Jersey",
      titleLines: ["Where Dribble", "Meets Drip"],
      description:
        "Elevate your game-day style with premium football jerseys inspired by the world's greatest clubs.",
    },
  },
];

const ROTATION_INTERVAL = 2000;
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeToReducedMotion(onChange: () => void) {
  const mediaQuery = window.matchMedia(REDUCED_MOTION_QUERY);
  mediaQuery.addEventListener("change", onChange);
  return () => mediaQuery.removeEventListener("change", onChange);
}

function getReducedMotionSnapshot() {
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

function getReducedMotionServerSnapshot() {
  return true;
}

function ShopNowCta() {
  return (
    <Button
      asChild
      size="lg"
      className="h-12 w-full max-w-sm rounded-full bg-white px-6 font-serif text-base font-medium text-stone-900 shadow-lg transition-colors hover:bg-black hover:text-white focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-stone-950 sm:h-14 sm:w-auto sm:px-10 sm:text-lg md:font-sans md:hover:scale-105"
    >
      <Link href="/products" aria-label="Shop now">
        SHOP NOW
        <ArrowRight aria-hidden="true" className="ml-2 h-4 w-4" />
      </Link>
    </Button>
  );
}

function ResponsiveHeroImage({
  slide,
  isFirst,
}: {
  slide: HeroSlide;
  isFirst: boolean;
}) {
  const mobileImage = getImageProps({
    src: slide.mobileImage,
    alt: slide.alt,
    sizes: "100vw",
  }).props;

  return (
    <picture className="absolute inset-0 block">
      <source
        media="(max-width: 767px)"
        srcSet={mobileImage.srcSet}
        sizes={mobileImage.sizes}
        width={slide.mobileImage.width}
        height={slide.mobileImage.height}
      />
      <Image
        src={slide.desktopImage}
        alt={slide.alt}
        fill
        sizes="100vw"
        loading={isFirst ? "eager" : "lazy"}
        fetchPriority={isFirst ? "high" : "low"}
        className={`${slide.imageFit === "contain" ? "object-contain" : "object-cover"} object-center`}
      />
    </picture>
  );
}

function HeroSlideContent({ content }: { content: HeroCopy }) {
  return (
    <div className="relative z-10 flex min-h-[calc(100svh-4rem)] flex-col items-center justify-end px-5 pb-24 pt-10 text-center sm:px-8 sm:pb-28 md:min-h-screen md:items-start md:justify-center md:px-16 md:py-10 md:pb-10 md:text-left lg:px-24">
      <div className="mb-5 flex max-w-full items-center gap-2 rounded-full border border-white/35 bg-black/35 px-3 py-1.5 text-xs text-white backdrop-blur-md sm:mb-6 sm:px-4 sm:text-sm">
        <span className="h-2 w-2 animate-pulse rounded-full bg-[#ff0004]" />
        {content.badge}
        <span className="ml-1 rounded-full bg-[#ff0004] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-amber-950">
          {content.badgeLabel}
        </span>
      </div>

      <p className="mb-3 text-[11px] uppercase tracking-[0.18em] text-white/85 sm:mb-4 sm:text-xs sm:tracking-[0.2em]">
        {content.eyebrow}
      </p>

      <h1 className="max-w-4xl text-center font-serif text-[clamp(2.8rem,11vw,4.6rem)] font-bold leading-[0.98] tracking-tight text-white md:text-left md:text-6xl md:leading-[1.1] lg:text-7xl">
        <span className="block">{content.titleLines[0]}</span>
        <span className="block text-white/70">{content.titleLines[1]}</span>
      </h1>

      <p className="mt-4 max-w-xl text-center font-serif text-base leading-relaxed text-white/90 sm:mt-6 sm:text-lg md:text-left md:font-sans md:text-xl">
        {content.description}
      </p>

      <div className="mt-6 flex w-full flex-wrap items-center justify-center gap-4 sm:mt-8 md:mt-10 md:justify-start">
        <ShopNowCta />
      </div>
    </div>
  );
}

function HeroSlideView({
  slide,
  isFirst,
}: {
  slide: HeroSlide;
  isFirst: boolean;
}) {
  return (
    <article className="relative min-h-[calc(100svh-4rem)] w-full overflow-hidden bg-stone-950 md:min-h-screen">
      <ResponsiveHeroImage slide={slide} isFirst={isFirst} />
      {slide.overlayClassName ? (
        <div className={`absolute inset-0 ${slide.overlayClassName}`} />
      ) : null}

      {slide.content ? <HeroSlideContent content={slide.content} /> : null}
      {!slide.content && slide.ctaPositionClassName ? (
        <div className={`absolute z-10 ${slide.ctaPositionClassName}`}>
          <ShopNowCta/>
        </div>
      ) : null}
      {slide.content ? (
        <div className="absolute bottom-3 left-1/2 z-10 hidden -translate-x-1/2 flex-col items-center gap-2 sm:flex md:bottom-8">
          <span className="text-[10px] uppercase tracking-[0.2em] text-white/50">
            Scroll
          </span>
          <div className="h-12 w-px bg-gradient-to-b from-white/50 to-transparent" />
        </div>
      ) : null}
    </article>
  );
}

export default function HeroSection() {
  const reducedMotion = useSyncExternalStore(
    subscribeToReducedMotion,
    getReducedMotionSnapshot,
    getReducedMotionServerSnapshot,
  );
  const [carouselRef, carouselApi] = useEmblaCarousel({
    loop: slides.length > 1,
    startIndex: 0,
    duration: reducedMotion ? 0 : 25,
  });
  const [activeIndex, setActiveIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const paused = hovered || focused;
  const [timerResetKey, setTimerResetKey] = useState(0);
  const hasMultipleSlides = slides.length > 1;

  const syncActiveIndex = useCallback(() => {
    if (carouselApi) setActiveIndex(carouselApi.selectedScrollSnap());
  }, [carouselApi]);

  useEffect(() => {
    if (!carouselApi) return;
    carouselApi.on("select", syncActiveIndex);
    return () => {
      carouselApi.off("select", syncActiveIndex);
    };
  }, [carouselApi, syncActiveIndex]);

  useEffect(() => {
    if (!carouselApi || !hasMultipleSlides || paused || reducedMotion) return;
    const timer = window.setTimeout(
      () => carouselApi.scrollNext(),
      ROTATION_INTERVAL,
    );
    return () => window.clearTimeout(timer);
  }, [
    activeIndex,
    carouselApi,
    hasMultipleSlides,
    paused,
    reducedMotion,
    timerResetKey,
  ]);

  const navigateTo = (index: number) => {
    carouselApi?.scrollTo(index);
    setTimerResetKey((current) => current + 1);
  };

  const navigatePrevious = () => {
    carouselApi?.scrollPrev();
    setTimerResetKey((current) => current + 1);
  };

  const navigateNext = () => {
    carouselApi?.scrollNext();
    setTimerResetKey((current) => current + 1);
  };

  const onBlur = (event: React.FocusEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setFocused(false);
    }
  };

  return (
    <section
      aria-label="Dripble featured banners"
      aria-roledescription="carousel"
      className="group relative w-full overflow-hidden bg-stone-950"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={onBlur}
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          navigatePrevious();
        } else if (event.key === "ArrowRight") {
          event.preventDefault();
          navigateNext();
        }
      }}
    >
      <div ref={carouselRef} className="overflow-hidden">
        <div className="flex touch-pan-y">
          {slides.map((slide, index) => (
            <div
              key={slide.id}
              role="group"
              aria-roledescription="slide"
              aria-label={`${index + 1} of ${slides.length}`}
              aria-hidden={index !== activeIndex}
              inert={index !== activeIndex}
              className="min-w-0 shrink-0 grow-0 basis-full"
            >
              <HeroSlideView slide={slide} isFirst={index === 0} />
            </div>
          ))}
        </div>
      </div>

      {hasMultipleSlides ? (
        <>
          <button
            type="button"
            aria-label="Previous slide"
            onClick={navigatePrevious}
            className="absolute left-3 top-1/2 z-20 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-black/45 text-white backdrop-blur-sm transition-colors hover:bg-black/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:left-6"
          >
            <ChevronLeft aria-hidden="true" className="h-5 w-5" />
          </button>
          <button
            type="button"
            aria-label="Next slide"
            onClick={navigateNext}
            className="absolute right-3 top-1/2 z-20 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-black/45 text-white backdrop-blur-sm transition-colors hover:bg-black/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:right-6"
          >
            <ChevronRight aria-hidden="true" className="h-5 w-5" />
          </button>

          <div className="absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 gap-2 rounded-full bg-black/35 px-3 py-2 backdrop-blur-sm">
            {slides.map((slide, index) => (
              <button
                key={`${slide.id}-pagination`}
                type="button"
                aria-label={`Go to slide ${index + 1}`}
                aria-current={activeIndex === index ? "true" : undefined}
                onClick={() => navigateTo(index)}
                className={`h-2.5 w-2.5 rounded-full ring-1 ring-white/80 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black ${activeIndex === index ? "bg-white" : "bg-white/40 hover:bg-white/75"}`}
              />
            ))}
          </div>
        </>
      ) : null}
    </section>
  );
}
