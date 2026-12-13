import * as React from "react";
import {
  Pressable,
  Text as NativeText,
  View,
  TextInput,
  type PressableProps,
  type TextProps,
  type ViewProps,
  type TextInputProps,
} from "react-native";
import * as Slot from "@rn-primitives/slot";
import { cva, type VariantProps } from "class-variance-authority";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...values: ClassValue[]) {
  return twMerge(clsx(values));
}
const TextStyleContext = React.createContext("");
export function Text({ className, ...props }: TextProps) {
  const parent = React.useContext(TextStyleContext);
  return (
    <NativeText
      className={cn("text-base text-slate-900", parent, className)}
      {...props}
    />
  );
}
const buttonVariants = cva(
  "min-h-12 flex-row items-center justify-center gap-2 rounded-2xl px-4 py-3 active:opacity-75 web:transition-colors web:focus-visible:outline-none web:focus-visible:ring-2 web:focus-visible:ring-emerald-600 web:focus-visible:ring-offset-2",
  {
    variants: {
      variant: {
        default: "bg-[#214f40]",
        secondary: "bg-[#e7eee9]",
        outline: "border border-[#d8dfd7] bg-white",
        ghost: "bg-transparent",
        destructive: "border border-red-200 bg-red-50",
      },
      size: {
        default: "",
        sm: "min-h-11 px-3 py-2",
        icon: "h-12 w-12 px-0",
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
  disabled,
  asChild,
  ...props
}: PressableProps &
  VariantProps<typeof buttonVariants> & {
    className?: string;
    asChild?: boolean;
  }) {
  const Component = asChild ? Slot.Pressable : Pressable;
  return (
    <TextStyleContext.Provider
      value={cn(
        "font-semibold text-center",
        variant === "default" || !variant
          ? "text-white"
          : variant === "destructive"
            ? "text-red-800"
            : "text-[#214f40]",
      )}
    >
      <Component
        accessibilityRole="button"
        accessibilityState={{ disabled: !!disabled }}
        disabled={disabled}
        className={cn(
          buttonVariants({ variant, size }),
          disabled && "opacity-40",
          className,
        )}
        {...props}
      />
    </TextStyleContext.Provider>
  );
}
export function Card({ className, ...props }: ViewProps) {
  return (
    <View
      className={cn(
        "rounded-3xl border border-[#e1e5dc] bg-white p-5",
        className,
      )}
      {...props}
    />
  );
}
export function Badge({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <View
      className={cn(
        "self-start rounded-full bg-[#e7eee9] px-3 py-1.5",
        className,
      )}
    >
      <Text className="text-xs font-semibold text-[#315c49]">{children}</Text>
    </View>
  );
}
export function Input({ className, multiline, ...props }: TextInputProps) {
  return (
    <TextInput
      placeholderTextColor="#7e887e"
      multiline={multiline}
      textAlignVertical={multiline ? "top" : "center"}
      className={cn(
        "min-h-12 rounded-2xl border border-[#d8dfd7] bg-[#fcfcf8] px-4 py-3 text-base text-slate-900 web:focus:outline-none web:focus:ring-2 web:focus:ring-emerald-600",
        multiline && "min-h-28",
        className,
      )}
      {...props}
    />
  );
}
