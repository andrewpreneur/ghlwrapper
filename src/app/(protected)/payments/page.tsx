import { PaymentsClient } from '@/components/payments/PaymentsClient'
import { PaymentsTabs } from '@/components/payments/PaymentsTabs'

export default async function PaymentsPage() {
  return (
    <div className="p-6 max-w-5xl mx-auto">
      <PaymentsTabs />
      <PaymentsClient />
    </div>
  )
}
