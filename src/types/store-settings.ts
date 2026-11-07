import type { GovernorateCode } from "@/lib/shipping";

export interface StoreSettings {
  brand: {
    name: string;
    /** null means use the existing bundled src/images/dripbleLogo.png asset. */
    logoUrl: string | null;
  };
  contact: {
    /** Egyptian WhatsApp destination in international digits, without a leading +. */
    whatsappNumber: string;
    email: string;
    social: {
      instagram: string;
      facebook: string;
      tiktok: string;
    };
  };
  shipping: {
    standardFee: number;
    specialFee: number;
    specialGovernorates: GovernorateCode[];
  };
  checkoutEnabled: boolean;
}

export interface StoreSettingsDocument extends StoreSettings {
  _id: "store";
  updatedAt: Date;
}

export type PublicStoreSettings = Pick<StoreSettings, "brand" | "contact" | "shipping" | "checkoutEnabled">;

export interface AdminStoreSettings extends StoreSettings {
  updatedAt: string;
}
