import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { Search, Upload, X } from "lucide-react";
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

export function Input({ invalid, className, ...props }: InputProps) {
  return (
    <input
      aria-invalid={invalid || undefined}
      className={cn("ds-input", invalid && "ds-input-invalid", className)}
      {...props}
    />
  );
}

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
}

export function Textarea({ invalid, className, ...props }: TextareaProps) {
  return (
    <textarea
      aria-invalid={invalid || undefined}
      className={cn("ds-textarea", invalid && "ds-input-invalid", className)}
      {...props}
    />
  );
}

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean;
  options?: SelectOption[];
}

export function Select({ invalid, options, className, children, ...props }: SelectProps) {
  return (
    <select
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
}

export interface MultiSelectProps {
  label: string;
  options: SelectOption[];
  values: string[];
  onChange: (next: string[]) => void;
  className?: string;
}

export function MultiSelect({ label, options, values, onChange, className }: MultiSelectProps) {
  return (
    <fieldset className={cn("ds-multiselect", className)}>
      <legend className="ds-label">{label}</legend>
      <div className="ds-multiselect-list">
        {options.map((opt) => {
          const checked = values.includes(opt.value);
          return (
            <label key={opt.value} className={cn("ds-chip-option", checked && "is-selected")}>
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
  className?: string;
  id?: string;
}

export function SearchInput({
  value,
  onChange,
  placeholder = "Search…",
  label,
  className,
  id,
}: SearchInputProps) {
  return (
    <div className={cn("ds-search", className)}>
      <Search className="ds-search-icon" aria-hidden="true" />
      <input
        id={id}
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && (
        <button
          type="button"
          className="ds-search-clear"
          aria-label="Clear search"
          onClick={() => onChange("")}
        >
          <X size={14} />
        </button>
      )}
    </div>
  );
}

export function DatePicker(props: InputProps) {
  return <Input type="date" {...props} />;
}

export interface CurrencyInputProps extends Omit<InputProps, "type"> {
  currencySymbol?: string;
}

export function CurrencyInput({
  currencySymbol = "₹",
  className,
  ...props
}: CurrencyInputProps) {
  return (
    <div className={cn("ds-currency-input", className)}>
      <span className="ds-currency-symbol" aria-hidden="true">
        {currencySymbol}
      </span>
      <Input type="text" inputMode="decimal" className="ds-numeric" {...props} />
    </div>
  );
}

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  label: ReactNode;
}

export function Checkbox({ label, className, id, ...props }: CheckboxProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <label className={cn("ds-check", className)} htmlFor={fieldId}>
      <input id={fieldId} type="checkbox" {...props} />
      <span>{label}</span>
    </label>
  );
}

export interface RadioProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  label: ReactNode;
}

export function Radio({ label, className, id, ...props }: RadioProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  return (
    <label className={cn("ds-check", className)} htmlFor={fieldId}>
      <input id={fieldId} type="radio" {...props} />
      <span>{label}</span>
    </label>
  );
}

export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
  id?: string;
  className?: string;
}

export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled,
  id,
  className,
}: SwitchProps) {
  const autoId = useId();
  const switchId = id ?? autoId;
  return (
    <div className={cn("ds-switch-row", className)}>
      <div>
        <label className="ds-label" htmlFor={switchId}>
          {label}
        </label>
        {description && <p className="ds-field-desc">{description}</p>}
      </div>
      <button
        id={switchId}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        className={cn("ds-switch", checked && "is-on")}
        onClick={() => onChange(!checked)}
      >
        <span className="ds-switch-thumb" aria-hidden="true" />
      </button>
    </div>
  );
}

export interface FileUploadProps {
  label: string;
  accept?: string;
  disabled?: boolean;
  hint?: string;
  onFile: (file: File) => void;
  className?: string;
}

export function FileUpload({
  label,
  accept,
  disabled,
  hint,
  onFile,
  className,
}: FileUploadProps) {
  const id = useId();
  return (
    <label htmlFor={id} className={cn("ds-file-upload", disabled && "is-disabled", className)}>
      <Upload size={18} aria-hidden="true" />
      <div>
        <span className="ds-file-upload-title">{label}</span>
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
