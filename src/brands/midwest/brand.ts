import type { BrandConfig } from "@/platform/brand/types";

// Mid-West Family: navy #2e4b6e (brand-600) and gold #dcb46e (accent).
const brand: BrandConfig = {
  id: "midwest",
  name: "Midwest Family Support",
  productName: "Midwest Portal",
  siteHost: "midwestportal.com",
  logo: "/brands/midwest-logo.png",
  mark: "/brands/midwest-mark.svg",
  logoOnDark: false,
  supportEmail: "support@mail.midwestportal.com",
  accent: "#dcb46e",
  colors: {
    50: "#eef2f7",
    100: "#d9e1ec",
    200: "#b5c4d8",
    300: "#8aa1bf",
    400: "#5f7ea3",
    500: "#42638a",
    600: "#2e4b6e",
    700: "#263f5d",
    800: "#1f334b",
    900: "#19293c",
  },
};
export default brand;
