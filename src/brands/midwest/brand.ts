import type { BrandConfig } from "@/platform/brand/types";

// TODO(brand): placeholder colours and no logo yet. Replace with Midwest Family
// Support's official logo (public/brands/midwest-logo.svg) and palette.
const brand: BrandConfig = {
  id: "midwest",
  name: "Midwest Family Support",
  productName: "Midwest Portal",
  siteHost: "midwestportal.com",
  logo: null,
  logoOnDark: false,
  supportEmail: "support@mail.midwestportal.com",
  colors: {
    50: "#eef6f9",
    100: "#d6e9f0",
    200: "#add3e1",
    300: "#7db7cd",
    400: "#4b95b2",
    500: "#2c7896",
    600: "#1f6080",
    700: "#1a4f69",
    800: "#173f54",
    900: "#133445",
  },
};
export default brand;
