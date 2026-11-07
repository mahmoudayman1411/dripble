"use client"

import { Suspense, useState, useRef, useEffect, useContext, type FormEvent } from "react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useTheme } from "next-themes"
import { Search, ShoppingBag, Heart, Package, Sun, Moon, Menu, X, ChevronDown, Tag } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import { cartContext } from "@/app/_context/CartContextProvider"
import Image from "next/image.js"
import navLogo from "@/images/dripbleLogo.png"
import { PRODUCT_CATEGORIES, type ProductCategory } from "@/types/product"

const navLinks = [
  { href: "/", label: "Home" },
  { href: "/products", label: "Shop" },
]

export function Navbar() {
  return <Suspense fallback={<div aria-hidden="true" className="sticky top-0 z-30 h-16 w-full border-b border-border bg-background" />}><NavbarContent /></Suspense>
}

function NavbarContent() {
  const pathname = usePathname()
  const router = useRouter()
  const searchParams = useSearchParams()
  const urlSearchQuery = searchParams.get("search") ?? searchParams.get("q") ?? ""
  const isAdminPath = pathname === "/admin" || pathname.startsWith("/admin/")
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [categoriesOpen, setCategoriesOpen] = useState(false)
  const [mobileCategoriesOpen, setMobileCategoriesOpen] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const [searchDraft, setSearchDraft] = useState({ value: urlSearchQuery, source: urlSearchQuery })
  const searchQuery = searchDraft.source === urlSearchQuery ? searchDraft.value : urlSearchQuery
  const { theme, setTheme } = useTheme()
  const activeTheme = theme === "light" ? "light" : "dark"
  const { numOfCartItems ,numOfwishs } = useContext(cartContext)

  useEffect(() => {
    if (isAdminPath) return

    function handleClick(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setCategoriesOpen(false)
      }
    }

    document.addEventListener("mousedown", handleClick)
    return () => document.removeEventListener("mousedown", handleClick)
  }, [isAdminPath])

  useEffect(() => {
    if (isAdminPath) return
    document.body.style.overflow = sidebarOpen ? "hidden" : ""
    return () => { document.body.style.overflow = "" }
  }, [isAdminPath, sidebarOpen])

  const toggleTheme = () => {
    setTheme(activeTheme === "light" ? "dark" : "light")
  }

  function shopHref(searchValue = searchQuery, categoryValue?: ProductCategory) {
    const params = new URLSearchParams()
    const onShopPage = pathname === "/products"
    const category = categoryValue ?? (onShopPage ? searchParams.get("category") as ProductCategory | null : null)
    const season = onShopPage ? searchParams.get("season") : null
    if (category && PRODUCT_CATEGORIES.includes(category)) params.set("category", category)
    if (season) params.set("season", season)
    if (searchValue.trim()) params.set("search", searchValue.trim())
    return `/products${params.size ? `?${params.toString()}` : ""}`
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    router.push(shopHref())
    setSidebarOpen(false)
  }


  function closeCategories() {
    setCategoriesOpen(false)
    setMobileCategoriesOpen(false)
    setSidebarOpen(false)
  }

  if (isAdminPath) return null

  return (
    <>
      {/* Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 w-72 bg-background border-r border-border flex flex-col transition-transform duration-300 lg:hidden",
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        {/* Header */}
        <div className="flex items-center justify-between h-16 px-5 border-b border-border">
                    <Link href="/" aria-label="Dripble Store home" className="me-auto shrink-0 font-serif text-2xl font-bold sm:me-4">
            <Image
              src={navLogo}
              alt="Logo"
              width={88}
              height={88}
              className="h-auto w-[76px] sm:w-24 lg:w-32"
            />
          </Link>

          <Button variant="ghost" size="icon" onClick={() => setSidebarOpen(false)}>
            <X className="h-5 w-5" />
          </Button>
        </div>

        {/* Search */}
        <div className="px-4 py-4 border-b border-border">
          <form onSubmit={submitSearch} className="relative">
            <button type="submit" aria-label="Search products" title="Search products" className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
              <Search className="h-4 w-4" />
            </button>
            <Input
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchDraft({ value: event.target.value, source: urlSearchQuery })}
              placeholder="Search products…"
              aria-label="Search products"
              className="w-full rounded-full bg-secondary py-2 pl-10 pr-10"
            />
          </form>
        </div>

        {/* Links */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={() => setSidebarOpen(false)}
              className="flex items-center h-10 px-3 rounded-lg text-sm text-muted-foreground hover:text-foreground hover:bg-secondary"
            >
              {link.label}
            </Link>
          ))}

          {/* Categories */}
          <div>
            <button
              type="button"
              onClick={() => setMobileCategoriesOpen((v) => !v)}
              aria-expanded={mobileCategoriesOpen}
              aria-controls="mobile-category-menu"
              className="flex items-center justify-between w-full h-10 px-3 rounded-lg text-sm text-muted-foreground hover:text-foreground hover:bg-secondary"
            >
              <span>Categories</span>
              <ChevronDown className={cn("h-4 w-4", mobileCategoriesOpen && "rotate-180")} />
            </button>

            {mobileCategoriesOpen && (
              <div id="mobile-category-menu" className="mt-1 ml-3 pl-3 border-l border-border space-y-1">
                {PRODUCT_CATEGORIES.map((category) => (
                  <Link
                    key={category}
                    href={shopHref(searchParams.get("search") ?? searchParams.get("q") ?? "", category)}
                    onClick={closeCategories}
                    className="flex items-center h-9 px-2 text-sm text-muted-foreground hover:text-foreground hover:bg-secondary rounded-md"
                  >
                    {category}
                  </Link>
                ))}
              </div>
            )}
          </div>
        </nav>
      </aside>

      {/* Navbar */}
      <header className="sticky top-0 z-30 w-full border-b border-border bg-background">
        <div className="mx-auto flex h-16 max-w-screen-xl items-center gap-1 px-2.5 sm:gap-4 sm:px-4">

          {/* Menu */}
          <Button
            variant="ghost"
            size="icon"
            className="size-10 shrink-0 lg:hidden"
            onClick={() => setSidebarOpen(true)}
          >
            <Menu className="h-5 w-5" />
          </Button>

          {/* Logo */}
          <Link href="/" aria-label="Dripble Store home" className="me-auto shrink-0 font-serif text-2xl font-bold sm:me-4">
            <Image
              src={navLogo}
              alt="Logo"
              width={88}
              height={88}
              className="h-auto w-[76px] sm:w-24 lg:w-32"
            />
          </Link>

          {/* Desktop Nav */}
          <nav className="hidden lg:flex items-center gap-1">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground hover:bg-secondary rounded-md"
              >
                {link.label}
              </Link>
            ))}

            {/* Categories */}
            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                onClick={() => setCategoriesOpen((v) => !v)}
                aria-expanded={categoriesOpen}
                aria-haspopup="menu"
                aria-controls="desktop-category-menu"
                className="flex cursor-pointer items-center gap-1 px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground hover:bg-secondary rounded-md"
              >
                Categories
                <ChevronDown className={cn("h-3.5 w-3.5", categoriesOpen && "rotate-180")} />
              </button>

              {categoriesOpen && (
                <div id="desktop-category-menu" role="menu" className="absolute top-full left-0 mt-2 w-60 rounded-xl border border-border bg-background shadow-lg py-2">
                  <div className="px-2">
                    {PRODUCT_CATEGORIES.map((category) => (
                      <Link
                        key={category}
                        role="menuitem"
                        href={shopHref(searchParams.get("search") ?? searchParams.get("q") ?? "", category)}
                        onClick={closeCategories}
                        className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-secondary rounded-lg"
                      >
                        <Tag className="h-3.5 w-3.5" />
                        {category}
                      </Link>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </nav>

          {/* Search */}
          <div className="hidden lg:flex flex-1 justify-center">
            <form onSubmit={submitSearch} className="relative w-full max-w-md">
              <button type="submit" aria-label="Search products" title="Search products" className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"><Search className="h-4 w-4" /></button>
              <Input type="search" value={searchQuery} onChange={(event) => setSearchDraft({ value: event.target.value, source: urlSearchQuery })} aria-label="Search products" className="w-full rounded-full pl-10 pr-10" placeholder="Search products…" />
            </form>
          </div>

          {/* Right */}
          <div className="ml-auto flex shrink-0 items-center gap-0 sm:gap-1">

            <Button
              variant="ghost"
              size="icon"
              onClick={toggleTheme}
              aria-label={`Switch to ${activeTheme === "dark" ? "light" : "dark"} theme`}
              title={`Switch to ${activeTheme === "dark" ? "Light" : "Dark"} theme`}
              className="size-9 cursor-pointer sm:size-10"
            >
              {activeTheme === "light" ? (
                <Moon className="h-5 w-5" />
              ) : (
                <Sun className="h-5 w-5" />
              )}
              <span className="sr-only">Toggle theme</span>
            </Button>

            <Link href="/wishlist">
              <Button variant="ghost" size="icon" aria-label={`Wishlist${numOfwishs > 0 ? `, ${numOfwishs} items` : ""}`} title="Wishlist" className="relative size-9 cursor-pointer sm:size-10">
                <Heart className="h-5 w-5" />
                {numOfwishs > 0 && (
                  <Badge className="absolute -top-1 -right-1">{numOfwishs}</Badge>
                )}
              </Button>
            </Link>

            <Link href="/my-orders" aria-label="My Orders" title="My Orders">
              <Button variant="ghost" size="icon" aria-label="My Orders" title="My Orders" className="relative size-9 cursor-pointer sm:size-10">
                <Package className="h-5 w-5" aria-hidden="true" />
              </Button>
            </Link>

            <Link href="/cart">
              <Button variant="ghost" size="icon" aria-label={`Cart${numOfCartItems > 0 ? `, ${numOfCartItems} items` : ""}`} title="Cart" className="relative size-9 cursor-pointer sm:size-10">
                <ShoppingBag className="h-5 w-5" />
                {numOfCartItems > 0 && (
                  <Badge className="absolute -top-1 -right-1">
                    {numOfCartItems}
                  </Badge>
                )}
              </Button>
            </Link>

          </div>
        </div>
      </header>
    </>
  )
}
