import { expect, it } from "vitest";
import { buildSlides, type SlideTemplate } from "./slides";

const t = (slide_type: SlideTemplate["slide_type"], title: string, body = ""): SlideTemplate => ({
  slide_type,
  title,
  body,
  image_path: null,
});

it("repeats the product pair per product, in place, and fills placeholders", () => {
  const rows = buildSlides(
    [
      t("introduction", "Proposal for {client}", "By {rep}"),
      t("product_intro", "{product}", "{product_description}"),
      t("product_detail", "{product}: included", "{product_details}"),
      t("thank_you", "Thanks {client}"),
    ],
    {
      client: "Acme",
      market: "Madison",
      campaign: "SEO",
      rep: "Jo",
      date: "Jan 1, 2027",
      items: [
        { product_id: "a", product_name: "Local" },
        { product_id: "b", product_name: "Organic" },
      ],
      products: [
        { id: "a", description: "Local desc", details: "- one\n- two" },
        { id: "b", description: "Org desc", details: "" },
      ],
    },
  );
  expect(rows.map((r) => r.title)).toEqual([
    "Proposal for Acme",
    "Local",
    "Local: included",
    "Organic",
    "Organic: included",
    "Thanks Acme",
  ]);
  expect(rows[1].body).toBe("Local desc");
  expect(rows[2].body).toBe("Local desc\n\n- one\n- two");
  expect(rows[4].body).toBe("Org desc");
  expect(rows.map((r) => r.sort_order)).toEqual([0, 1, 2, 3, 4, 5]);
});
