import {
  forwardRef,
  useId,
  useState,
  type DragEvent,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { Search, Upload, X } from "lucide-react";
import { useDesignSystem, type ThemeMode } from "../providers/theme";
import { cn } from "../utilities/format";

export interface FieldProps {
  label: string;
  htmlFor?: string;
  description?: string;
  error?: string;
  required?: boolean;
  className?: string;
  children: ReactNode;
}

export function Field({
  label,
  htmlFor,
  description,
  error,
  required,
  className,
  children,
}: FieldProps) {
  return (
    <div className={cn("ds-field", error && "ds-field-error", className)}>
      <label className="ds-label" htmlFor={htmlFor}>
        {label}
        {required && (
          <span className="ds-required" aria-hidden="true">
            *
          </span>
        )}
      </label>
      {children}
      {description && !error && <p className="ds-field-desc">{description}</p>}
      {error && (
        <p className="ds-field-err-msg" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { invalid, className, ...props },
  ref,
) {
  return (
    <input
      ref={ref}
      aria-invalid={invalid || undefined}
      className={cn("ds-input", invalid && "ds-input-invalid", className)}
      {...props}
    />
  );
});

export interface TextareaProps
  extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  function Textarea({ invalid, className, ...props }, ref) {
    return (
      <textarea
        ref={ref}
        aria-invalid={invalid || undefined}
        className={cn("ds-textarea", invalid && "ds-input-invalid", className)}
        {...props}
      />
    );
  },
);

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean;
  options?: SelectOption[];
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { invalid, options, className, children, ...props },
  ref,
) {
  return (
    <select
      ref={ref}
      aria-invalid={invalid || undefined}
      className={cn("ds-select", invalid && "ds-input-invalid", className)}
      {...props}
    >
      {options
        ? options.map((opt) => (
          <option key={opt.value} value={opt.value} disabled={opt.disabled}>
            {opt.label}
          </option>
        ))
        : children}
    </select>
  );
});

/** One option set and binding for the toolbar, access screens and preferences. */
export function ThemeSelect({
  systemLabel = "System",
  ...props
}: Pick<SelectProps, "aria-label" | "id"> & { systemLabel?: string }) {
  const { themeMode, setThemeMode } = useDesignSystem();
  return (
    <Select
      {...props}
      value={themeMode}
      onChange={(event) => setThemeMode(event.currentTarget.value as ThemeMode)}
    >
      <option value="light">Light</option>
      <option value="dark">Dark</option>
      <option value="ocean">Ocean</option>
      <option value="editorial">Editorial</option>
      <option value="system">{systemLabel}</option>
    </Select>
  );
}

export interface MultiSelectProps {
  label: string;
  options: SelectOption[];
  values: string[];
  onChange: (next: string[]) => void;
  className?: string;
}

export function MultiSelect({
  label,
  options,
  values,
  onChange,
  className,
}: MultiSelectProps) {
  return (
    <fieldset className={cn("ds-multiselect", className)}>
      <legend className="ds-label">{label}</legend>
      <div className="ds-multiselect-list">
        {options.map((opt) => {
          const checked = values.includes(opt.value);
          return (
            <label
              key={opt.value}
              className={cn("ds-chip-option", checked && "is-selected")}
            >
              <input
                type="checkbox"
                checked={checked}
                disabled={opt.disabled}
                onChange={(e) =>
                  onChange(
                    e.target.checked
                      ? [...values, opt.value]
                      : values.filter((v) => v !== opt.value),
                  )
                }
              />
              <span>{opt.label}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label: string;
  disabled?: boolean;
  className?: string;
  id?: string;
}

export const SearchInput = forwardRef<HTMLInputElement, SearchInputProps>(
  function SearchInput(
    { value, onChange, placeholder = "Search…", label, disabled, className, id },
    ref,
  ) {
    return (
      <div className={cn("ds-search", disabled && "is-disabled", className)}>
        <Search className="ds-search-icon" aria-hidden="true" />
        <input
          ref={ref}
          id={id}
          type="search"
          aria-label={label}
          placeholder={placeholder}
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape" && value) {
              e.stopPropagation();
              onChange("");
            }
          }}
        />
        {value && !disabled && (
          <button
            type="button"
            className="ds-search-clear"
            aria-label="Clear search"
            onClick={() => onChange("")}
          >
            <X size={14} aria-hidden="true" />
          </button>
        )}
      </div>
    );
  },
);

export const DatePicker = forwardRef<HTMLInputElement, InputProps>(
  function DatePicker(props, ref) {
    return <Input ref={ref} type="date" {...props} />;
  },
);

export interface CurrencyInputProps extends Omit<InputProps, "type"> {
  currencySymbol?: string;
}

export const CurrencyInput = forwardRef<HTMLInputElement, CurrencyInputProps>(
  function CurrencyInput(
    { currencySymbol = "₹", invalid, className, ...props },
    ref,
  ) {
    return (
      <div
        className={cn(
          "ds-currency-input",
          invalid && "is-invalid",
          className,
        )}
      >
        <span className="ds-currency-symbol" aria-hidden="true">
          {currencySymbol}
        </span>
        <Input
          ref={ref}
          type="text"
          inputMode="decimal"
          invalid={invalid}
          className="ds-numeric"
          {...props}
        />
      </div>
    );
  },
);

export interface CheckboxProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  label: ReactNode;
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(
  function Checkbox({ label, className, id, ...props }, ref) {
    const autoId = useId();
    const fieldId = id ?? autoId;
    return (
      <label className={cn("ds-check", className)} htmlFor={fieldId}>
        <input ref={ref} id={fieldId} type="checkbox" {...props} />
        <span>{label}</span>
      </label>
    );
  },
);

export interface RadioProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  label: ReactNode;
}

export const Radio = forwardRef<HTMLInputElement, RadioProps>(function Radio(
  { label, className, id, ...props },
  ref,
) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <label className={cn("ds-check", className)} htmlFor={fieldId}>
      <input ref={ref} id={fieldId} type="radio" {...props} />
      <span>{label}</span>
    </label>
  );
});

export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
  id?: string;
  className?: string;
}

export const Switch = forwardRef<HTMLButtonElement, SwitchProps>(function Switch(
  { checked, onChange, label, description, disabled, id, className },
  ref,
) {
  const autoId = useId();
  const switchId = id ?? autoId;
  const descId = description ? `${switchId}-desc` : undefined;

  return (
    <div className={cn("ds-switch-row", className)}>
      <div>
        <label className="ds-label" htmlFor={switchId}>
          {label}
        </label>
        {description && (
          <p id={descId} className="ds-field-desc">
            {description}
          </p>
        )}
      </div>
      <button
        ref={ref}
        id={switchId}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={descId}
        disabled={disabled}
        className={cn("ds-switch", checked && "is-on")}
        onClick={() => onChange(!checked)}
      >
        <span className="ds-switch-thumb" aria-hidden="true" />
      </button>
    </div>
  );
});

export interface FileUploadProps {
  label: string;
  accept?: string;
  disabled?: boolean;
  hint?: string;
  selectedFileName?: string;
  onFile: (file: File) => void;
  className?: string;
}

export function FileUpload({
  label,
  accept,
  disabled,
  hint,
  selectedFileName,
  onFile,
  className,
}: FileUploadProps) {
  const id = useId();
  const [dragging, setDragging] = useState(false);

  function handleDragOver(e: DragEvent<HTMLLabelElement>) {
    if (disabled) return;
    e.preventDefault();
    setDragging(true);
  }

  function handleDragLeave(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setDragging(false);
  }

  function handleDrop(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setDragging(false);
    if (disabled) return;
    const file = e.dataTransfer.files?.[0];
    if (file) onFile(file);
  }

  return (
    <label
      htmlFor={id}
      className={cn(
        "ds-file-upload",
        disabled && "is-disabled",
        dragging && "is-dragging",
        className,
      )}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <Upload size={18} aria-hidden="true" />
      <div>
        <span className="ds-file-upload-title">
          {selectedFileName || label}
        </span>
        {hint && <span className="ds-field-desc">{hint}</span>}
      </div>
      <input
        id={id}
        type="file"
        accept={accept}
        disabled={disabled}
        className="ds-sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onFile(file);
        }}
      />
    </label>
  );
}