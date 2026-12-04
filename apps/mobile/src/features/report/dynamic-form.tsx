// Rendu générique d'un formulaire versionné (§4.9) : aucune page codée à la main par formulaire.
// Les champs viennent de la définition partagée ; la validation est celle de l'API.
import {
  type FormDefinition,
  type FormField,
  type FormPayload,
  isFieldVisible,
} from '@cecaw/shared';

const input =
  'border-cecaw-gray-300 focus:border-cecaw-blue-700 w-full rounded-md border bg-white px-3 text-base outline-none aria-[invalid=true]:border-status-danger';

function Field({
  field,
  value,
  error,
  onChange,
  disabled,
}: {
  field: FormField;
  value: FormPayload[string];
  error?: string;
  onChange: (v: FormPayload[string]) => void;
  disabled: boolean;
}) {
  const id = `f-${field.code}`;
  const common = {
    id,
    disabled: disabled || field.readOnly,
    'aria-invalid': !!error,
    'aria-describedby': error ? `${id}-err` : undefined,
  };
  let control;
  switch (field.type) {
    case 'textarea':
      control = (
        <textarea
          {...common}
          readOnly={field.readOnly}
          className={`${input} min-h-24 py-2`}
          value={(value as string) ?? ''}
          onChange={(e) => onChange(e.target.value)}
        />
      );
      break;
    case 'select':
      control = (
        <select
          {...common}
          disabled={disabled || field.readOnly}
          className={`${input} h-12`}
          value={(value as string) ?? ''}
          onChange={(e) => onChange(e.target.value || null)}
        >
          <option value="">Choisir…</option>
          {field.options!.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      );
      break;
    case 'boolean':
      control = (
        <div role="radiogroup" aria-labelledby={`${id}-label`} className="grid grid-cols-2 gap-2">
          {[
            [true, 'Oui'],
            [false, 'Non'],
          ].map(([v, label]) => (
            <button
              key={String(v)}
              type="button"
              role="radio"
              aria-checked={value === v}
              disabled={disabled || field.readOnly}
              onClick={() => onChange(v as boolean)}
              className={`h-12 rounded-md border font-semibold ${value === v ? 'border-cecaw-blue-900 bg-cecaw-blue-900 text-white' : 'border-cecaw-gray-300 bg-white'}`}
            >
              {label as string}
            </button>
          ))}
        </div>
      );
      break;
    case 'number':
      control = (
        <input
          {...common}
          type="number"
          inputMode="numeric"
          readOnly={field.readOnly}
          className={`${input} h-12`}
          value={value === null || value === undefined ? '' : String(value)}
          onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
        />
      );
      break;
    case 'decimal':
      control = (
        <input
          {...common}
          readOnly={field.readOnly}
          inputMode="decimal"
          className={`${input} h-12`}
          value={(value as string) ?? ''}
          onChange={(e) => onChange(e.target.value.replace(',', '.').replace(/\s/g, '') || null)}
        />
      );
      break;
    case 'date':
      control = (
        <input
          {...common}
          type="date"
          className={`${input} h-12`}
          value={(value as string) ?? ''}
          onChange={(e) => onChange(e.target.value || null)}
        />
      );
      break;
    default:
      control = (
        <input
          {...common}
          type={field.type === 'phone' ? 'tel' : 'text'}
          className={`${input} h-12`}
          value={(value as string) ?? ''}
          onChange={(e) => onChange(e.target.value)}
        />
      );
  }
  return (
    <div className="flex flex-col gap-1.5">
      {field.type === 'boolean' ? (
        <span id={`${id}-label`} className="text-sm font-medium">
          {field.label}
          {field.required && <span className="text-status-danger"> *</span>}
        </span>
      ) : (
        <label htmlFor={id} className="text-sm font-medium">
          {field.label}
          {field.required && <span className="text-status-danger"> *</span>}
        </label>
      )}
      {field.help && <span className="text-cecaw-gray-500 text-xs">{field.help}</span>}
      {control}
      {error && (
        <span id={`${id}-err`} className="text-status-danger text-xs">
          {error}
        </span>
      )}
    </div>
  );
}

export function DynamicForm({
  definition,
  value,
  errors,
  onChange,
  disabled = false,
}: {
  definition: FormDefinition;
  value: FormPayload;
  errors: Record<string, string>;
  onChange: (next: FormPayload) => void;
  disabled?: boolean;
}) {
  const sections: { name: string; fields: FormField[] }[] = [];
  for (const f of definition.fields) {
    if (!isFieldVisible(f, value)) continue;
    const last = sections.at(-1);
    if (last?.name === f.section) last.fields.push(f);
    else sections.push({ name: f.section, fields: [f] });
  }
  return (
    <div className="flex flex-col gap-5">
      {sections.map((s, i) => (
        // Une même section peut revenir plus loin dans le formulaire : clé par position.
        <fieldset key={`${i}-${s.name}`} className="flex flex-col gap-3">
          <legend className="text-cecaw-blue-900 mb-1 font-semibold">{s.name}</legend>
          {s.fields.map((f) => (
            <Field
              key={f.code}
              field={f}
              value={value[f.code]}
              error={errors[f.code]}
              disabled={disabled}
              onChange={(v) => onChange({ ...value, [f.code]: v })}
            />
          ))}
        </fieldset>
      ))}
    </div>
  );
}
