import { ICategory } from "./ICategory";
import { IReview } from "./IReview";
import { ISubCategory } from "./ISubCategory";

export interface IProduct {
  sold: number;
  images: string[];
  subcategory: ISubCategory[];
  ratingsQuantity: number;
  _id: string;
  title: string;
  slug: string;
  description: string;
  quantity: number;
  price: number;
  imageCover: string;
  category: ICategory;
  brand: {
    _id: string;
    name: string;
    slug: string;
    image: string;
  };
  ratingsAverage: number;
  createdAt: string;
  updatedAt: string;
  id: string;
  priceAfterDiscount?:string;
  season?: "Summer" | "Winter";
  sizes?: { size: string; quantity: number }[];
  reviews?: IReview[]
}
