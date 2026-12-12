import { HOST_LANGUAGES } from "@/lib/host-languages";

export default function HostLanguageField({ value, onChange, className = "" }) {
  return (
    <label className={`grid gap-2 text-sm text-zinc-300 ${className}`}>
      Preferred host language (optional)
      <select name="hostLanguage" value={value} onChange={onChange} className="min-h-12 w-full rounded-xl border border-white/10 bg-zinc-900 px-4 text-white">
        <option value="">No preference</option>
        {Object.entries(HOST_LANGUAGES).map(([code, name]) => (
          <option key={code} value={code} lang={code}>{name}</option>
        ))}
      </select>
      <span lang="es" className="text-xs text-zinc-400">Si prefieres un anfitrión que hable español, te confirmaremos la disponibilidad para tu fecha.</span>
    </label>
  );
}
