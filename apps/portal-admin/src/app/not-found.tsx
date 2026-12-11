import { ButtonLink, SolidPanel } from "@/admin/components/glass";

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <SolidPanel className="w-full max-w-md text-center" labelledBy="nf">
        <p className="text-sm font-semibold uppercase tracking-[0.14em] text-muted">404</p>
        <h1 id="nf" className="mt-1 text-2xl font-bold text-ink">
          This admin page does not exist
        </h1>
        <p className="mt-2 text-[15px] text-muted">Check the address, or go back to the overview.</p>
        <ButtonLink href="/" variant="secondary" className="mt-5">
          Go to the overview
        </ButtonLink>
      </SolidPanel>
    </main>
  );
}
