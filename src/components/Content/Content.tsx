import { forwardRef } from "react";
import { ContentContainer } from "./Content.styles";
import { ContentTypes } from "./Content.types";

/**
 * Simple wrapper component for page content
 * Provides consistent styling for all page content. The pages scroll inside it (the ref is
 * how Layout puts each new page back at the top).
 */
const Content = forwardRef<HTMLDivElement, ContentTypes>(({ children }, ref) => {
  return <ContentContainer ref={ref}>{children}</ContentContainer>;
});

export default Content;
