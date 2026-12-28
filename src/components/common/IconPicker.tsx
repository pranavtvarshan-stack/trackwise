import React from 'react';
import { CategoryIcon } from './CategoryIcon';

/** What each icon stands for, for screen readers and tooltips. */
const NAMES: Record<string, string> = {
  Utensils: 'Food', ShoppingCart: 'Groceries', Home: 'Home', Car: 'Car', Zap: 'Electricity', Film: 'Films',
  ShoppingBag: 'Shopping', Activity: 'Health', Plane: 'Travel', BookOpen: 'Books', Smile: 'Smile', Briefcase: 'Work',
  TrendingUp: 'Investments', Coffee: 'Coffee', Wifi: 'Internet', Fuel: 'Fuel', Shirt: 'Clothes', Smartphone: 'Phone',
  Tool: 'Repairs', CreditCard: 'Card', Building2: 'Bank', Banknote: 'Cash', HelpCircle: 'Other',
};

interface IconPickerProps {
  label: string;
  icons: readonly string[];
  value: string;
  onChange: (icon: string) => void;
  /** Shows the chosen icon in this colour, as it will look in the app. */
  color?: string;
}

/** Icons to choose from, shown as pictures. */
export const IconPicker: React.FC<IconPickerProps> = ({ label, icons, value, onChange, color }) => (
  <div role="group" aria-label={label}>
    <span className="block text-xs font-semibold text-fg-muted mb-1.5">{label}</span>
    <div className="flex flex-wrap gap-2">
      {(icons.includes(value) ? icons : [value, ...icons]).map((icon) => {
        const isChosen = icon === value;
        const name = NAMES[icon] ?? icon;
        return (
          <button
            key={icon}
            type="button"
            onClick={() => onChange(icon)}
            aria-label={name}
            aria-pressed={isChosen}
            title={name}
            style={isChosen && color ? { backgroundColor: `${color}20`, color } : undefined}
            className={`w-10 h-10 rounded-xl border flex items-center justify-center transition-colors ${
              isChosen
                ? 'border-accent-vivid ring-2 ring-accent-vivid/40 bg-accent-soft text-accent-text'
                : 'border-line bg-surface text-fg-muted hover:text-fg hover:border-line-strong'
            }`}
          >
            <CategoryIcon name={icon} size={18} />
          </button>
        );
      })}
    </div>
  </div>
);
