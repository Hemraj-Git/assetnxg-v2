'use client'

import { CalendarButton } from '@/components/ui/date-calendar'
import { TextField, type TextFieldProps } from './Field'

// The field app's date field: type DD-MM-YYYY, or pick from the calendar
// (touch-sized days). The value stays DD-MM-YYYY text.

export interface DateFieldProps extends Omit<TextFieldProps, 'value' | 'onChange' | 'trailing' | 'type'> {
  value: string
  onChange: (value: string) => void
  /** Offers "Clear" in the calendar. */
  optional?: boolean
  /** Earliest and latest days that can be picked, YYYY-MM-DD. */
  min?: string
  max?: string
  timeZone?: string
}

export function DateField({ label, value, onChange, optional, min, max, timeZone, disabled, ...rest }: DateFieldProps) {
  return (
    <TextField
      label={label}
      inputMode="numeric"
      autoComplete="off"
      maxLength={10}
      placeholder="DD-MM-YYYY"
      disabled={disabled}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      {...rest}
      trailing={
        <CalendarButton value={value} onPick={onChange} label={label} optional={optional} min={min} max={max} disabled={disabled} timeZone={timeZone} size="touch" />
      }
    />
  )
}
