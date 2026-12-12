import Header from "components/Header";
import { Box, Button, Container, PaletteMode } from "@mui/material";
import { useTranslation } from "react-i18next";
import GetNotifiedButton from "components/GetNotified";
import ContactLink from "components/ContactLink";
import { NotFoundContainer, NotFoundTitle, NotFoundBody, NotFoundCard } from "./NotFound.styles";
import { PAGE_TITLES, usePageTitle } from "../../hooks/usePageTitle";

const NotFound = ({ setMode }: { setMode?: (mode: PaletteMode) => void }) => {
  const { t } = useTranslation();
  usePageTitle(PAGE_TITLES.notFound());

  return (
    <>
      {/* Header placed above the content window so it matches single-listing layout */}
      <Container maxWidth="lg">
        <Header setMode={setMode} alignWithContainer />
      </Container>

      <Container maxWidth="lg">
        <NotFoundContainer>
          <NotFoundCard>
            <NotFoundTitle variant="h4" variantMapping={{ h4: "h1" }}>
              {t("notFound.sorry")} <p>{t("notFound.title")}</p>
            </NotFoundTitle>
            <NotFoundBody>
              {t("notFound.body1")} <p>{t("notFound.body2")}</p>
            </NotFoundBody>

            <Box sx={{ display: "flex", gap: 1.5, alignItems: "center", justifyContent: "center", flexWrap: "wrap" }}>
              <Button
                variant="contained"
                color="primary"
                size="large"
                disableElevation
                href="/listings"
                sx={{ borderRadius: 999, px: 3 }}
              >
                {t("notFound.viewListings")}
              </Button>
              {/* Side action: orange outline, pill shape, icon. */}
              <GetNotifiedButton source="404-page" variant="outlined" size="large" sx={{ borderRadius: 999, px: 3 }} />
            </Box>
            {/* Contact us on its own line below, as a quiet text link. */}
            <Box sx={{ display: "flex", justifyContent: "center", mt: 1 }}>
              <ContactLink source="404 page" sx={{ fontSize: "1rem" }} />
            </Box>
          </NotFoundCard>
        </NotFoundContainer>
      </Container>
    </>
  );
};

export default NotFound;
