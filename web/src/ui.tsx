import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...values: ClassValue[]) {
  return twMerge(clsx(values));
}
export const green = "#214f40";
const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600";

// The custom properties the label-fitting CSS reads (styles.css).
declare module "react" {
  interface CSSProperties {
    "--fit-chars"?: number;
    "--fit-lines"?: number;
    "--fit-max"?: string;
    "--fit-height"?: string;
  }
}

/** Where a tile's picture is: a bundled symbol, by its id. */
export const symbolUrl = (id: string) => `symbols/${id}.png`;

/** How the person's taps should be read (Settings → Touch). */
export type Touch = { holdMs: number; repeatGapMs: number };
export const TouchContext = createContext<Touch>({ holdMs: 0, repeatGapMs: 0 });
// When a tile last counted, across all tiles: after a folder opens, a second
// accidental tap lands on a different tile in the same place.
let lastTile = 0;

type PressProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "onClick" | "type"
> & {
  onPress?: (() => void) | undefined;
  /** Holding still for `holdMs` does this instead of `onPress`. */
  onLongPress?: (() => void) | undefined;
  holdMs?: number;
  /** A button the person talks with. It follows their touch settings. */
  tile?: boolean;
};

/** A real button that can also tell a tap from a hold, with finger, mouse or keyboard. */
export function Press({
  onPress,
  onLongPress,
  holdMs = 800,
  tile = false,
  className,
  ...props
}: PressProps) {
  const touch = useContext(TouchContext);
  const wait = tile ? touch.holdMs : 0;
  const gap = tile ? touch.repeatGapMs : 0;
  const button = useRef<HTMLButtonElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const armTimer = useRef<number | undefined>(undefined);
  const held = useRef(false);
  const down = useRef<number | undefined>(undefined);
  const heldFor = useRef<number | undefined>(undefined);
  const clear = () => {
    window.clearTimeout(timer.current);
    window.clearTimeout(armTimer.current);
    delete button.current?.dataset.armed;
  };
  const lift = () => {
    if (down.current !== undefined)
      heldFor.current = performance.now() - down.current;
    down.current = undefined;
    clear();
  };
  const cancel = () => {
    down.current = undefined;
    clear();
  };
  useEffect(() => clear, []);
  return (
    <button
      ref={button}
      type="button"
      className={cn(focusRing, className)}
      {...props}
      {...(onLongPress || wait
        ? {
            onPointerDown: () => {
              held.current = false;
              heldFor.current = undefined;
              down.current = performance.now();
              clear();
              if (onLongPress)
                timer.current = window.setTimeout(() => {
                  held.current = true;
                  onLongPress();
                }, holdMs);
              // Show the moment the tile will count, so they know when to lift.
              if (wait)
                armTimer.current = window.setTimeout(() => {
                  if (button.current) button.current.dataset.armed = "";
                }, wait);
            },
            onPointerUp: lift,
            onPointerLeave: cancel,
            onPointerCancel: cancel,
            onContextMenu: (event) => event.preventDefault(),
          }
        : {})}
      onClick={() => {
        const touched = heldFor.current;
        heldFor.current = undefined;
        // The release after a hold is not a tap.
        if (held.current) {
          held.current = false;
          return;
        }
        // Too brief a touch is a brush, not a choice. (The keyboard has no touch time.)
        if (wait && touched !== undefined && touched < wait) return;
        const now = performance.now();
        if (gap && now - lastTile < gap) return;
        if (tile) lastTile = now;
        onPress?.();
      }}
    />
  );
}

const buttonVariants = cva(
  "inline-flex min-h-12 select-none items-center justify-center gap-2 rounded-2xl px-4 py-3 text-center text-base font-semibold transition-colors active:opacity-75 disabled:opacity-40 [&>svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-[#214f40] text-white",
        secondary: "bg-[#e7eee9] text-[#214f40]",
        outline: "border border-[#d8dfd7] bg-white text-[#214f40]",
        ghost: "bg-transparent text-[#214f40]",
        destructive: "border border-red-200 bg-red-50 text-red-800",
      },
      size: {
        default: "",
        icon: "h-12 w-12 flex-none px-0",
        lg: "min-h-14 px-6",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);
export function Button({
  className,
  variant,
  size,
  ...props
}: PressProps & VariantProps<typeof buttonVariants>) {
  return (
    <Press
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}

const field =
  "min-h-12 w-full rounded-2xl border border-[#d8dfd7] bg-[#fcfcf8] px-4 py-3 text-slate-900 placeholder:text-[#7e887e] focus:outline-none focus:ring-2 focus:ring-emerald-600";
type TextProps = { value: string; onText(value: string): void; label: string };

/** A one-line field. `label` is what a screen reader calls it. */
export function Input({
  className,
  value,
  onText,
  label,
  ...props
}: TextProps &
  Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  return (
    <input
      aria-label={label}
      className={cn(field, className)}
      value={value}
      onChange={(event) => onText(event.target.value)}
      {...props}
    />
  );
}
export function TextArea({
  className,
  value,
  onText,
  label,
  ...props
}: TextProps &
  Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "onChange">) {
  return (
    <textarea
      aria-label={label}
      className={cn(field, "min-h-28 resize-none", className)}
      value={value}
      onChange={(event) => onText(event.target.value)}
      {...props}
    />
  );
}

export function Switch({
  label,
  checked,
  onChange,
  disabled = false,
}: {
  label: string;
  checked: boolean;
  onChange(value: boolean): void;
  disabled?: boolean;
}) {
  return (
    <input
      type="checkbox"
      role="switch"
      className="switch"
      aria-label={label}
      checked={checked}
      disabled={disabled}
      onChange={(event) => onChange(event.target.checked)}
    />
  );
}

/** A setting with its explanation on the left and a switch on the right. */
export function SwitchRow({
  title,
  children,
  ...props
}: { title: string; children: ReactNode } & Omit<
  Parameters<typeof Switch>[0],
  "label"
> & {
    label?: string;
  }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex-1">
        <p className="font-semibold text-[#31513d]">{title}</p>
        <p className="mt-1 text-xs leading-5 text-[#65705f]">{children}</p>
      </div>
      <Switch {...props} label={props.label ?? title} />
    </div>
  );
}

export function Card({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-3xl border border-[#e1e5dc] bg-white p-5",
        className,
      )}
    >
      {children}
    </div>
  );
}

/**
 * A dialog on the browser's own <dialog>: it traps focus, closes on Escape
 * and sits above everything without any layering code of ours.
 */
export function Modal({
  kind = "full",
  label,
  onClose,
  className,
  children,
}: {
  kind?: "full" | "sheet" | "center";
  label: string;
  /** Escape, the back gesture, or a tap outside a sheet or card. */
  onClose(): void;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
    return () => {
      if (typeof dialog.close === "function") dialog.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      className={cn("modal", kind !== "full" && kind, className)}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (kind !== "full" && event.target === event.currentTarget) onClose();
      }}
    >
      {children}
    </dialog>
  );
}

/** Sizes for a label that must fit its tile: the longest word sets the width. */
export function fitStyle(
  text: string,
  max: string,
  height?: string,
): CSSProperties {
  const words = text.trim().split(/\s+/);
  return {
    "--fit-chars": Math.max(3, ...words.map((word) => word.length)),
    "--fit-lines": Math.min(words.length, 4),
    "--fit-max": max,
    ...(height ? { "--fit-height": height } : {}),
  };
}

/** A picture and a word for a row of suggestions (heard answers, next words). */
export function Chip({
  label,
  image,
  cover = false,
  className,
  children,
  ...props
}: PressProps & {
  label: string;
  image?: string | undefined;
  cover?: boolean;
}) {
  return (
    <Press
      tile
      className={cn(
        "flex h-11 flex-none items-center gap-1.5 rounded-lg border-2 border-[#444] bg-white px-2 active:opacity-50",
        className,
      )}
      {...props}
    >
      {!!image && (
        <img
          alt=""
          src={image}
          className={cn(
            "h-8 w-8",
            cover ? "rounded-md object-cover" : "object-contain",
          )}
        />
      )}
      {children}
      <span className="max-w-44 truncate text-base font-bold text-black">
        {label}
      </span>
    </Press>
  );
}
