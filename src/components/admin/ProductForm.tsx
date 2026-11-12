"use client";

import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Plus, Trash2, ImagePlus, ArrowLeft, LoaderCircle, Upload, CheckCircle2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PRODUCT_CATEGORIES, PRODUCT_SEASONS, type Product, type ProductCategory, type ProductSeason, type ProductSize } from "@/types/product";

type ProductFormValues = {
  name: string;
  slug: string;
  description: string;
  category: ProductCategory;
  club: string;
  season: ProductSeason;
  price: string;
  purchaseCost: string;
  hasOffer: boolean;
  offerPrice: string;
  sizes: ProductSize[];
  images: string[];
  featured: boolean;
  bestOffer: boolean;
  isActive: boolean;
};

type ProductResponse = { success?: boolean; data?: Product; error?: string };
type EditableProduct = Omit<Pick<Product, "name" | "slug" | "description" | "category" | "club" | "season" | "price" | "purchaseCost" | "hasOffer" | "offerPrice" | "sizes" | "images" | "featured" | "bestOffer" | "isActive">, "season"> & { season?: ProductSeason };
type UploadRow = { id: string; name: string; status: "uploading" | "uploaded" | "error"; progress: number; error?: string };
type UploadResponse = {
  success?: boolean;
  data?: { secureUrl: string };
  error?: string;
};
const MAX_PRODUCT_IMAGES = 20;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const ALLOWED_IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp"]);

function uploadToCloudinary(
  file: File,
  onProgress: (progress: number) => void,
) {
  return new Promise<string>((resolve, reject) => {
    const formData = new FormData();
    formData.append("file", file);

    const request = new XMLHttpRequest();
    request.open("POST", "/api/admin/uploads");
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    request.onload = () => {
      let result: UploadResponse = {};
      try { result = JSON.parse(request.responseText) as UploadResponse; } catch { /* handled by generic error below */ }
      if (request.status >= 200 && request.status < 300 && result.success && result.data?.secureUrl && validHttpUrl(result.data.secureUrl)) {
        resolve(result.data.secureUrl);
      } else {
        reject(new Error(result.error || "Image upload failed. Please try again."));
      }
    };
    request.onerror = () => reject(new Error("Network error while uploading image."));
    request.onabort = () => reject(new Error("Image upload was cancelled."));
    request.send(formData);
  });
}

const emptyValues: ProductFormValues = {
  name: "", slug: "", description: "", category: "Jersyes", club: "", season: "Summer",
  price: "", purchaseCost: "", hasOffer: false, offerPrice: "", sizes: [{ size: "", quantity: 0 }], images: [""], featured: false, bestOffer: false, isActive: true,
};

function toFormValues(product?: EditableProduct): ProductFormValues {
  if (!product) return emptyValues;
  return {
    name: product.name,
    slug: product.slug,
    description: product.description,
    category: product.category,
    club: product.club,
    season: product.season ?? "Summer",
    price: String(product.price),
    purchaseCost: product.purchaseCost === undefined ? "" : String(product.purchaseCost),
    hasOffer: product.hasOffer,
    offerPrice: product.offerPrice == null ? "" : String(product.offerPrice),
    sizes: product.sizes?.length ? product.sizes.map((size) => ({ ...size })) : [{ size: "", quantity: 0 }],
    images: product.images?.length ? [...product.images] : [""],
    featured: product.featured ?? false,
    bestOffer: product.bestOffer ?? false,
    isActive: product.isActive ?? false,
  };
}

function slugify(value: string) {
  return value.normalize("NFKD").toLowerCase().trim().replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function validHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && Boolean(url.hostname);
  } catch {
    return false;
  }
}

function FormSection({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"><div className="mb-5"><h2 className="font-semibold text-slate-900">{title}</h2><p className="mt-1 text-sm text-slate-500">{description}</p></div>{children}</section>;
}

function Field({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return <label className="block space-y-1.5"><span className="text-sm font-medium text-slate-700">{label}</span>{children}{error ? <span className="block text-xs text-rose-600" role="alert">{error}</span> : null}</label>;
}

function Toggle({ label, checked, onChange, description }: { label: string; checked: boolean; onChange: (checked: boolean) => void; description: string }) {
  return <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3"><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="mt-1 size-4 accent-violet-700" /><span><span className="block text-sm font-medium text-slate-800">{label}</span><span className="mt-0.5 block text-xs text-slate-500">{description}</span></span></label>;
}

export function ProductForm({ product, productId }: { product?: EditableProduct; productId?: string }) {
  const router = useRouter();
  const [values, setValues] = useState<ProductFormValues>(() => toFormValues(product));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [deactivating, setDeactivating] = useState(false);
  const [uploads, setUploads] = useState<UploadRow[]>([]);
  const [uploading, setUploading] = useState(false);
  const uploadingRef = useRef(false);
  const [nameEditedSlug, setNameEditedSlug] = useState(Boolean(product));
  const previews = useMemo(() => values.images.map((url) => validHttpUrl(url.trim())), [values.images]);

  function update<K extends keyof ProductFormValues>(key: K, value: ProductFormValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: "" }));
  }

  function validate() {
    const next: Record<string, string> = {};
    if (!values.name.trim()) next.name = "Enter a product name.";
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(values.slug.trim())) next.slug = "Use lowercase letters, numbers, and hyphens.";
    if (!values.description.trim()) next.description = "Enter a product description.";
    if (!values.club.trim()) next.club = "Enter a club or brand.";
    const price = Number(values.price);
    const hasPurchaseCost = values.purchaseCost.trim() !== "";
    const purchaseCost = Number(values.purchaseCost);
    const offer = Number(values.offerPrice);
    if (!Number.isFinite(price) || price <= 0) next.price = "Price must be greater than zero.";
    if ((!productId && !hasPurchaseCost) || (hasPurchaseCost && (!Number.isFinite(purchaseCost) || purchaseCost < 0))) {
      next.purchaseCost = "Enter a non-negative purchase cost in EGP per piece.";
    }
    if (values.hasOffer && (!Number.isFinite(offer) || offer <= 0 || offer >= price)) next.offerPrice = "Offer must be positive and lower than the regular price.";
    if (!values.sizes.length || values.sizes.some((size) => !size.size.trim())) next.sizes = "Enter a name for every size.";
    if (values.sizes.some((size) => !Number.isSafeInteger(size.quantity) || size.quantity < 0)) next.sizes = "Stock must be a nonnegative whole number.";
    const names = values.sizes.map((size) => size.size.trim().toLocaleLowerCase());
    if (new Set(names).size !== names.length) next.sizes = "Each size must be unique.";
    if (values.images.some((image) => image.trim() && !validHttpUrl(image.trim()))) next.images = "Use valid HTTP or HTTPS image URLs.";
    if (values.images.filter((image) => image.trim()).length > MAX_PRODUCT_IMAGES) next.images = `A product can have at most ${MAX_PRODUCT_IMAGES} images.`;
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validate() || saving || uploadingRef.current) return;
    setSaving(true);
    try {
      const payload = {
        name: values.name.trim(), slug: values.slug.trim(), description: values.description.trim(),
        category: values.category, club: values.club.trim(), season: values.season,
        price: Number(values.price), hasOffer: values.hasOffer,
        ...(values.purchaseCost.trim() !== "" ? { purchaseCost: Number(values.purchaseCost) } : {}),
        offerPrice: values.hasOffer ? Number(values.offerPrice) : null,
        sizes: values.sizes.map((size) => ({ size: size.size.trim(), quantity: Number(size.quantity) })),
        images: values.images.map((image) => image.trim()).filter(Boolean),
        featured: values.featured, bestOffer: values.bestOffer, isActive: values.isActive,
      };
      const response = await fetch(productId ? `/api/admin/products/${encodeURIComponent(productId)}` : "/api/admin/products", {
        method: productId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json() as ProductResponse;
      if (!response.ok || !result.success) throw new Error(result.error ?? "Unable to save product.");
      toast.success(productId ? "Product updated." : "Product created.");
      router.push("/admin/products");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to save product.");
    } finally {
      setSaving(false);
    }
  }

  function updateUpload(id: string, changes: Partial<UploadRow>) {
    setUploads((current) => current.map((item) => item.id === id ? { ...item, ...changes } : item));
  }

  async function handleImageFiles(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    if (uploadingRef.current || selected.length === 0) return;

    const currentImageCount = values.images.filter((image) => image.trim()).length;
    let remaining = Math.max(0, MAX_PRODUCT_IMAGES - currentImageCount);
    const validFiles: { file: File; id: string }[] = [];
    const fileErrors: UploadRow[] = [];
    for (const file of selected) {
      const id = crypto.randomUUID();
      const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
      if (!ALLOWED_IMAGE_EXTENSIONS.has(extension) || (file.type && !ALLOWED_IMAGE_TYPES.has(file.type))) {
        fileErrors.push({ id, name: file.name, status: "error", progress: 0, error: "Choose a JPG, JPEG, PNG, or WebP image." });
      } else if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
        fileErrors.push({ id, name: file.name, status: "error", progress: 0, error: "Image must be larger than 0 bytes and no more than 5 MB." });
      } else if (remaining <= 0) {
        fileErrors.push({ id, name: file.name, status: "error", progress: 0, error: `A product can have at most ${MAX_PRODUCT_IMAGES} images.` });
      } else {
        validFiles.push({ file, id });
        remaining -= 1;
      }
    }

    const pendingRows: UploadRow[] = validFiles.map(({ file, id }) => ({ id, name: file.name, status: "uploading", progress: 0 }));
    setUploads((current) => [...current, ...fileErrors, ...pendingRows]);
    if (validFiles.length === 0) return;

    uploadingRef.current = true;
    setUploading(true);
    try {
      for (const { file, id } of validFiles) {
        try {
          const secureUrl = await uploadToCloudinary(file, (progress) => updateUpload(id, { progress }));
          setValues((current) => ({ ...current, images: [...current.images.filter((image) => image.trim()), secureUrl] }));
          updateUpload(id, { status: "uploaded", progress: 100 });
        } catch (error) {
          updateUpload(id, { status: "error", error: error instanceof Error ? error.message : "Image upload failed." });
        }
      }
    } finally {
      uploadingRef.current = false;
      setUploading(false);
    }
  }

  async function toggleActive() {
    if (!productId || !product) return;
    const action = product.isActive ? "deactivate" : "activate";
    if (!window.confirm(`Are you sure you want to ${action} this product?`)) return;
    setDeactivating(true);
    try {
      const response = await fetch(`/api/admin/products/${encodeURIComponent(productId)}/status`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ isActive: !product.isActive }),
      });
      const result = await response.json() as ProductResponse;
      if (!response.ok || !result.success) throw new Error(result.error ?? `Unable to ${action} product.`);
      toast.success(`Product ${product.isActive ? "deactivated" : "activated"}.`);
      router.push("/admin/products");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : `Unable to ${action} product.`);
    } finally {
      setDeactivating(false);
    }
  }

  return <form onSubmit={submit} className="space-y-5">
    <FormSection title="Basic information" description="The product name and description shown to customers.">
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Name" error={errors.name}><Input value={values.name} maxLength={160} onChange={(event) => { const name = event.target.value; setValues((current) => ({ ...current, name, ...(nameEditedSlug ? {} : { slug: slugify(name) }) })); setErrors((current) => ({ ...current, name: "" })); }} placeholder="Classic football shirt" /></Field>
        <Field label="Slug" error={errors.slug}><Input value={values.slug} maxLength={180} onChange={(event) => { setNameEditedSlug(true); update("slug", event.target.value); }} placeholder="classic-football-shirt" /></Field>
        <Field label="Category"><select value={values.category} onChange={(event) => update("category", event.target.value as ProductCategory)} className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500">{PRODUCT_CATEGORIES.map((category) => <option key={category}>{category}</option>)}</select></Field>
        <Field label="Club"><Input value={values.club} maxLength={120} onChange={(event) => update("club", event.target.value)} placeholder="Club or brand" /></Field>
        <div className="md:col-span-2"><Field label="Description" error={errors.description}><Textarea value={values.description} maxLength={20000} rows={5} onChange={(event) => update("description", event.target.value)} placeholder="Describe the product…" /></Field></div>
      </div>
    </FormSection>

    <FormSection title="Product details" description="Set the season and current pricing. Prices are entered in EGP.">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        <Field label="Season"><select value={values.season} onChange={(event) => update("season", event.target.value as ProductSeason)} className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500">{PRODUCT_SEASONS.map((season) => <option key={season}>{season}</option>)}</select></Field>
        <Field label="Price (EGP)" error={errors.price}><Input type="number" min="0.01" step="0.01" value={values.price} onChange={(event) => update("price", event.target.value)} placeholder="1200" /></Field>
        <Field label="Purchase cost (EGP per piece)" error={errors.purchaseCost}><Input type="number" min="0" step="0.01" value={values.purchaseCost} onChange={(event) => update("purchaseCost", event.target.value)} placeholder={productId ? "Not recorded" : "0"} /><span className="block text-xs text-slate-500">{productId ? "Leave empty to preserve the stored cost or leave a legacy cost unset." : "Required for new products; zero is allowed."}</span></Field>
        <div className="sm:col-span-2 lg:col-span-1"><Toggle label="Offer price" description="Enable to show a discounted price." checked={values.hasOffer} onChange={(checked) => update("hasOffer", checked)} /></div>
        {values.hasOffer ? <Field label="Offer price (EGP)" error={errors.offerPrice}><Input type="number" min="0.01" step="0.01" value={values.offerPrice} onChange={(event) => update("offerPrice", event.target.value)} placeholder="950" /></Field> : null}
      </div>
    </FormSection>

    <FormSection title="Inventory" description="Manage available sizes and their stock quantities.">
      <div className="space-y-3">{values.sizes.map((size, index) => <div key={index} className="grid grid-cols-[minmax(0,1fr)_minmax(100px,.6fr)_40px] items-end gap-3">
        <Field label={index === 0 ? "Size" : `Size ${index + 1}`}><Input value={size.size} maxLength={32} onChange={(event) => update("sizes", values.sizes.map((item, i) => i === index ? { ...item, size: event.target.value } : item))} placeholder="M, L, XL…" /></Field>
        <Field label={index === 0 ? "Stock quantity" : "Quantity"}><Input type="number" min="0" step="1" value={size.quantity} onChange={(event) => update("sizes", values.sizes.map((item, i) => i === index ? { ...item, quantity: event.target.value === "" ? -1 : Number(event.target.value) } : item))} /></Field>
        <Button type="button" variant="outline" size="icon" aria-label={`Remove size ${index + 1}`} disabled={values.sizes.length <= 1} onClick={() => update("sizes", values.sizes.filter((_, i) => i !== index))}><Trash2 className="size-4" /></Button>
      </div>)}{errors.sizes ? <p className="text-xs text-rose-600" role="alert">{errors.sizes}</p> : null}<Button type="button" variant="outline" size="sm" onClick={() => update("sizes", [...values.sizes, { size: "", quantity: 0 }])}><Plus className="mr-1.5 size-4" />Add size</Button></div>
    </FormSection>

    <FormSection title="Product images" description="Upload JPG, PNG, or WebP images up to 5 MB each, or add an existing image URL. Maximum 20 images per product.">
      <div className="space-y-5">
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-dashed border-violet-300 bg-violet-50/50 p-4 sm:flex-row sm:items-center">
          <div><p className="text-sm font-medium text-slate-800">Upload product photos</p><p className="mt-1 text-xs text-slate-500">Images upload directly to secure Cloudinary storage.</p></div>
          <label className={`inline-flex h-10 cursor-pointer items-center justify-center rounded-lg bg-violet-700 px-4 text-sm font-medium text-white transition-colors hover:bg-violet-800 ${uploading ? "pointer-events-none opacity-60" : ""}`}>
            {uploading ? <LoaderCircle className="mr-2 size-4 animate-spin" /> : <Upload className="mr-2 size-4" />}{uploading ? "Uploading…" : "Choose images"}
            <input className="sr-only" type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" multiple disabled={uploading} onChange={handleImageFiles} aria-label="Choose product image files" />
          </label>
        </div>

        {uploads.length > 0 ? <div className="space-y-2" aria-live="polite">{uploads.map((upload) => <div key={upload.id} className="rounded-lg border border-slate-200 p-3">
          <div className="flex items-start gap-3"><div className="mt-0.5">{upload.status === "uploading" ? <LoaderCircle className="size-4 animate-spin text-violet-700" /> : upload.status === "uploaded" ? <CheckCircle2 className="size-4 text-emerald-600" /> : <XCircle className="size-4 text-rose-600" />}</div><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-slate-800">{upload.name}</p>{upload.status === "uploading" ? <div className="mt-2"><div className="h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-violet-600 transition-[width]" style={{ width: `${upload.progress}%` }} /></div><p className="mt-1 text-xs text-slate-500">Uploading… {upload.progress}%</p></div> : upload.status === "error" ? <p className="mt-1 text-xs text-rose-600" role="alert">{upload.error}</p> : <p className="mt-1 text-xs text-emerald-700">Uploaded</p>}</div></div>
        </div>)}</div> : null}

        <div className="space-y-3">{values.images.map((image, index) => <div key={`image-${index}`} className="grid grid-cols-[minmax(0,1fr)_40px] gap-3">
          <Field label={`Image URL ${index + 1}`}><Input type="url" value={image} onChange={(event) => update("images", values.images.map((item, i) => i === index ? event.target.value : item))} placeholder="https://example.com/product.jpg" /></Field>
          <Button type="button" variant="outline" size="icon" aria-label={`Remove image ${index + 1}`} onClick={() => update("images", values.images.filter((_, i) => i !== index))}><Trash2 className="size-4" /></Button>
          {image.trim() && previews[index] ? <div className="col-span-2 flex items-center gap-3 rounded-lg bg-slate-50 p-2"><Image src={image.trim()} alt={`Product image ${index + 1}`} width={64} height={64} unoptimized className="size-16 rounded-md object-cover" /><span className="min-w-0 truncate text-xs text-slate-500">Image {index + 1} preview</span></div> : null}
        </div>)}{errors.images ? <p className="text-xs text-rose-600" role="alert">{errors.images}</p> : null}<Button type="button" variant="outline" size="sm" disabled={values.images.filter((image) => image.trim()).length >= MAX_PRODUCT_IMAGES} onClick={() => update("images", [...values.images, ""])}><ImagePlus className="mr-1.5 size-4" />Add external image URL</Button></div>
      </div>
    </FormSection>

    <FormSection title="Visibility" description="Choose where and whether the product is available.">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><Toggle label="Featured product" description="Include this product in featured sections." checked={values.featured} onChange={(checked) => update("featured", checked)} /><Toggle label="Best Offer" description="Include this discounted product in Best Offers." checked={values.bestOffer} onChange={(checked) => update("bestOffer", checked)} /><Toggle label="Active product" description="Active products are visible in the storefront." checked={values.isActive} onChange={(checked) => update("isActive", checked)} /></div>
    </FormSection>

    <div className="flex flex-col-reverse justify-between gap-3 sm:flex-row sm:items-center">
      <div>{productId && product ? <Button type="button" variant="outline" disabled={deactivating || saving} onClick={toggleActive}>{deactivating ? <LoaderCircle className="mr-2 size-4 animate-spin" /> : null}{product.isActive ? "Deactivate product" : "Activate product"}</Button> : null}</div>
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={saving || uploading} onClick={() => router.push("/admin/products")}><ArrowLeft className="mr-1.5 size-4" />Cancel</Button><Button type="submit" disabled={saving || uploading} className="bg-violet-700 hover:bg-violet-800">{saving || uploading ? <LoaderCircle className="mr-2 size-4 animate-spin" /> : null}{uploading ? "Uploading images…" : saving ? "Saving…" : productId ? "Save changes" : "Create product"}</Button></div>
    </div>
  </form>;
}
