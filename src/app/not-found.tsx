"use client"

import Link from "next/link"
import { Button } from "@/components/ui/button"
import { PackageX, ArrowLeft, Home } from "lucide-react"

export default function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-background to-secondary/40 px-4 py-12">
      <div className="w-full max-w-md text-center">

        {/* Icon */}
        <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-full bg-background shadow-md border border-border">
          <PackageX className="h-10 w-10 text-muted-foreground" />
        </div>

        {/* Title */}
        <h1 className="text-4xl font-bold tracking-tight text-foreground mb-2">
          404
        </h1>

        <h2 className="text-xl font-semibold text-foreground mb-2">
          Page not found
        </h2>

        {/* Description */}
        <p className="text-sm text-muted-foreground mb-6">
          Sorry, the page you are looking for doesn’t exist or has been moved.
        </p>

        {/* Actions */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">

          <Button asChild className="w-full sm:w-auto rounded-xl">
            <Link href="/">
              <Home className="mr-2 h-4 w-4" />
              Go Home
            </Link>
          </Button>

          <Button
            variant="outline"
            onClick={() => history.back()}
            className="w-full sm:w-auto rounded-xl"
          >
            <ArrowLeft className="mr-2 h-4 w-4" />
            Go Back
          </Button>

        </div>

      </div>
    </div>
  )
}