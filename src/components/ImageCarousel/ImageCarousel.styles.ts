import { styled } from "@mui/material/styles";
import { Swiper, SwiperSlide } from 'swiper/react';

export const ImageCarouselContainer = styled("div")({
    overflow: "hidden",
    width: "100%",
    userSelect: "none",
    WebkitUserSelect: "none",
    position: "relative",
    // Phones: a long press on a photo or thumbnail doesn't select it (blue) or open the
    // "save image" menu; it's just a photo to swipe or tap.
    "& img": {
      userSelect: "none",
      WebkitUserSelect: "none",
      WebkitTouchCallout: "none",
      WebkitUserDrag: "none",
    },
    ".swiper-button-prev, .swiper-button-next": {
      display: "none",
    },

    "&:hover": {
      ".swiper-button-prev, .swiper-button-next": {
        display: "unset",
      },
    },
  });

export const Slides = styled(Swiper)({
  display: "flex",
  "--swiper-navigation-color": "#333",
});

export const Slide = styled(SwiperSlide)<{ $clickable: boolean }>(({ $clickable }) => ({
  flex: "0 0 100%",
  minWidth: 0,
  width: "100%",
  position: "relative",
  overflow: "hidden",

  ...($clickable && {
    "&:hover::after": {
      content: '""',
      display: "block",
      position: "absolute",
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      backgroundColor: "rgba(0, 0, 0, 0.1)",
      pointerEvents: "none",
    },
  }),
}));

export const Image = styled("img")<{$aspectRatio: number}>(({$aspectRatio}) => ({
  width: "100%",
  height: "100%",
  objectFit: "contain",
  aspectRatio: $aspectRatio?.toString(),
  // Remove the inline-element descender gap that shows as a white strip
  // beneath the image inside the rounded tile.
  display: "block",
  verticalAlign: "bottom",
}));

export const BlurredImage = styled("img")({
  position: "absolute",
  top: -50,
  left: -50,
  objectFit: "cover",
  zIndex: -1,
  filter: "blur(50px)",
  aspectRatio: "none",
  transformOrigin: "center",
  width: "calc(100% + 100px)",
  height: "calc(100% + 100px)",
});

export const PreviewImages = styled("div")({
  padding: "10px 0",
  display: "flex",
  gap: 5,
  whiteSpace: "nowrap",
  overflowX: "auto",
  justifyContent: "center",
});


export const PreviewImage = styled("img")({
  cursor: "pointer",
  height: 50,
});