import type { BrandConfig } from "@/platform/brand/types";

// Mid-West Family (MWF dashboard kit): navy #376090 (brand-600), navy-900 #152942, gold #DBB261 (accent: "needs you").
// The rest of the kit look (cool inks, glass cards, Libre Franklin, floating sidebar) is in ./theme.css.
const brand: BrandConfig = {
  id: "midwest",
  name: "Midwest Family Support",
  productName: "Midwest Portal",
  siteHost: "app.midwestfamilyportal.com",
  logo: "/brands/midwest-logo.png",
  mark: "/brands/midwest-mark.svg",
  markOnDark: "/brands/midwest-mark-inverse.svg",
  sidebarName: "Mid-West Family",
  sidebarTagline: "Management System",
  logoOnDark: false,
  supportEmail: "support@mail.midwestportal.com",
  accent: "#DBB261",
  colors: {
    50: "#ECF2F8",
    100: "#DAE5F1",
    200: "#B9CCE2",
    300: "#8FADD0",
    400: "#5F86B4",
    500: "#44709F",
    600: "#376090",
    700: "#2A4D74",
    800: "#1F3A5B",
    900: "#152942",
  },
};
export default brand;
