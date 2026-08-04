'use client'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Contact } from '@/types'
import { Edit2, MoreHorizontal } from 'lucide-react'
import Link from 'next/link'

interface Props {
  contact: Contact
}

export function ContactActionButtons({ contact }: Props) {
  return (
    <div className="flex gap-2">
      <Link href={`/contacts/${contact.id}/edit`}>
        <Button variant="outline" size="sm">
          <Edit2 className="h-4 w-4" />
          Edit
        </Button>
      </Link>
    </div>
  )
}
