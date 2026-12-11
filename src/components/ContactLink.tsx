import { Button, SxProps, Theme } from "@mui/material";
import { MailOutline } from "@mui/icons-material";
import { useTranslation } from "react-i18next";
import { EXTERNAL_URLS } from "../constants";
import { track } from "../analytics";

/**
 * "Contact us" as a quiet text link with the mail icon, the same everywhere (unit page style):
 * the "no units" cards, the "no units match" card, the 404 page and the filters panels. Opens
 * an email to STABL3; counted as "Contact Us Clicked" with where it was clicked.
 */
const ContactLink = ({ source, sx }: { source: string; sx?: SxProps<Theme> }) => {
  const { t } = useTranslation();
  return (
    <Button
      variant="text"
      startIcon={<MailOutline />}
      href={EXTERNAL_URLS.EMAIL}
      onClick={() => track("Contact Us Clicked", { source })}
      sx={[{ fontWeight: 700, textTransform: "none" }, ...(Array.isArray(sx) ? sx : sx ? [sx] : [])]}
    >
      {t("listing.contactUs")}
    </Button>
  );
};

export default ContactLink;
