import React from 'react';
import { FIELD_CLASS, LABEL_CLASS } from '../common/formStyles';

interface PinFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoFocus?: boolean;
  disabled?: boolean;
  describedBy?: string;
}

/** Takes digits only, and brings up the number keys on a phone. */
export const PinField: React.FC<PinFieldProps> = ({ id, label, value, onChange, autoFocus, disabled, describedBy }) => (
  <div>
    <label htmlFor={id} className={LABEL_CLASS}>{label}</label>
    <input
      id={id}
      type="password"
      inputMode="numeric"
      autoComplete="off"
      maxLength={8}
      autoFocus={autoFocus}
      disabled={disabled}
      aria-describedby={describedBy}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))}
      className={`${FIELD_CLASS} text-center tracking-[0.4em]`}
    />
  </div>
);
