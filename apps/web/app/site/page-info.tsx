"use client";

import { Dialog } from "@base-ui/react/dialog";

export default function PageInfo({ title, description, example }: { title: string; description: string; example: string }) {
  return <Dialog.Root>
    <Dialog.Trigger aria-label={title} title={title}
      className="grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
      <span aria-hidden="true" className="grid size-5 place-items-center rounded-full border border-current font-serif text-sm font-bold">i</span>
    </Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Backdrop className="dialog-backdrop fixed inset-0 z-50" />
      <Dialog.Popup className="dialog-panel fixed left-1/2 top-1/2 z-50 max-h-[85dvh] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-border bg-card p-6 text-card-foreground shadow-2xl">
        <Dialog.Title className="text-xl font-semibold tracking-tight">{title}</Dialog.Title>
        <Dialog.Description className="mt-3 text-sm leading-relaxed">{description}</Dialog.Description>
        <p className="my-4 rounded-xl bg-muted p-4 text-sm leading-relaxed"><strong>Example.</strong> {example}</p>
        <Dialog.Close className="rounded-full bg-foreground px-4 py-2 text-sm font-medium text-background">Got it</Dialog.Close>
      </Dialog.Popup>
    </Dialog.Portal>
  </Dialog.Root>;
}
