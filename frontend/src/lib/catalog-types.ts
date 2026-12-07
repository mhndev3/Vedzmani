export type CatalogImage = {
  url: string;
  thumbnail_url?: string;
  display_url?: string;
  alt_text: string;
  width: number;
  height: number;
};

export type Swatch = { name: string; slug: string; hex_color: string | null };

export type ProductCardColor = Swatch & {
  id: number;
  product_code: string | null;
  images?: CatalogImage[] | null;
  in_stock: boolean;
};

export type ProductCardData = {
  id: number;
  name: string;
  slug: string;
  code: string | null;
  price: string;
  sale_price: string | null;
  category: { name: string; slug: string };
  in_stock: boolean;
  image: CatalogImage | null;
  colors: ProductCardColor[];
};
