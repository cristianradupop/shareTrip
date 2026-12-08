import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/**
 * Label + control + error message. `invalid` turns the message on; the control itself must also
 * receive aria-invalid so it gets the red border from the shadcn styles.
 */
export function FormField({
  label,
  htmlFor,
  error,
  invalid,
  hint,
  required,
  className,
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string;
  invalid?: boolean;
  hint?: string;
  /** Adds a red asterisk after the label (the form explains it once). */
  required?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      {/* The asterisk sits beside the label, not in it, so the field's accessible name stays the label text. */}
      <div className="flex items-center gap-1">
        <Label htmlFor={htmlFor} className={cn(invalid && "text-destructive")}>
          {label}
        </Label>
        {required && <span aria-hidden className="text-sm leading-none text-destructive">*</span>}
      </div>
      {children}
      {invalid && error ? (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}
