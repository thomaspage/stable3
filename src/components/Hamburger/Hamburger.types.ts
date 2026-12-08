export interface HamburgerTypes {
    open: boolean;
    onClick: () => void;
    /** Name read out by screen readers (the button only shows lines / a cross). */
    "aria-label"?: string;
    className?: string;
}
