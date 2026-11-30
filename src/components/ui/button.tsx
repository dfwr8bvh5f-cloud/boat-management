"use client";

import { Children, forwardRef, isValidElement } from "react";
import { useFormStatus } from "react-dom";
import { DotsLoader } from "@/components/dots-loader";

// The app-wide shared button. Replaces the old PRIMARY_BUTTON_CLASS/
// SECONDARY_BUTTON_CLASS string constants (src/lib/ui-classes.ts) plus the
// ~7 recurring ad-hoc button styles found across the app during the
// icon/button consolidation audit (outlined-teal "tertiary" buttons,
// rounded-full navy pill buttons used as actions, underline text/link
// buttons, and three different icon-only row-action sizes) - all of those
// collapse into the variant/size/iconOnly combinations below instead of
// being retyped per file.
//
// `loading` swaps the children for the shared DotsLoader and disables
// the button, so every button gets the same in-flight treatment for free
// instead of each call site hand-rolling its own pending state (as
// ConfirmSubmitButton/ApproveSubmitButton used to do independently).
export type ButtonVariant = "primary" | "secondary" | "text" | "ghost" | "warning" | "destructive";
export type ButtonSize = "default" | "compact";
// Only meaningful for variant="ghost": the colour the quiet icon/row action
// turns on hover (neutral = navy, danger = coral for delete/remove, success =
// moss for approve/confirm).
export type ButtonTone = "neutral" | "danger" | "success";

const BASE_CLASS =
  "inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg font-bold transition-transform active:scale-[0.97] disabled:opacity-60 disabled:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fleet-teal/40 focus-visible:ring-offset-1";

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  primary: "bg-fleet-teal text-white hover:opacity-90",
  secondary: "border border-fleet-border bg-white text-fleet-ink hover:bg-fleet-paper",
  // Transparent, no border - the "tertiary" outlined-teal style and the
  // various ad-hoc underline text buttons found in the audit both read as
  // the same lower-emphasis action and collapse into this one variant.
  text: "bg-transparent text-fleet-teal hover:underline disabled:hover:no-underline",
  destructive: "bg-fleet-coral text-white hover:opacity-90",
  // Brass = highlight/pending (e.g. an expected, routine mismatch to accept).
  warning: "bg-fleet-brass text-white hover:opacity-90",
  // Quiet row/icon action: grey at rest, takes its tone colour on hover. Replaces
  // the ~45 `variant="text"` buttons that each overrode the colour with
  // `!text-fleet-ink hover:!text-... hover:!no-underline`.
  ghost: "bg-transparent text-fleet-ink",
};

const GHOST_TONE_CLASS: Record<ButtonTone, string> = {
  neutral: "hover:text-fleet-navy",
  danger: "hover:text-fleet-coral-text",
  success: "hover:text-fleet-moss-text",
};

const SIZE_CLASS: Record<ButtonSize, string> = {
  default: "px-4 py-2.5 text-sm [&>svg]:h-4 [&>svg]:w-4",
  // Row-inline buttons (a table row's own action, a compact card footer) -
  // was previously a mix of py-2/py-1.5/h-9 with no fixed rule.
  compact: "px-3 py-1.5 text-xs [&>svg]:h-3.5 [&>svg]:w-3.5",
};

// Two icon-only sizes only, each the same height as the text button of the
// same size so the two line up in one row: h-10 (= default text button, 40px)
// for a standalone action, h-7 (= compact text button, 28px) for a dense table.
// The icon itself is 16px (default) / 14px (compact) whatever its `size` prop.
// Below the sm breakpoint an invisible 44x44px hit area (a centered
// ::after) makes the icon easy to tap without making the row taller - the
// visible button keeps its size.
const ICON_ONLY_TAP_CLASS =
  "max-sm:relative max-sm:after:absolute max-sm:after:left-1/2 max-sm:after:top-1/2 max-sm:after:h-11 max-sm:after:w-11 max-sm:after:-translate-x-1/2 max-sm:after:-translate-y-1/2 max-sm:after:content-['']";
const ICON_ONLY_SIZE_CLASS: Record<ButtonSize, string> = {
  default: `h-10 w-10 p-0 [&>svg]:h-4 [&>svg]:w-4 ${ICON_ONLY_TAP_CLASS}`,
  compact: `h-7 w-7 p-0 [&>svg]:h-3.5 [&>svg]:w-3.5 ${ICON_ONLY_TAP_CLASS}`,
};

type CommonProps = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  tone?: ButtonTone;
  loading?: boolean;
  className?: string;
};

// Icon-only buttons must pass a visible-text-free `children` (just the
// icon) plus a real `aria-label` - enforced here at the type level instead
// of as a convention, since the audit found 79% of today's icon-only
// buttons have no accessible name at all.
type IconOnlyProps = CommonProps &
  Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "className"> & {
    iconOnly: true;
    "aria-label": string;
    children: React.ReactNode;
  };

type NormalProps = CommonProps &
  Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "className"> & {
    iconOnly?: false;
    children: React.ReactNode;
  };

export type ButtonProps = IconOnlyProps | NormalProps;

// True when the caller already put its own DotsLoader inside the children
// (the older `{saving ? <><DotsLoader/> Saving</> : ...}` pattern). The button
// then skips its own loader, otherwise a submit button inside a
// <form action={...}> showed two loaders side by side.
function containsLoader(node: React.ReactNode): boolean {
  return Children.toArray(node).some((child) => {
    if (!isValidElement<{ children?: React.ReactNode }>(child)) return false;
    return child.type === DotsLoader || containsLoader(child.props.children);
  });
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "default", tone = "neutral", loading: loadingProp = false, iconOnly = false, className, children, disabled, type = "button", ...rest },
  ref,
) {
  // A submit button inside a <form action={...}> is locked and shows the
  // spinner for as long as that action is in flight, with no per-form
  // wiring - without this a double-click on a plain server-component form
  // (new income, new boat, catalog photo) ran the action twice and created
  // a duplicate row. Outside a form, or for onSubmit-handler forms, pending
  // is always false, so those keep using their own `loading` prop unchanged.
  const { pending } = useFormStatus();
  const loading = loadingProp || (type === "submit" && pending);
  const sizeClass = iconOnly ? ICON_ONLY_SIZE_CLASS[size] : SIZE_CLASS[size];
  const ariaLabel = typeof rest["aria-label"] === "string" ? rest["aria-label"] : undefined;
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={`${BASE_CLASS} ${VARIANT_CLASS[variant]} ${variant === "ghost" ? GHOST_TONE_CLASS[tone] : ""} ${sizeClass} ${className ?? ""}`}
      {...rest}
    >
      {loading && iconOnly ? (
        // Icon-only button: swap the icon for the spinner entirely, no
        // room for both in a fixed h-9/h-7 box.
        <DotsLoader size="sm" label={ariaLabel} />
      ) : (
        <>
          {loading && !containsLoader(children) && <DotsLoader size="sm" />}
          {children}
        </>
      )}
    </button>
  );
});
