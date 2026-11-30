// The title row at the top of a page: the page title at the start, and the
// page's actions (Add, filters...) at the end of the same row. One shared
// layout so every screen places its buttons the same way.
export function PageHeader({ title, actions }: { title: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="font-brand text-2xl font-light tracking-wide text-fleet-navy">{title}</h1>
      {actions}
    </div>
  );
}
