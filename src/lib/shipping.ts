export const EGYPT_GOVERNORATES = [
  { code: "Cairo", label: "Cairo (القاهرة)" },
  { code: "Giza", label: "Giza (الجيزة)" },
  { code: "Alexandria", label: "Alexandria (الإسكندرية)" },
  { code: "Dakahlia", label: "Dakahlia (الدقهلية)" },
  { code: "Red Sea", label: "Red Sea (البحر الأحمر)" },
  { code: "Beheira", label: "Beheira (البحيرة)" },
  { code: "Fayoum", label: "Fayoum (الفيوم)" },
  { code: "Gharbia", label: "Gharbia (الغربية)" },
  { code: "Ismailia", label: "Ismailia (الإسماعيلية)" },
  { code: "Menofia", label: "Menofia (المنوفية)" },
  { code: "Minya", label: "Minya (المنيا)" },
  { code: "Qalyubia", label: "Qalyubia (القليوبية)" },
  { code: "New Valley", label: "New Valley (الوادي الجديد)" },
  { code: "Suez", label: "Suez (السويس)" },
  { code: "Aswan", label: "Aswan (أسوان)" },
  { code: "Assiut", label: "Assiut (أسيوط)" },
  { code: "Beni Suef", label: "Beni Suef (بني سويف)" },
  { code: "Port Said", label: "Port Said (بورسعيد)" },
  { code: "Damietta", label: "Damietta (دمياط)" },
  { code: "Sharkia", label: "Sharkia (الشرقية)" },
  { code: "South Sinai", label: "South Sinai (جنوب سيناء)" },
  { code: "Kafr El Sheikh", label: "Kafr El Sheikh (كفر الشيخ)" },
  { code: "Matrouh", label: "Matrouh (مطروح)" },
  { code: "Luxor", label: "Luxor (الأقصر)" },
  { code: "Qena", label: "Qena (قنا)" },
  { code: "North Sinai", label: "North Sinai (شمال سيناء)" },
  { code: "Sohag", label: "Sohag (سوهاج)" },
] as const;

export type GovernorateCode = (typeof EGYPT_GOVERNORATES)[number]["code"];

export const STANDARD_SHIPPING_FEE = 90;
export const SPECIAL_SHIPPING_FEE = 120;
export const GOVERNORATE_SHIPPING_FEE_OVERRIDES: Partial<
  Record<GovernorateCode, number>
> = {
  Ismailia: 35,
};

export const DEFAULT_SPECIAL_SHIPPING_GOVERNORATES: readonly GovernorateCode[] =
  [
    "Sohag",
    "Luxor",
    "Aswan",
    "Qena",
    "Matrouh",
    "New Valley",
    "North Sinai",
    "South Sinai",
  ];

export type ShippingFeeSettings = {
  standardFee: number;
  specialFee: number;
  specialGovernorates: readonly string[];
};

export const DEFAULT_SHIPPING_FEE_SETTINGS: ShippingFeeSettings = {
  standardFee: STANDARD_SHIPPING_FEE,
  specialFee: SPECIAL_SHIPPING_FEE,
  specialGovernorates: DEFAULT_SPECIAL_SHIPPING_GOVERNORATES,
};

export function getGovernorate(value: string) {
  const normalizedValue = value.trim().normalize("NFKC").toLocaleLowerCase();
  return EGYPT_GOVERNORATES.find((governorate) => {
    const labelParts = governorate.label.match(/^(.*?)\s+\((.*?)\)$/);
    return [
      governorate.code,
      governorate.label,
      labelParts?.[1],
      labelParts?.[2],
    ]
      .filter((candidate): candidate is string => Boolean(candidate))
      .some(
        (candidate) =>
          candidate.trim().normalize("NFKC").toLocaleLowerCase() ===
          normalizedValue,
      );
  });
}

export function calculateShippingFee(
  governorate: string,
  settings: ShippingFeeSettings = DEFAULT_SHIPPING_FEE_SETTINGS,
): number | null {
  const selectedGovernorate = getGovernorate(governorate);
  if (!selectedGovernorate) return null;
  const governorateOverride =
    GOVERNORATE_SHIPPING_FEE_OVERRIDES[selectedGovernorate.code];
  if (governorateOverride !== undefined) return governorateOverride;
  return settings.specialGovernorates.includes(selectedGovernorate.code)
    ? settings.specialFee
    : settings.standardFee;
}
