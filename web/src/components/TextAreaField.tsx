import { type ComponentProps, useId } from 'react'

type TextAreaFieldProps = ComponentProps<'textarea'> & {
  label: string
  error?: string
}

// TextField for longer text (a note): the same label, look and error, a <textarea> instead of an
// <input> (Django's Textarea widget instead of TextInput).
export function TextAreaField({ label, error, id, rows = 3, ...props }: TextAreaFieldProps) {
  const generatedId = useId()
  const inputId = id ?? generatedId
  const errorId = `${inputId}-error`

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={inputId} className="text-sm font-medium text-slate-700">
        {label}
      </label>
      <textarea
        id={inputId}
        rows={rows}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className="focus:border-brand-400 focus:ring-brand-100 resize-y rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm shadow-xs transition outline-none focus:ring-3 aria-invalid:border-red-400"
        {...props}
      />
      {error && (
        <p id={errorId} className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  )
}
