import { useState, type InputHTMLAttributes } from "react";
import { Eye, EyeOff } from "lucide-react";

interface Props extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
}

export default function Field({ label, error, type, id, ...rest }: Props) {
  const [show, setShow] = useState(false);
  const isPw = type === "password";
  const fid = id ?? `f-${label.replace(/\s/g, "-").toLowerCase()}`;
  return (
    <div>
      <label htmlFor={fid} className="mb-1.5 block text-sm font-medium text-slate-700">{label}</label>
      <div className="relative">
        <input id={fid} type={isPw && show ? "text" : type} className={`input ${isPw ? "pr-10" : ""} ${error ? "!border-rose-400" : ""}`} aria-invalid={!!error} {...rest} />
        {isPw && (
          <button type="button" tabIndex={-1} onClick={() => setShow((s) => !s)} className="absolute top-1/2 right-3 -translate-y-1/2 text-slate-400 hover:text-slate-600" aria-label={show ? "Hide password" : "Show password"}>
            {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        )}
      </div>
      {error && <p className="mt-1 text-xs text-rose-600">{error}</p>}
    </div>
  );
}
