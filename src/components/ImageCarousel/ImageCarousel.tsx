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

// Import Swiper styles
import "swiper/css/bundle";
import "swiper/css/navigation";
import "swiper/css/pagination";
import "swiper/css/scrollbar";
import "./ImageCarousel.css";

// Per-slide content. Detects the source image's orientation and only renders
// the blurred backdrop for portrait images — landscape images use object-fit: cover
// to fill the tile cleanly without any blur framing them.
const SlideContent = ({
  image,
  popup,
  aspectRatio,
}: {
  image: { url: string; title?: string; description?: string; sys?: { id: string } };
  popup?: boolean;
  aspectRatio?: number;
}) => {
  const [isPortrait, setIsPortrait] = useState<boolean | null>(null);

  useEffect(() => {
    const probe = new window.Image();
    probe.onload = () => setIsPortrait(probe.naturalHeight > probe.naturalWidth);
    probe.src = `${image.url}?w=1000`;
  }, [image.url]);

  // popup (lightbox modal): always show full image with blurred backdrop, regardless of orientation.
  // tile (non-popup): landscape fills via cover, portrait keeps backdrop + contain.
  const showBlur = popup || !!isPortrait;
  const fit: "contain" | "cover" = popup ? "contain" : isPortrait ? "contain" : "cover";

  return (
    <>
      {showBlur && <BlurredImage src={`${image.url}?w=1000`} alt={image.title} />}
      <Image
        $aspectRatio={aspectRatio || 1.35}
        src={`${image.url}?w=1000`}
        alt={image.title}
        style={{ objectFit: fit }}
      />
    </>
  );
};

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
}: ImageCarouselProps) => {
  const [swiperInstance, setSwiperInstance] = useState<any | null>(null);
  const hoverEntry = useRef<HoverCarousel>({ swiper: null, hovered: false });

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
      className={className}
      style={{ margin: "auto", ...(style || {}) }}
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
      >
        {images.map((image, index) => (
          <Slide
            $clickable={!!onClick}
            onClick={() => onClick?.(index)}
            key={image.sys?.id || index}
          >
            <SlideContent image={image} popup={popup} aspectRatio={aspectRatio} />
          </Slide>
        ))}
      </Slides>

      {/* Show simple preview thumbnails for quick swipe affordance (particularly useful on mobile/tablet) */}
      {shouldShowPreviews && images.length > 1 && (
        <PreviewImages>
          {images.map((img, idx) => (
            <PreviewImage
              key={img.sys?.id || idx}
              src={`${img.url}?w=200`}
              onClick={(e) => { e.stopPropagation(); e.preventDefault(); swiperInstance?.slideTo(idx); }}
            />
          ))}
        </PreviewImages>
      )}
    </ImageCarouselContainer>
  );
};

export default ImageCarousel;
