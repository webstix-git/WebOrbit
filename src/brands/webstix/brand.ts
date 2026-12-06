import type { BrandConfig } from "@/platform/brand/types";

const brand: BrandConfig = {
  id: "webstix",
  name: "WebStix",
  productName: "WebOrbit",
  siteHost: "crm.webstix.com",
  logo: "/brands/webstix-logo.svg",
  logoOnDark: true,
  supportEmail: "support@mail.webstix.com",
  accent: "#231f20",
  // WSX red #a51e22 + charcoal #231f20 (index.css has the same values as the default theme)
  colors: {
    50: "#fdf3f3",
    100: "#fbe4e4",
    200: "#f6caca",
    300: "#eca2a3",
    400: "#dc6c6e",
    500: "#c23a3e",
    600: "#a51e22",
    700: "#8a181c",
    800: "#721619",
    900: "#5f1618",
  },
};
export default brand;
