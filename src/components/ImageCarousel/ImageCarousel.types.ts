import { Image } from "../../types";

/**
 * Props for the ImageCarousel component
 */
export interface ImageCarouselProps {
    /** Array of images to display in the carousel */
    images: Image[];
    /** Optional CSS class name for styling */
    className?: HTMLElement["className"];
    /** Optional inline style for the container */
    style?: React.CSSProperties;
    /** Optional callback when an image is clicked */
    onClick?: (index: number) => void;
    /** Whether to show image previews (currently not implemented) */
    showPreviews?: boolean;
    /** Aspect ratio for the images (default: 1.35) */
    aspectRatio?: number;
    /** Whether carousel is displayed in a popup (currently not used) */
    popup?: boolean;
    /** Starting index for the carousel (currently not used) */
    startIndex?: number;
    /**
     * Left/right arrow keys change the photo.
     * "always": this carousel listens while it's on screen (the full-screen photo viewer).
     * "hover": among the carousels marked "hover", the one under the mouse moves, or the
     * first one on the page when the mouse isn't over any (the listings page cards).
     */
    keyboard?: "always" | "hover";
    /** Touch screens: the first time it's on screen, the photo slides a little to the left
     *  (showing the edge of the next one) and back, to show it can be swiped. */
    swipeHint?: boolean;
}