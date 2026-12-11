import { useEffect, useRef, useState } from "react";
import { Box, IconButton, Modal, Typography } from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import { Swiper, SwiperSlide } from "swiper/react";
import { Keyboard, Navigation } from "swiper/modules";
import { useTranslation } from "react-i18next";
import { photoUrl } from "../../utils";

import "swiper/css";
import "swiper/css/navigation";

// Phones held sideways (and other short, wide screens): thumbnails in a column on the right
// instead of a row at the bottom, so the photo gets the whole height.
const SIDEWAYS = "@media (orientation: landscape) and (max-height: 600px)";

type Photo = { url: string; title?: string; sys?: { id: string } };

/**
 * Full-screen photo viewer (a unit's page): the photo as large as the screen allows, swipe or
 * arrows to change it, a counter, an X that's always visible, and the thumbnails at the bottom
 * (or down the right side on phones held sideways). Escape, the X, or a tap beside the photo
 * closes it.
 */
const PhotoViewer = ({
  images,
  open,
  startIndex,
  onClose,
}: {
  images: Photo[];
  open: boolean;
  startIndex: number;
  onClose: () => void;
}) => {
  const { t } = useTranslation();
  const [swiper, setSwiper] = useState<any>(null);
  const [index, setIndex] = useState(startIndex);
  // Photos are downloaded as you get near them (the one shown and its neighbours), then kept.
  const [loaded, setLoaded] = useState<Set<number>>(new Set());
  const thumbsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) setIndex(startIndex);
  }, [open, startIndex]);

  useEffect(() => {
    if (!open) return;
    setLoaded((prev) => {
      const add = [index - 1, index, index + 1].filter((i) => i >= 0 && i < images.length && !prev.has(i));
      return add.length ? new Set([...Array.from(prev), ...add]) : prev;
    });
    // The current thumbnail stays in view.
    (thumbsRef.current?.children[index] as HTMLElement | undefined)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [open, index, images.length]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      slotProps={{ backdrop: { sx: { backgroundColor: "rgba(0, 0, 0, 0.92)" } } }}
    >
      <Box
        sx={{
          position: "fixed",
          inset: 0,
          outline: 0,
          display: "grid",
          gridTemplateRows: "minmax(0, 1fr) auto",
          gridTemplateColumns: "minmax(0, 1fr)",
          [SIDEWAYS]: { gridTemplateRows: "minmax(0, 1fr)", gridTemplateColumns: "minmax(0, 1fr) auto" },
        }}
      >
        {/* The photo */}
        <Box sx={{ position: "relative", minWidth: 0, minHeight: 0, p: { xs: 1, sm: 2 }, pt: { xs: 7, sm: 7 }, [SIDEWAYS]: { pt: 1 } }}>
          <Swiper
            modules={[Navigation, Keyboard]}
            navigation
            keyboard={{ enabled: true }}
            initialSlide={startIndex}
            onSwiper={setSwiper}
            onSlideChange={(s: any) => setIndex(s.activeIndex)}
            style={{ width: "100%", height: "100%", ["--swiper-navigation-color" as any]: "#fff", ["--swiper-navigation-size" as any]: "32px" }}
          >
            {images.map((img, i) => (
              <SwiperSlide
                key={img.sys?.id || i}
                // A tap beside the photo (not on it) closes the viewer.
                onClick={(e) => {
                  if (e.target === e.currentTarget) onClose();
                }}
                style={{ display: "flex", alignItems: "center", justifyContent: "center" }}
              >
                {loaded.has(i) && (
                  <img
                    src={photoUrl(img.url, 1800, 80)}
                    alt={img.title || t("common.photoOf", { n: i + 1, total: images.length })}
                    style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain", display: "block", borderRadius: 4, userSelect: "none" }}
                    draggable={false}
                  />
                )}
              </SwiperSlide>
            ))}
          </Swiper>
        </Box>

        {/* Thumbnails: a row at the bottom, or a column on the right on phones held sideways
            (with room at the top for the X). */}
        {images.length > 1 && (
          <Box
            ref={thumbsRef}
            sx={{
              display: "flex",
              gap: 1,
              p: 1,
              pb: "calc(8px + env(safe-area-inset-bottom, 0px))",
              overflowX: "auto",
              overflowY: "hidden",
              justifyContent: "safe center",
              scrollbarWidth: "none",
              "&::-webkit-scrollbar": { display: "none" },
              [SIDEWAYS]: {
                flexDirection: "column",
                justifyContent: "flex-start",
                overflowX: "hidden",
                overflowY: "auto",
                pt: 7,
                pr: "calc(8px + env(safe-area-inset-right, 0px))",
              },
            }}
          >
            {images.map((img, i) => (
              <Box
                key={img.sys?.id || i}
                component="button"
                type="button"
                onClick={() => swiper?.slideTo(i)}
                aria-label={t("common.photoOf", { n: i + 1, total: images.length })}
                aria-current={i === index || undefined}
                sx={{
                  flex: "0 0 auto",
                  p: 0,
                  border: "2px solid",
                  borderColor: i === index ? "primary.main" : "transparent",
                  borderRadius: 1,
                  overflow: "hidden",
                  cursor: "pointer",
                  background: "none",
                  opacity: i === index ? 1 : 0.55,
                  transition: "opacity 0.15s ease",
                  "&:hover": { opacity: 1 },
                }}
              >
                <img
                  src={photoUrl(img.url, 200, 60)}
                  alt=""
                  loading="lazy"
                  style={{ display: "block", width: 76, height: 52, objectFit: "cover" }}
                />
              </Box>
            ))}
          </Box>
        )}

        {/* Counter (top left) and X (top right), always on top */}
        <Typography
          sx={{ position: "absolute", top: 16, left: 16, zIndex: 2, color: "#fff", fontSize: "0.9rem", fontWeight: 600, opacity: 0.85 }}
        >
          {index + 1} / {images.length}
        </Typography>
        <IconButton
          onClick={onClose}
          aria-label={t("common.close")}
          sx={{
            position: "absolute",
            top: 8,
            right: "calc(8px + env(safe-area-inset-right, 0px))",
            zIndex: 2,
            color: "#fff",
            bgcolor: "rgba(255, 255, 255, 0.12)",
            "&:hover": { bgcolor: "rgba(255, 255, 255, 0.22)" },
          }}
        >
          <CloseIcon />
        </IconButton>
      </Box>
    </Modal>
  );
};

export default PhotoViewer;
