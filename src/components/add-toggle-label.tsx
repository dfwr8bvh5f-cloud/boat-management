import { Plus, X } from "lucide-react";

// The label of an "add" button that doubles as the close button of its own
// form: "+ Add ..." while the form is closed, "x Close" while it is open.
// Used inside <Button>, which sizes the icon.
export function AddToggleLabel({ open, label, closeLabel }: { open: boolean; label: string; closeLabel: string }) {
  return open ? (
    <>
      <X /> {closeLabel}
    </>
  ) : (
    <>
      <Plus /> {label}
    </>
  );
}
