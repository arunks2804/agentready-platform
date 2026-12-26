// shadcn/ui components (https://ui.shadcn.com, MIT), adapted to run inside the prototype sandbox.
// Built on Radix primitives for accessibility; styled with Tailwind classes that read the brand's CSS variables,
// so one set of components takes on any company's branding.
import { cva, type VariantProps } from "class-variance-authority";
import { clsx, type ClassValue } from "clsx";
import { Calendar as CalendarIcon, Check, ChevronDown, ChevronLeft, ChevronRight, Upload, X } from "lucide-react";
import { Avatar as AvatarP, Checkbox as CheckboxP, Dialog as DialogP, DropdownMenu as DropdownP, Label as LabelP, Popover as PopoverP, Progress as ProgressP, RadioGroup as RadioP, Select as SelectP, Separator as SeparatorP, Switch as SwitchP, Tabs as TabsP, Tooltip as TooltipP } from "radix-ui";
import * as React from "react";
import { twMerge } from "tailwind-merge";

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));
type P<T extends React.ElementType> = React.ComponentProps<T>;

// ---------- Button ----------
export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 cursor-pointer",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground shadow-xs hover:bg-primary/90",
        destructive: "bg-destructive text-white shadow-xs hover:bg-destructive/90",
        outline: "border border-border bg-background shadow-xs hover:bg-accent hover:text-accent-foreground",
        secondary: "bg-secondary text-secondary-foreground shadow-xs hover:bg-secondary/80",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        link: "text-link underline-offset-4 hover:underline",
      },
      size: { default: "h-9 px-4 py-2", sm: "h-8 rounded-md gap-1.5 px-3", lg: "h-10 rounded-md px-6", icon: "size-9" },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);
export function Button({ className, variant, size, loading, children, disabled, ...props }: P<"button"> & VariantProps<typeof buttonVariants> & { loading?: boolean }) {
  return (
    <button data-slot="button" data-variant={variant ?? "default"} data-size={size ?? "default"} className={cn(buttonVariants({ variant, size, className }))} disabled={disabled || loading} aria-busy={loading || undefined} {...props}>
      {loading && <span className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden />}
      {children}
    </button>
  );
}

// ---------- Badge ----------
const badgeVariants = cva("inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap [&_svg]:size-3", {
  variants: {
    variant: {
      default: "border-transparent bg-primary text-primary-foreground",
      secondary: "border-transparent bg-secondary text-secondary-foreground",
      outline: "text-foreground border-border",
      destructive: "border-transparent bg-destructive-soft text-destructive",
      success: "border-transparent bg-success-soft text-success",
      warning: "border-transparent bg-warning-soft text-warning",
    },
  },
  defaultVariants: { variant: "default" },
});
export function Badge({ className, variant, ...props }: P<"span"> & VariantProps<typeof badgeVariants>) {
  return <span data-slot="badge" data-variant={variant ?? "default"} className={cn(badgeVariants({ variant }), className)} {...props} />;
}

// ---------- Card ----------
export const Card = ({ className, ...p }: P<"div">) => <div data-slot="card" className={cn("flex flex-col gap-6 rounded-xl border border-border bg-card py-6 text-card-foreground shadow-sm", className)} {...p} />;
export const CardHeader = ({ className, ...p }: P<"div">) => <div className={cn("grid auto-rows-min gap-1.5 px-6", className)} {...p} />;
export const CardTitle = ({ className, ...p }: P<"div">) => <div className={cn("font-heading leading-none font-semibold", className)} {...p} />;
export const CardDescription = ({ className, ...p }: P<"div">) => <div className={cn("text-sm text-muted-foreground", className)} {...p} />;
export const CardContent = ({ className, ...p }: P<"div">) => <div className={cn("px-6", className)} {...p} />;
export const CardFooter = ({ className, ...p }: P<"div">) => <div className={cn("flex items-center gap-2 px-6", className)} {...p} />;

// ---------- Form controls ----------
const field = "h-9 w-full min-w-0 rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs transition-[color,box-shadow] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20";
export const Input = ({ className, ...p }: P<"input">) => <input data-slot="input" className={cn(field, className)} {...p} />;
export const Textarea = ({ className, ...p }: P<"textarea">) => <textarea data-slot="textarea" className={cn(field, "h-auto min-h-16 py-2", className)} {...p} />;
export const Label = ({ className, ...p }: P<typeof LabelP.Root>) => <LabelP.Root className={cn("flex items-center gap-2 text-sm leading-none font-medium select-none", className)} {...p} />;
/** A labelled field with hint and error text wired to the input for screen readers. */
export function Field({ label, hint, error, id, required, children }: { label: string; hint?: string; error?: string; id: string; required?: boolean; children: React.ReactElement<{ id?: string; "aria-invalid"?: boolean; "aria-describedby"?: string; required?: boolean }> }) {
  const desc = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  // Both markers are rendered; the design system's "required" setting shows one (asterisk on required, or "optional" on the rest).
  return (
    <div data-slot="field" data-required={required ? "" : undefined} className="grid gap-2">
      <Label htmlFor={id} data-slot="field-label">
        {label}
        {required ? <span data-slot="mark-required" className="text-destructive" aria-hidden>*</span> : <span data-slot="mark-optional" className="hidden font-normal text-muted-foreground">(optional)</span>}
      </Label>
      <div data-slot="field-control" className="grid gap-2">
        {React.cloneElement(children, { id, "aria-invalid": !!error || undefined, "aria-describedby": desc, required: required || undefined })}
        {error ? <p id={`${id}-error`} data-slot="field-error" className="text-sm text-destructive">{error}</p> : hint ? <p id={`${id}-hint`} data-slot="field-hint" className="text-sm text-muted-foreground">{hint}</p> : null}
      </div>
    </div>
  );
}
export const Checkbox = ({ className, ...p }: P<typeof CheckboxP.Root>) => (
  <CheckboxP.Root data-slot="checkbox" className={cn("peer size-4 shrink-0 rounded-[4px] border border-input shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground", className)} {...p}>
    <CheckboxP.Indicator className="flex items-center justify-center">
      <Check className="size-3.5" />
    </CheckboxP.Indicator>
  </CheckboxP.Root>
);
export const Switch = ({ className, ...p }: P<typeof SwitchP.Root>) => (
  <SwitchP.Root data-slot="switch" className={cn("peer inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-transparent shadow-xs transition-all outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=checked]:bg-primary data-[state=unchecked]:bg-input", className)} {...p}>
    <SwitchP.Thumb data-slot="switch-thumb" className="pointer-events-none block size-4 rounded-full bg-background shadow-sm ring-0 transition-transform data-[state=checked]:translate-x-4 data-[state=unchecked]:translate-x-0.5" />
  </SwitchP.Root>
);
export const RadioGroup = ({ className, ...p }: P<typeof RadioP.Root>) => <RadioP.Root className={cn("grid gap-3", className)} {...p} />;
export const RadioGroupItem = ({ className, ...p }: P<typeof RadioP.Item>) => (
  <RadioP.Item data-slot="radio" className={cn("aspect-square size-4 shrink-0 rounded-full border border-input shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=checked]:border-primary", className)} {...p}>
    <RadioP.Indicator className="flex items-center justify-center">
      <span data-slot="radio-dot" className="size-2 rounded-full bg-primary" />
    </RadioP.Indicator>
  </RadioP.Item>
);
/** Select with options as data: {value, label}[]. */
export function Select({ options, placeholder, className, ...p }: P<typeof SelectP.Root> & { options: { value: string; label: string }[]; placeholder?: string; className?: string; "aria-label"?: string; id?: string }) {
  const { id, "aria-label": aria, ...root } = p as typeof p & { id?: string };
  return (
    <SelectP.Root {...root}>
      <SelectP.Trigger data-slot="select-trigger" id={id} aria-label={aria} className={cn(field, "flex items-center justify-between gap-2 data-[placeholder]:text-muted-foreground", className)}>
        <SelectP.Value placeholder={placeholder} />
        <SelectP.Icon>
          <ChevronDown className="size-4 opacity-50" />
        </SelectP.Icon>
      </SelectP.Trigger>
      <SelectP.Portal>
        <SelectP.Content data-slot="menu" position="popper" sideOffset={4} className="z-50 max-h-72 min-w-[8rem] overflow-hidden rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md" style={{ width: "var(--radix-select-trigger-width)" }}>
          <SelectP.Viewport>
            {options.map((o) => (
              <SelectP.Item data-slot="menu-item" key={o.value} value={o.value} className="relative flex cursor-default items-center rounded-sm py-1.5 pr-8 pl-2 text-sm outline-none select-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground">
                <SelectP.ItemText>{o.label}</SelectP.ItemText>
                <SelectP.ItemIndicator className="absolute right-2 flex size-3.5 items-center justify-center">
                  <Check className="size-4" />
                </SelectP.ItemIndicator>
              </SelectP.Item>
            ))}
          </SelectP.Viewport>
        </SelectP.Content>
      </SelectP.Portal>
    </SelectP.Root>
  );
}

// ---------- Tabs ----------
export const Tabs = ({ className, ...p }: P<typeof TabsP.Root>) => <TabsP.Root className={cn("flex flex-col gap-3", className)} {...p} />;
export const TabsList = ({ className, ...p }: P<typeof TabsP.List>) => <TabsP.List data-slot="tabs-list" className={cn("inline-flex h-9 w-fit items-center justify-center rounded-lg bg-muted p-[3px] text-muted-foreground", className)} {...p} />;
export const TabsTrigger = ({ className, ...p }: P<typeof TabsP.Trigger>) => (
  <TabsP.Trigger data-slot="tabs-trigger" className={cn("inline-flex h-full flex-1 items-center justify-center gap-1.5 rounded-md px-3 text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm cursor-pointer", className)} {...p} />
);
export const TabsContent = ({ className, ...p }: P<typeof TabsP.Content>) => <TabsP.Content className={cn("flex-1 outline-none", className)} {...p} />;

// ---------- Dialog ----------
export const Dialog = DialogP.Root;
export const DialogTrigger = DialogP.Trigger;
export const DialogClose = DialogP.Close;
export function DialogContent({ className, children, ...p }: P<typeof DialogP.Content>) {
  return (
    <DialogP.Portal>
      <DialogP.Overlay data-slot="overlay" className="fixed inset-0 z-50 bg-black/50" />
      <DialogP.Content data-slot="dialog" className={cn("fixed top-1/2 left-1/2 z-50 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 rounded-lg border border-border bg-background p-6 shadow-lg sm:max-w-lg", className)} {...p}>
        {children}
        <DialogP.Close className="absolute top-4 right-4 rounded-xs opacity-70 transition-opacity hover:opacity-100 focus-visible:ring-[3px] focus-visible:ring-ring/50 outline-none" aria-label="Close">
          <X className="size-4" />
        </DialogP.Close>
      </DialogP.Content>
    </DialogP.Portal>
  );
}
export const DialogHeader = ({ className, ...p }: P<"div">) => <div className={cn("flex flex-col gap-2 text-left", className)} {...p} />;
export const DialogFooter = ({ className, ...p }: P<"div">) => <div className={cn("flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)} {...p} />;
export const DialogTitle = ({ className, ...p }: P<typeof DialogP.Title>) => <DialogP.Title className={cn("font-heading text-lg leading-none font-semibold", className)} {...p} />;
export const DialogDescription = ({ className, ...p }: P<typeof DialogP.Description>) => <DialogP.Description className={cn("text-sm text-muted-foreground", className)} {...p} />;

// ---------- Dropdown menu ----------
export const DropdownMenu = DropdownP.Root;
export const DropdownMenuTrigger = DropdownP.Trigger;
export const DropdownMenuContent = ({ className, ...p }: P<typeof DropdownP.Content>) => (
  <DropdownP.Portal>
    <DropdownP.Content data-slot="menu" sideOffset={4} className={cn("z-50 min-w-[8rem] overflow-hidden rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md", className)} {...p} />
  </DropdownP.Portal>
);
export const DropdownMenuItem = ({ className, destructive, ...p }: P<typeof DropdownP.Item> & { destructive?: boolean }) => (
  <DropdownP.Item data-slot="menu-item" className={cn("relative flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none select-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground [&_svg]:size-4", destructive && "text-destructive data-[highlighted]:bg-destructive-soft data-[highlighted]:text-destructive", className)} {...p} />
);
export const DropdownMenuSeparator = ({ className, ...p }: P<typeof DropdownP.Separator>) => <DropdownP.Separator className={cn("-mx-1 my-1 h-px bg-border", className)} {...p} />;

// ---------- Tooltip ----------
export function Tooltip({ content, children }: { content: React.ReactNode; children: React.ReactNode }) {
  return (
    <TooltipP.Provider delayDuration={200}>
      <TooltipP.Root>
        <TooltipP.Trigger asChild>{children}</TooltipP.Trigger>
        <TooltipP.Portal>
          <TooltipP.Content data-slot="tooltip" sideOffset={4} className="z-50 rounded-md bg-foreground px-3 py-1.5 text-xs text-background">
            {content}
          </TooltipP.Content>
        </TooltipP.Portal>
      </TooltipP.Root>
    </TooltipP.Provider>
  );
}

// ---------- Feedback ----------
const alertVariants = cva("relative grid w-full grid-cols-[0_1fr] items-start gap-y-0.5 rounded-lg border px-4 py-3 text-sm has-[>svg]:grid-cols-[1rem_1fr] has-[>svg]:gap-x-3 [&>svg]:size-4 [&>svg]:translate-y-0.5", {
  variants: {
    variant: {
      default: "border-border bg-card text-card-foreground",
      destructive: "border-destructive/30 bg-destructive-soft text-destructive [&>svg]:text-current",
      success: "border-success/30 bg-success-soft text-success",
      warning: "border-warning/30 bg-warning-soft text-warning",
    },
  },
  defaultVariants: { variant: "default" },
});
export const Alert = ({ className, variant, ...p }: P<"div"> & VariantProps<typeof alertVariants>) => <div role="alert" data-slot="alert" data-variant={variant ?? "default"} className={cn(alertVariants({ variant }), className)} {...p} />;
export const AlertTitle = ({ className, ...p }: P<"div">) => <div className={cn("col-start-2 min-h-4 font-medium tracking-tight", className)} {...p} />;
export const AlertDescription = ({ className, ...p }: P<"div">) => <div className={cn("col-start-2 grid gap-1 text-sm opacity-90", className)} {...p} />;
export const Progress = ({ className, value, ...p }: P<typeof ProgressP.Root>) => (
  <ProgressP.Root data-slot="progress" className={cn("relative h-2 w-full overflow-hidden rounded-full bg-primary/20", className)} value={value} {...p}>
    <ProgressP.Indicator data-slot="progress-bar" className="h-full w-full flex-1 bg-primary transition-all" style={{ transform: `translateX(-${100 - (value || 0)}%)` }} />
  </ProgressP.Root>
);
export const Skeleton = ({ className, ...p }: P<"div">) => <div data-slot="skeleton" className={cn("animate-pulse rounded-md bg-accent", className)} {...p} />;
export const Separator = ({ className, orientation = "horizontal", ...p }: P<typeof SeparatorP.Root>) => (
  <SeparatorP.Root orientation={orientation} className={cn("shrink-0 bg-border", orientation === "horizontal" ? "h-px w-full" : "h-full w-px", className)} {...p} />
);
export function Avatar({ name, src, className }: { name: string; src?: string; className?: string }) {
  const initials = name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  return (
    <AvatarP.Root data-slot="avatar" className={cn("relative flex size-8 shrink-0 overflow-hidden rounded-full", className)}>
      {src && <AvatarP.Image className="aspect-square size-full" src={src} alt={name} />}
      {/* a stand-in photo, shown when the design system turns photos on */}
      <svg data-slot="avatar-photo" viewBox="0 0 32 32" className="absolute inset-0 z-10 hidden size-full" aria-hidden>
        <rect width="32" height="32" fill={`color-mix(in oklab,var(--ds-primary) ${20 + (name.length * 7) % 30}%,var(--ds-muted))`} />
        <circle cx="16" cy="13" r="5.5" fill="color-mix(in oklab,var(--ds-primary) 55%,var(--ds-foreground))" opacity=".7" />
        <path d="M5 32c1-7 5-11 11-11s10 4 11 11z" fill="color-mix(in oklab,var(--ds-primary) 55%,var(--ds-foreground))" opacity=".7" />
      </svg>
      <AvatarP.Fallback data-slot="avatar-fallback" className="flex size-full items-center justify-center rounded-full bg-muted text-xs font-medium">{initials}</AvatarP.Fallback>
    </AvatarP.Root>
  );
}

// ---------- Table ----------
export const Table = ({ className, ...p }: P<"table">) => (
  <div className="relative w-full overflow-x-auto">
    <table data-slot="table" className={cn("w-full caption-bottom text-sm", className)} {...p} />
  </div>
);
export const TableHeader = ({ className, ...p }: P<"thead">) => <thead data-slot="table-header" className={cn("[&_tr]:border-b", className)} {...p} />;
export const TableBody = ({ className, ...p }: P<"tbody">) => <tbody data-slot="table-body" className={cn("[&_tr:last-child]:border-0", className)} {...p} />;
export const TableRow = ({ className, ...p }: P<"tr">) => <tr data-slot="table-row" className={cn("border-b border-border transition-colors hover:bg-muted/50 data-[state=selected]:bg-muted", className)} {...p} />;
export const TableHead = ({ className, ...p }: P<"th">) => <th data-slot="table-head" className={cn("h-10 px-2 text-left align-middle font-medium whitespace-nowrap text-muted-foreground", className)} {...p} />;
export const TableCell = ({ className, ...p }: P<"td">) => <td data-slot="table-cell" className={cn("p-2 align-middle whitespace-nowrap", className)} {...p} />;

// ---------- Empty state (a pattern, not in shadcn's core set) ----------
export function Empty({ icon, title, body, action }: { icon?: React.ReactNode; title: string; body?: string; action?: React.ReactNode }) {
  return (
    <div data-slot="empty" className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      {icon && <div data-slot="empty-icon" className="flex size-11 items-center justify-center rounded-lg bg-muted text-muted-foreground [&_svg]:size-5">{icon}</div>}
      <div className="grid gap-1">
        <div className="font-heading font-semibold">{title}</div>
        {body && <p className="max-w-sm text-sm text-muted-foreground">{body}</p>}
      </div>
      {action}
    </div>
  );
}

// ---------- Added for the component library: link, stat card, date picker, file upload, navigation, overlays ----------
export const Link = ({ className, ...p }: P<"a">) => <a data-slot="link" className={cn("cursor-pointer font-medium text-link underline-offset-4 hover:underline", className)} {...p} />;

export function StatCard({ label, value, note, trend }: { label: string; value: string; note?: string; trend?: "up" | "down" }) {
  return (
    <div data-slot="stat" className="grid gap-1 rounded-xl border border-border bg-card p-5 shadow-sm">
      <span data-slot="stat-label" className="text-sm text-muted-foreground">{label}</span>
      <span data-slot="stat-value" className="font-heading text-3xl font-semibold tabular-nums">{value}</span>
      {note && <span data-slot="stat-note" data-trend={trend} className={cn("text-sm", trend === "up" ? "text-success" : trend === "down" ? "text-destructive" : "text-muted-foreground")}>{note}</span>}
    </div>
  );
}

export const Popover = PopoverP.Root;
export const PopoverTrigger = PopoverP.Trigger;
export const PopoverContent = ({ className, ...p }: P<typeof PopoverP.Content>) => (
  <PopoverP.Portal>
    <PopoverP.Content data-slot="popover" sideOffset={6} align="start" className={cn("z-50 w-72 rounded-md border border-border bg-popover p-4 text-popover-foreground shadow-md outline-none", className)} {...p} />
  </PopoverP.Portal>
);

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** A month calendar; weeks start on Monday (Europe). */
export function Calendar({ value, onChange }: { value?: Date; onChange?: (d: Date) => void }) {
  const [month, setMonth] = React.useState(() => new Date((value ?? new Date()).getFullYear(), (value ?? new Date()).getMonth(), 1));
  const first = (month.getDay() + 6) % 7;
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const today = new Date();
  const same = (a: Date | undefined, d: number) => !!a && a.getFullYear() === month.getFullYear() && a.getMonth() === month.getMonth() && a.getDate() === d;
  const shift = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
  return (
    <div data-slot="calendar" className="grid gap-3">
      <div className="flex items-center justify-between">
        <button type="button" onClick={() => shift(-1)} className="flex size-7 cursor-pointer items-center justify-center rounded-md hover:bg-accent" aria-label="Previous month"><ChevronLeft className="size-4" /></button>
        <span className="text-sm font-medium" aria-live="polite">{MONTHS[month.getMonth()]} {month.getFullYear()}</span>
        <button type="button" onClick={() => shift(1)} className="flex size-7 cursor-pointer items-center justify-center rounded-md hover:bg-accent" aria-label="Next month"><ChevronRight className="size-4" /></button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">{["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => <span key={d}>{d}</span>)}</div>
      <div className="grid grid-cols-7 gap-1">
        {Array.from({ length: first }, (_, i) => <span key={"b" + i} />)}
        {Array.from({ length: days }, (_, i) => i + 1).map((d) => (
          <button
            key={d}
            type="button"
            data-slot="day"
            data-selected={same(value, d) || undefined}
            data-today={same(today, d) || undefined}
            onClick={() => onChange?.(new Date(month.getFullYear(), month.getMonth(), d))}
            className="flex aspect-square cursor-pointer items-center justify-center rounded-md text-sm tabular-nums hover:bg-accent data-[selected]:bg-primary data-[selected]:text-primary-foreground"
          >
            {d}
          </button>
        ))}
      </div>
    </div>
  );
}
export function DatePicker({ id, value, onChange, placeholder = "Pick a date" }: { id?: string; value?: Date; onChange?: (d: Date) => void; placeholder?: string }) {
  const [open, setOpen] = React.useState(false);
  const [v, setV] = React.useState<Date | undefined>(value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button id={id} type="button" data-slot="date-trigger" className={cn(field, "flex cursor-pointer items-center gap-2 text-left", !v && "text-muted-foreground")}>
          <CalendarIcon className="size-4 opacity-60" />
          {v ? v.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : placeholder}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-3">
        <Calendar value={v} onChange={(d) => (setV(d), onChange?.(d), setOpen(false))} />
      </PopoverContent>
    </Popover>
  );
}

export function FileUpload({ id, accept, hint }: { id: string; accept?: string; hint?: string }) {
  const [name, setName] = React.useState<string | null>(null);
  return (
    <label htmlFor={id} data-slot="upload" className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border border-dashed border-input px-6 py-8 text-center transition-colors hover:bg-accent/50">
      <span data-slot="upload-icon" className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground"><Upload className="size-4" /></span>
      <span className="text-sm"><span className="font-medium text-link">Choose a file</span><span data-slot="upload-drag"> or drag it here</span></span>
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      {name && <span className="text-xs font-medium">{name}</span>}
      <input id={id} type="file" accept={accept} className="sr-only" onChange={(e) => setName(e.target.files?.[0]?.name ?? null)} />
    </label>
  );
}

export function Pagination({ page, pages, onPage }: { page: number; pages: number; onPage: (p: number) => void }) {
  const nums = Array.from({ length: pages }, (_, i) => i + 1);
  return (
    <nav data-slot="pagination" aria-label="Pages" className="flex items-center gap-1">
      <Button variant="ghost" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft className="size-4" />Previous</Button>
      {nums.map((n) => (
        <button key={n} type="button" data-slot="page" aria-current={n === page ? "page" : undefined} onClick={() => onPage(n)} className="flex size-8 cursor-pointer items-center justify-center rounded-md text-sm tabular-nums hover:bg-accent aria-[current=page]:border aria-[current=page]:border-border aria-[current=page]:font-medium">
          {n}
        </button>
      ))}
      <span data-slot="page-of" className="hidden px-2 text-sm text-muted-foreground">Page {page} of {pages}</span>
      <Button variant="ghost" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next<ChevronRight className="size-4" /></Button>
    </nav>
  );
}

export function Breadcrumbs({ items }: { items: string[] }) {
  return (
    <nav data-slot="breadcrumbs" aria-label="Breadcrumb">
      <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
        {items.map((t, i) => (
          <li key={t} className="flex items-center gap-1.5">
            {i > 0 && <><ChevronRight data-slot="crumb-chevron" className="size-3.5" aria-hidden /><span data-slot="crumb-slash" className="hidden" aria-hidden>/</span></>}
            {i === items.length - 1 ? <span aria-current="page" className="font-medium text-foreground">{t}</span> : <a data-slot="crumb" className="cursor-pointer hover:text-foreground">{t}</a>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol data-slot="stepper" className="flex flex-wrap items-center gap-2">
      {steps.map((s, i) => {
        const state = i < current ? "done" : i === current ? "current" : "todo";
        return (
          <li key={s} data-state={state} data-slot="step" className="flex items-center gap-2 text-sm">
            <span data-slot="step-dot" className={cn("flex size-6 items-center justify-center rounded-full border text-xs font-medium", state === "done" ? "border-primary bg-primary text-primary-foreground" : state === "current" ? "border-primary text-primary" : "border-border text-muted-foreground")}>
              {state === "done" ? <Check className="size-3.5" /> : i + 1}
            </span>
            <span className={state === "todo" ? "text-muted-foreground" : "font-medium"}>{s}</span>
            {i < steps.length - 1 && <span data-slot="step-line" className="h-px w-8 bg-border" aria-hidden />}
            <span className="sr-only">{state === "done" ? "done" : state === "current" ? "current step" : "not started"}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** A side navigation list, for app shells and settings pages. */
export function SideNav({ items, active, onSelect }: { items: { id: string; label: string; icon?: React.ReactNode }[]; active: string; onSelect: (id: string) => void }) {
  return (
    <nav data-slot="sidenav" className="flex w-56 flex-col gap-0.5 rounded-lg border border-border bg-sidebar p-2" aria-label="Section">
      {items.map((it) => (
        <button key={it.id} type="button" data-slot="sidenav-item" aria-current={it.id === active ? "page" : undefined} onClick={() => onSelect(it.id)} className="flex h-9 cursor-pointer items-center gap-2.5 rounded-md px-3 text-sm text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground aria-[current=page]:bg-accent aria-[current=page]:font-medium aria-[current=page]:text-accent-foreground [&_svg]:size-4">
          {it.icon}
          {it.label}
        </button>
      ))}
    </nav>
  );
}

/** A panel that slides in from the side, for details or a short task without leaving the page. */
export function SheetContent({ className, children, ...p }: P<typeof DialogP.Content>) {
  return (
    <DialogP.Portal>
      <DialogP.Overlay data-slot="overlay" className="fixed inset-0 z-50 bg-black/50" />
      <DialogP.Content data-slot="sheet" className={cn("fixed inset-y-0 right-0 z-50 flex w-full max-w-sm flex-col gap-4 border-l border-border bg-background p-6 shadow-lg", className)} {...p}>
        {children}
        <DialogP.Close className="absolute top-4 right-4 rounded-xs opacity-70 hover:opacity-100 focus-visible:ring-[3px] focus-visible:ring-ring/50 outline-none" aria-label="Close">
          <X className="size-4" />
        </DialogP.Close>
      </DialogP.Content>
    </DialogP.Portal>
  );
}
