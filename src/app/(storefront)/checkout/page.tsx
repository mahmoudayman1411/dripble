"use client";

import { useContext, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { ChevronRight, ShieldCheck, Truck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { cartContext } from "@/app/_context/CartContextProvider";
import { calculateShippingFee, EGYPT_GOVERNORATES } from "@/lib/shipping";
import { isValidFullName, normalizeEgyptianPhone } from "@/lib/order-input";
import type { PublicStoreSettings } from "@/types/store-settings";
import {
  createOrderRecoveryKey,
  ORDER_IDEMPOTENCY_STORAGE_KEY,
  ORDER_RECOVERY_STORAGE_KEY,
  saveOrderCredential,
} from "@/lib/order-access-client";

type CheckoutValues = {
  fullName: string;
  phone: string;
  governorate: string;
  address: string;
};
type OrderResponse = {
  success: boolean;
  orderNumber?: string;
  whatsappUrl?: string;
  accessToken?: string;
  error?: string;
  fieldErrors?: Partial<Record<keyof CheckoutValues, string>>;
};
type StoreSettingsResponse = { success?: boolean; data?: PublicStoreSettings };

export default function CheckoutUI() {
  const router = useRouter();
  const { cartProducts, totalPriceOfCart, clearCart } = useContext(cartContext);
  const [submitting, setSubmitting] = useState(false);
  const [storeSettings, setStoreSettings] =
    useState<PublicStoreSettings | null>(null);
  const [settingsLoadFailed, setSettingsLoadFailed] = useState(false);
  const form = useForm<CheckoutValues>({
    mode: "onTouched",
    defaultValues: { fullName: "", phone: "", governorate: "", address: "" },
  });
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/store-settings", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const result = (await response.json()) as StoreSettingsResponse;
        if (!response.ok || !result.success || !result.data)
          throw new Error("Unable to load store settings.");
        setStoreSettings(result.data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setSettingsLoadFailed(true);
      });
    return () => controller.abort();
  }, []);
  const governorate = form.watch("governorate");
  const shippingFee = useMemo(
    () =>
      storeSettings
        ? calculateShippingFee(governorate, storeSettings.shipping)
        : null,
    [governorate, storeSettings],
  );
  const estimate = shippingFee === null ? null : totalPriceOfCart + shippingFee;

  async function onSubmit(values: CheckoutValues) {
    if (submitting) return;
    if (!storeSettings || !storeSettings.checkoutEnabled) {
      toast.error(
        storeSettings
          ? "Checkout is temporarily unavailable."
          : "Checkout settings are unavailable. Please try again.",
      );
      return;
    }
    if (cartProducts.length === 0) {
      toast.error("Your cart is empty.");
      return;
    }
    setSubmitting(true);
    let whatsappWindow: Window | null = null;
    try {
      // Open synchronously so the browser permits the later WhatsApp redirect.
      whatsappWindow = window.open("about:blank", "_blank");
      const idempotencyKey =
        sessionStorage.getItem(ORDER_IDEMPOTENCY_STORAGE_KEY) ??
        crypto.randomUUID();
      const recoveryKey =
        sessionStorage.getItem(ORDER_RECOVERY_STORAGE_KEY) ??
        createOrderRecoveryKey();
      sessionStorage.setItem(ORDER_IDEMPOTENCY_STORAGE_KEY, idempotencyKey);
      sessionStorage.setItem(ORDER_RECOVERY_STORAGE_KEY, recoveryKey);
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
          "Idempotency-Recovery-Key": recoveryKey,
        },
        body: JSON.stringify({
          customer: values,
          cart: cartProducts.map(({ product, size, count }) => ({
            productId: product._id,
            size,
            quantity: count,
          })),
        }),
      });
      const result = (await response.json()) as OrderResponse;
      if (
        !response.ok ||
        !result.success ||
        !result.orderNumber ||
        !result.whatsappUrl ||
        !result.accessToken
      ) {
        whatsappWindow?.close();
        Object.entries(result.fieldErrors ?? {}).forEach(([name, message]) => {
          if (message)
            form.setError(name as keyof CheckoutValues, {
              type: "server",
              message,
            });
        });
        toast.error(result.error ?? "We could not place your order.");
        return;
      }
      saveOrderCredential({
        orderNumber: result.orderNumber,
        accessToken: result.accessToken,
      });
      sessionStorage.setItem(
        `dripble-order-confirmation:${result.orderNumber}`,
        result.whatsappUrl,
      );
      sessionStorage.removeItem(ORDER_IDEMPOTENCY_STORAGE_KEY);
      sessionStorage.removeItem(ORDER_RECOVERY_STORAGE_KEY);
      clearCart();
      if (whatsappWindow) whatsappWindow.location.href = result.whatsappUrl;
      router.push(
        `/checkout/confirmation?orderNumber=${encodeURIComponent(result.orderNumber)}`,
      );
    } catch {
      whatsappWindow?.close();
      toast.error(
        "We could not place your order. Please check your connection and try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-screen-xl px-4 py-8 sm:px-6 lg:px-8">
        <nav className="mb-6 flex items-center gap-1.5 text-xs text-muted-foreground">
          <Link href="/" className="hover:text-foreground">
            Home
          </Link>
          <ChevronRight className="h-3 w-3" />
          <Link href="/cart" className="hover:text-foreground">
            Cart
          </Link>
          <ChevronRight className="h-3 w-3" />
          <span className="font-medium text-foreground">Checkout</span>
        </nav>
        <div className="mb-8">
          <h1 className="text-2xl font-bold sm:text-3xl">
            Complete Your Order
          </h1>
        </div>

        {settingsLoadFailed ||
        (storeSettings && !storeSettings.checkoutEnabled) ? (
          <section className="rounded-2xl border p-8 text-center" role="status">
            <h2 className="text-lg font-semibold">Checkout is unavailable</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {settingsLoadFailed
                ? "We could not load checkout availability. Please try again shortly."
                : "We are temporarily unable to accept new orders. Please try again later."}
            </p>
            <Button asChild className="mt-5">
              <Link href="/cart">Return to cart</Link>
            </Button>
          </section>
        ) : cartProducts.length === 0 ? (
          <section className="rounded-2xl border p-8 text-center">
            <h2 className="text-lg font-semibold">Your cart is empty</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Add products to your cart before checkout.
            </p>
            <Button asChild className="mt-5">
              <Link href="/shop">Continue shopping</Link>
            </Button>
          </section>
        ) : !storeSettings ? (
          <section className="rounded-2xl border p-8 text-center" role="status">
            <p className="text-sm text-muted-foreground">
              Loading checkout settings…
            </p>
          </section>
        ) : (
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            className="grid gap-6 lg:grid-cols-3"
          >
            <div className="space-y-5 lg:col-span-2">
              <section className="rounded-2xl border">
                <div className="flex items-center gap-2 border-b p-4">
                  <Truck className="h-4 w-4" />
                  <h2 className="font-semibold">Shipping Address</h2>
                </div>
                <div className="grid gap-4 p-5 sm:grid-cols-2">
                  <Controller
                    name="fullName"
                    control={form.control}
                    rules={{
                      required: "Full name is required.",
                      validate: (value) =>
                        isValidFullName(value) ||
                        "Enter at least two valid name parts.",
                    }}
                    render={({ field, fieldState }) => (
                      <Field
                        data-invalid={fieldState.invalid}
                        className="sm:col-span-2"
                      >
                        <FieldLabel>Full name</FieldLabel>
                        <Input
                          {...field}
                          autoComplete="name"
                          placeholder="Your full name"
                        />
                        {fieldState.error && (
                          <FieldError errors={[fieldState.error]} />
                        )}
                      </Field>
                    )}
                  />
                  <Controller
                    name="phone"
                    control={form.control}
                    rules={{
                      required: "Phone number is required.",
                      validate: (value) =>
                        normalizeEgyptianPhone(value) !== null ||
                        "Enter a valid Egyptian mobile number.",
                    }}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel>Phone number</FieldLabel>
                        <Input
                          {...field}
                          type="tel"
                          autoComplete="tel"
                          placeholder="01XXXXXXXXX"
                        />
                        {fieldState.error && (
                          <FieldError errors={[fieldState.error]} />
                        )}
                      </Field>
                    )}
                  />
                  <Controller
                    name="governorate"
                    control={form.control}
                    rules={{
                      required: "Select your governorate.",
                      validate: (value) =>
                        calculateShippingFee(value, storeSettings.shipping) !==
                          null || "Select a valid governorate.",
                    }}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel>Governorate</FieldLabel>
                        <select
                          {...field}
                          className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm"
                        >
                          <option value="">Select governorate</option>
                          {EGYPT_GOVERNORATES.map((item) => (
                            <option key={item.code} value={item.code}>
                              {item.label}
                            </option>
                          ))}
                        </select>
                        {fieldState.error && (
                          <FieldError errors={[fieldState.error]} />
                        )}
                      </Field>
                    )}
                  />
                  <Controller
                    name="address"
                    control={form.control}
                    rules={{
                      required: "Full address is required.",
                      minLength: {
                        value: 8,
                        message: "Enter your full address.",
                      },
                    }}
                    render={({ field, fieldState }) => (
                      <Field
                        data-invalid={fieldState.invalid}
                        className="sm:col-span-2"
                      >
                        <FieldLabel>Full address</FieldLabel>
                        <Textarea
                          {...field}
                          autoComplete="street-address"
                          placeholder="Building, street, district, and any delivery details"
                        />
                        {fieldState.error && (
                          <FieldError errors={[fieldState.error]} />
                        )}
                      </Field>
                    )}
                  />
                </div>
              </section>
              <section className="rounded-2xl border p-5">
                <h2 className="font-semibold">Payment</h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  Cash on delivery. We will confirm your order through WhatsApp.
                </p>
              </section>
            </div>

            <div>
              <div className="rounded-2xl border p-4 sm:p-6 lg:sticky lg:top-24">
                <h2 className="font-semibold">Order Summary</h2>
                <Separator className="my-4" />
                <div className="flex justify-between gap-3 text-sm sm:text-base">
                  <span>Products subtotal</span>
                  <span className="whitespace-nowrap">
                    {totalPriceOfCart.toFixed(2)} EGP
                  </span>
                </div>
                <div className="mt-3 flex justify-between gap-3 text-sm sm:text-base">
                  <span>Shipping</span>
                  <span className="text-right">
                    {shippingFee === null
                      ? "Select governorate"
                      : `${shippingFee.toFixed(2)} EGP`}
                  </span>
                </div>
                <Separator className="my-4" />
                <div className="flex justify-between gap-3 font-bold">
                  <span>Total</span>
                  <span className="whitespace-nowrap">
                    {estimate === null ? "—" : `${estimate.toFixed(2)} EGP`}
                  </span>
                </div>
                <p className="mt-3 text-xs text-muted-foreground">
                  The final total is recalculated using current product prices
                  and stock when you place the order.
                </p>
                <Button
                  type="submit"
                  disabled={
                    !form.formState.isValid ||
                    submitting ||
                    shippingFee === null ||
                    !storeSettings.checkoutEnabled
                  }
                  className="mt-6 w-full cursor-pointer"
                >
                  {submitting ? "Saving order…" : "Place Order"}
                </Button>
                <div className="mt-3 flex items-center justify-center gap-1 text-center text-xs text-muted-foreground">
                  <ShieldCheck className="h-3 w-3" />
                  Order saved before WhatsApp opens
                </div>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
