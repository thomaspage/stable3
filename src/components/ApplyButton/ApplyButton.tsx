import { useTranslation } from "react-i18next";
import { ApplyButtonContainer } from "./ApplyButton.styles";
import { Button } from "@mui/material";
import { EXTERNAL_URLS } from "../../constants";
import { pageType, track } from "../../analytics";


/**
 * Apply button component that links to the Google Form application (opens in a new tab).
 * label: e.g. "APPLY DIRECTLY" on the Book a visit page, so it isn't mistaken for the
 * button that sends the visit request.
 */
const ApplyButton = ({ label }: { label?: string }) => {
  const { t } = useTranslation();

  return (
    <ApplyButtonContainer>

      <Button variant="outlined" size="large" target='_blank' href={EXTERNAL_URLS.GOOGLE_FORM} color="inherit"
        onClick={() => track("Apply Clicked", { source: "header", page: pageType(window.location.pathname) })}
        sx={{
          minHeight: 48,
          padding: "10px 24px",
          fontSize: "1rem",
          textTransform: 'uppercase'
        }}
      >
        {label ?? (t("APPLY") as string).toUpperCase()}
        </Button>
    </ApplyButtonContainer>
  );
};

export default ApplyButton;
