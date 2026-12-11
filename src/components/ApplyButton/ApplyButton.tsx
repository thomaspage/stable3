import { useTranslation } from "react-i18next";
import { ApplyButtonContainer } from "./ApplyButton.styles";
import { Button } from "@mui/material";
import { EXTERNAL_URLS } from "../../constants";
import { pageType, track } from "../../analytics";


/**
 * Apply button component that links to the Google Form application (opens in a new tab).
 * label: e.g. "APPLY DIRECTLY" on the Book a visit page, so it isn't mistaken for the
 * button that sends the visit request. fullWidth: the phone menu's version (one button per line).
 */
const ApplyButton = ({ label, fullWidth }: { label?: string; fullWidth?: boolean }) => {
  const { t } = useTranslation();

  return (
    <ApplyButtonContainer style={fullWidth ? { width: "100%" } : undefined}>

      <Button variant="outlined" size="large" target='_blank' href={EXTERNAL_URLS.GOOGLE_FORM} color="inherit"
        onClick={() => track("Apply Clicked", { source: "header", page: pageType(window.location.pathname) })}
        fullWidth={fullWidth}
        sx={{
          minHeight: 48,
          padding: fullWidth ? "10px 16px" : "10px 24px",
          fontSize: "1rem",
          textTransform: 'uppercase'
        }}
      >
        {label ?? t("header.apply")}
        </Button>
    </ApplyButtonContainer>
  );
};

export default ApplyButton;
