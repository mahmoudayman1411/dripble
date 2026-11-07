import Breadcrumb from "@/components/ui/breadcrumb"
import CartUI from "./CartUI"

export default function Page() {
  return<>
  
  
    <section className="min-h-screen bg-background">
        <div className="mx-auto max-w-screen-xl px-4 py-10 sm:px-6 lg:px-8">

                      <Breadcrumb
                items={[
                  { label: "Home", href: "/" },
                  { label: "Shopping Cart" },
                ]}
              />
          
      <CartUI />
        </div>
      </section>


  </>
  
  
  
  
}
