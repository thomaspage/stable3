import i18n from "../../i18n";
import { useEffect, useRef, useState } from "react";
import {
  BlurredImage,
  Image,
  ImageCarouselContainer,
  Slide,
  Slides,
  PreviewImages,
  PreviewImage,
} from "./ImageCarousel.styles";
import { ImageCarouselProps } from "./ImageCarousel.types";
import { Navigation, Pagination } from "swiper/modules";
import { photoUrl } from "../../utils";

// Swiper styles: the core plus the two modules used (arrows and dots).
import "swiper/css";
import "swiper/css/navigation";
import "swiper/css/pagination";

// Per-slide content. Detects the source image's orientation and only renders
// the blurred backdrop for portrait images — landscape images use object-fit: cover
// to fill the tile cleanly without any blur framing them.
const SlideContent = ({
  image,
  popup,
  aspectRatio,
  load,
}: {
  image: { url: string; title?: string; description?: string; sys?: { id: string } };
  popup?: boolean;
  aspectRatio?: number;
  /** Download the photo now (the slide shown and its neighbours); until then, an empty frame. */
  load: boolean;
}) => {
  const [isPortrait, setIsPortrait] = useState<boolean | null>(null);
  const src = load ? photoUrl(image.url, 1000) : undefined;

  // popup (lightbox modal): always show full image with blurred backdrop, regardless of orientation.
  // tile (non-popup): landscape fills via cover, portrait keeps backdrop + contain.
  const showBlur = popup || !!isPortrait;
  const fit: "contain" | "cover" = popup ? "contain" : isPortrait ? "contain" : "cover";

  return (
    <>
      {showBlur && src && <BlurredImage src={src} alt="" aria-hidden="true" />}
      <Image
        // Also lazy in the browser's sense: cards far down the page wait until scrolled near.
        // ("loading" before "src": React sets them in this order.)
        loading="lazy"
        $aspectRatio={aspectRatio || 1.35}
        src={src}
        alt={image.title}
        // Upright or sideways photo? Known once the photo itself has loaded.
        onLoad={(e) => setIsPortrait(e.currentTarget.naturalHeight > e.currentTarget.naturalWidth)}
        style={{ objectFit: fit }}
      />
    </>
  );
};

// ── Swipe hint ──
// Only the first few carousels on the page give the hint, once each, so scrolling a long list
// doesn't make every card move.
const SWIPE_HINTS_PER_PAGE = 2;
let swipeHintsShown = 0;

// ── Arrow keys ──
// Carousels with keyboard="hover" (listing cards) share one key listener: the arrow keys
// move the card under the mouse, or the first card on the page when none is hovered.
type HoverCarousel = { swiper: any; hovered: boolean };
const hoverCarousels = new Set<HoverCarousel>();

/** Arrow keys are ignored while typing or while a pop-up is open. */
const ignoreKey = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement | null;
  return (
    e.altKey || e.ctrlKey || e.metaKey ||
    !!(t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)))
  );
};

const onHoverCarouselKey = (e: KeyboardEvent) => {
  if ((e.key !== "ArrowLeft" && e.key !== "ArrowRight") || ignoreKey(e)) return;
  if (document.querySelector(".MuiModal-root")) return; // a pop-up is open
  const all = Array.from(hoverCarousels).filter((c) => c.swiper && !c.swiper.destroyed && c.swiper.el?.isConnected);
  if (!all.length) return;
  const target =
    all.find((c) => c.hovered) ||
    // First on the page (document order)
    all.sort((a, b) =>
      a.swiper.el.compareDocumentPosition(b.swiper.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
    )[0];
  e.preventDefault();
  e.key === "ArrowLeft" ? target.swiper.slidePrev() : target.swiper.slideNext();
};

/**
 * Image carousel component using Swiper
 * Displays images with navigation and pagination controls
 */
const ImageCarousel = ({
  className,
  images,
  onClick,
  aspectRatio,
  showPreviews,
  popup,
  style,
  startIndex,
  keyboard,
  swipeHint,
}: ImageCarouselProps) => {
  const [swiperInstance, setSwiperInstance] = useState<any | null>(null);
  const hoverEntry = useRef<HoverCarousel>({ swiper: null, hovered: false });

  // Photos are downloaded only for the slide shown and the ones on each side of it (so a
  // swipe shows the next photo at once); the rest wait until you get near them. A listings
  // page with 20 units no longer downloads every photo of every unit up front.
  const nearby = (i: number) => [i - 1, i, i + 1].filter((x) => x >= 0 && x < images.length);
  const [loadedSlides, setLoadedSlides] = useState<Set<number>>(() => new Set(nearby(startIndex || 0)));
  const loadAround = (i: number) =>
    setLoadedSlides((prev) => {
      const add = nearby(i).filter((x) => !prev.has(x));
      return add.length ? new Set([...Array.from(prev), ...add]) : prev;
    });

  // The arrows follow the carousel's width: full size (44 px) on wide photos, smaller on
  // narrow ones (map pop-ups, listing cards on smaller screens), never under 18 px.
  const containerRef = useRef<HTMLDivElement>(null);
  const [arrowSize, setArrowSize] = useState<number | null>(null);
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const update = () => {
      const width = el.clientWidth;
      if (width) setArrowSize(Math.round(Math.min(44, Math.max(18, width * 0.085))));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const arrowStyle = arrowSize
    ? ({
        "--swiper-navigation-size": `${arrowSize}px`,
        "--swiper-navigation-sides-offset": `${Math.round(arrowSize / 4)}px`,
      } as React.CSSProperties)
    : undefined;

  // swipeHint: on touch screens and phone/tablet widths (so also in the test pages' phone
  // frames), once the carousel is mostly on screen, the photo slides a little to the left (the
  // edge of the next photo shows) and back. Not on wide screens with a mouse (they have the
  // arrows), nor with reduced motion.
  useEffect(() => {
    if (!swipeHint || !swiperInstance || images.length < 2) return;
    if (!window.matchMedia?.("(hover: none), (max-width: 899.95px)").matches) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const timers: number[] = [];
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        if (swipeHintsShown >= SWIPE_HINTS_PER_PAGE) return;
        swipeHintsShown += 1;
        const s = swiperInstance;
        // One little slide left and back (skipped once the visitor has swiped).
        const peek = () => {
          if (s.destroyed || s.animating || s.activeIndex !== 0) return;
          const start = s.translate;
          s.setTransition(380);
          s.setTranslate(start - Math.round(el.clientWidth * 0.14));
          timers.push(
            window.setTimeout(() => {
              if (s.destroyed || s.activeIndex !== 0) return;
              s.setTransition(420);
              s.setTranslate(start);
            }, 450)
          );
        };
        // About a second after it's on screen, then once more 3 seconds later.
        timers.push(window.setTimeout(peek, 1100), window.setTimeout(peek, 4100));
      },
      { threshold: 0.7 }
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [swipeHint, swiperInstance, images.length]);

  // Determine whether to show previews: explicit prop or fallback to false
  const shouldShowPreviews = showPreviews ?? false;

  // keyboard="always": this carousel listens for the arrow keys while it's mounted.
  useEffect(() => {
    if (keyboard !== "always" || !swiperInstance) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.key !== "ArrowLeft" && e.key !== "ArrowRight") || ignoreKey(e)) return;
      e.preventDefault();
      e.key === "ArrowLeft" ? swiperInstance.slidePrev() : swiperInstance.slideNext();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [keyboard, swiperInstance]);

  // keyboard="hover": join the shared listener (see onHoverCarouselKey).
  useEffect(() => {
    if (keyboard !== "hover" || !swiperInstance) return;
    const entry = hoverEntry.current;
    entry.swiper = swiperInstance;
    if (!hoverCarousels.size) window.addEventListener("keydown", onHoverCarouselKey);
    hoverCarousels.add(entry);
    return () => {
      hoverCarousels.delete(entry);
      if (!hoverCarousels.size) window.removeEventListener("keydown", onHoverCarouselKey);
    };
  }, [keyboard, swiperInstance]);

  return (
    <ImageCarouselContainer
      ref={containerRef}
      className={className}
      style={{ margin: "auto", ...arrowStyle, ...(style || {}) }}
      onMouseEnter={keyboard === "hover" ? () => { hoverEntry.current.hovered = true; } : undefined}
      onMouseLeave={keyboard === "hover" ? () => { hoverEntry.current.hovered = false; } : undefined}
    >
      <Slides
        modules={[Navigation, Pagination]}
        navigation={{}}
        onSwiper={(s: any) => {
          setSwiperInstance(s);
          if (typeof startIndex === "number" && startIndex > 0) {
            s.slideTo(startIndex, 0);
          }
        }}
        initialSlide={startIndex || 0}
        onSlideChange={(s: any) => loadAround(s.activeIndex)}
      >
        {images.map((image, index) => (
          <Slide
            $clickable={!!onClick}
            onClick={() => onClick?.(index)}
            key={image.sys?.id || index}
          >
            <SlideContent image={image} popup={popup} aspectRatio={aspectRatio} load={loadedSlides.has(index)} />
          </Slide>
        ))}
      </Slides>

      {/* Show simple preview thumbnails for quick swipe affordance (particularly useful on mobile/tablet) */}
      {shouldShowPreviews && images.length > 1 && (
        <PreviewImages>
          {images.map((img, idx) => (
            <PreviewImage
              key={img.sys?.id || idx}
              loading="lazy"
              src={photoUrl(img.url, 200, 60)}
              alt={i18n.t("common.photoOf", { n: idx + 1, total: images.length })}
              onClick={(e) => { e.stopPropagation(); e.preventDefault(); swiperInstance?.slideTo(idx); }}
            />
          ))}
        </PreviewImages>
      )}
    </ImageCarouselContainer>
  );
};

export default ImageCarousel;
