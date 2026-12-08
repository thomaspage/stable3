import Header from "components/Header";
import { Box, Button, Container, PaletteMode } from "@mui/material";
import GetNotifiedButton from "components/GetNotified";
import { NotFoundContainer, NotFoundTitle, NotFoundBody, NotFoundCard } from "./NotFound.styles";
import { PAGE_TITLES, usePageTitle } from "../../hooks/usePageTitle";

const NotFound = ({ setMode }: { setMode?: (mode: PaletteMode) => void }) => {
  usePageTitle(PAGE_TITLES.notFound);

  return (
    <>
      {/* Header placed above the content window so it matches single-listing layout */}
      <Container maxWidth="lg">
        <Header setMode={setMode} alignWithContainer />
      </Container>

      <Container maxWidth="lg">
        <NotFoundContainer>
          <NotFoundCard>
            <NotFoundTitle variant="h4" variantMapping={{ h4: "h1" }}>Sorry :( <p>This link does not exist</p></NotFoundTitle>
            <NotFoundBody>
              Sorry, we couldn't find the page you were looking for. <p>Let's get you back on track, visit the
              listings page to continue.</p>
            </NotFoundBody>

            <Box sx={{ display: "flex", gap: 1.5, alignItems: "center", flexWrap: "wrap" }}>
              <Button
                variant="contained"
                color="primary"
                size="large"
                href="/listings"
              >
                View Listings
              </Button>
              <GetNotifiedButton source="404-page" variant="outlined" size="large" />
            </Box>
          </NotFoundCard>
        </NotFoundContainer>
      </Container>
    </>
  );
};

export default NotFound;
