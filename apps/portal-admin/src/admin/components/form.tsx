"use client";

/**
 * Form pieces with validation:
 *  - Field: label, hint and error wired to the control (aria-describedby / aria-invalid).
 *  - TextInput, TextArea, SelectInput: plain inputs in the glass look.
 *  - DateField: MUI DatePicker (day/month/year) styled by the theme.
 *  - useZodForm: values + errors from a zod schema; errors show after submit, then live.
 */
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import dayjs, { type Dayjs } from "dayjs";
import { useState, type ComponentProps, type ReactNode } from "react";
import type { ZodType } from "zod";

const control = "h-11 w-full rounded-[14px] border border-[rgba(2,63,117,.18)] bg-white px-3.5 text-[15px] text-ink placeholder:text-muted aria-[invalid=true]:border-red";

export function Field({ id, label, hint, error, children, required }: { id: string; label: string; hint?: string; error?: string; children: ReactNode; required?: boolean }) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold text-ink">
        {label}
        {required ? <span className="text-red"> *</span> : null}
      </label>
      {children}
      {hint && !error ? (
        <p id={`${id}-hint`} className="text-[13px] text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="text-[13px] font-medium text-red" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

const described = (id: string, error?: string, hint?: string) => (error ? `${id}-error` : hint ? `${id}-hint` : undefined);

export function TextInput({ id, error, hint, className, ...rest }: ComponentProps<"input"> & { id: string; error?: string; hint?: string }) {
  return <input id={id} aria-invalid={!!error} aria-describedby={described(id, error, hint)} className={`${control} ${className ?? ""}`} {...rest} />;
}

export function TextArea({ id, error, hint, className, ...rest }: ComponentProps<"textarea"> & { id: string; error?: string; hint?: string }) {
  return <textarea id={id} aria-invalid={!!error} aria-describedby={described(id, error, hint)} className={`${control} h-auto min-h-24 py-2.5 ${className ?? ""}`} {...rest} />;
}

export function SelectInput({ id, error, hint, options, placeholder, className, ...rest }: ComponentProps<"select"> & { id: string; error?: string; hint?: string; options: { value: string; label: string }[]; placeholder?: string }) {
  return (
    <select id={id} aria-invalid={!!error} aria-describedby={described(id, error, hint)} className={`${control} ${className ?? ""}`} {...rest}>
      {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

/** Date as "YYYY-MM-DD" (empty string when not set). */
export function DateField({ id, label, value, onChange, error, minDate }: { id: string; label: string; value: string; onChange: (v: string) => void; error?: string; minDate?: string }) {
  return (
    <DatePicker
      label={label}
      value={value ? dayjs(value) : null}
      onChange={(d: Dayjs | null) => onChange(d && d.isValid() ? d.format("YYYY-MM-DD") : "")}
      format="DD/MM/YYYY"
      minDate={minDate ? dayjs(minDate) : undefined}
      slotProps={{ textField: { id, error: !!error, helperText: error, fullWidth: true, size: "medium" } }}
    />
  );
}

export function useZodForm<T extends Record<string, unknown>>(schema: ZodType<T>, initial: T) {
  const [values, setValues] = useState<T>(initial);
  const [submitted, setSubmitted] = useState(false);
  const result = schema.safeParse(values);
  const errors: Partial<Record<keyof T, string>> = {};
  if (!result.success) for (const i of result.error.issues) (errors as Record<string, string>)[String(i.path[0])] ??= i.message;
  const set = <K extends keyof T>(k: K, v: T[K]) => setValues((p) => ({ ...p, [k]: v }));
  return {
    values,
    set,
    errors: submitted ? errors : ({} as typeof errors),
    /** Marks the form submitted; returns the parsed values when valid, else null. */
    submit: () => {
      setSubmitted(true);
      return result.success ? result.data : null;
    },
    reset: () => {
      setValues(initial);
      setSubmitted(false);
    },
  };
}
