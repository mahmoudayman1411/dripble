export default function FancySpinner() {
  return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/70 backdrop-blur-sm">
      <div className="flex flex-col items-center gap-4">
        
        {/* Spinner */}
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-muted border-t-foreground" />

        {/* Text */}
        <p className="text-sm text-muted-foreground">Loading...</p>
      </div>
    </div>
  )
}