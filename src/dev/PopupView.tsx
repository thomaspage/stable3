import { useState } from "react";
import { gql, useQuery } from "@apollo/client";
import { Box, Button, GlobalStyles, Typography } from "@mui/material";
import { useSearchParams } from "react-router-dom";
import { usePageTitle } from "../hooks/usePageTitle";
import { POPUPS } from "./popupPreviews";

/**
 * LOCAL TEST PAGE — /test/popup?show=<id>: one pop-up on its own, open (used by the
 * all-pop-ups page, one per frame). npm start only.
 */
const UNITS_QUERY = gql`
  query PopupViewUnits {
    listingCollection(limit: 200) {
      items {
        sys {
          id
        }
        title
        rented
      }
    }
  }
`;

const PopupView = () => {
  usePageTitle("Pop-up preview | STABL3");
  const [params] = useSearchParams();
  const popup = POPUPS.find((p) => p.id === params.get("show"));
  const [n, setN] = useState(1); // 0: closed; any other value: shown (a new value reopens it fresh)
  const { data } = useQuery(UNITS_QUERY);
  const items: any[] = data?.listingCollection?.items?.filter(Boolean) ?? [];
  const unit = items.find((l) => !l.rented) || items[0];

  if (!popup?.render) return <Typography sx={{ p: 3 }}>Unknown pop-up.</Typography>;
  return (
    <Box sx={{ minHeight: "100vh" }}>
      {/* Just the pop-up: no dimmed page behind it (the all-pop-ups page crops to the window). */}
      <GlobalStyles styles={{ ".MuiBackdrop-root": { backgroundColor: "transparent !important" } }} />
      {n > 0 && <Box key={n}>{popup.render(() => setN(0), unit)}</Box>}
      {/* Behind the pop-up: once it's closed, this brings it back. */}
      <Box sx={{ position: "fixed", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <Button variant="outlined" onClick={() => setN(Date.now())}>
          Show again
        </Button>
      </Box>
    </Box>
  );
};

export default PopupView;
