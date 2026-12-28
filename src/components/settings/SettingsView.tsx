import React, { useState, useRef } from 'react';
import { 
  Settings as SettingsIcon, 
  Coins, 
  Tags, 
  CreditCard,
  Database, 
  Download, 
  Upload, 
  Trash2, 
  Plus,
  Sparkles,
  Check,
  Edit2,
  X,
  Sun,
  Moon,
  Laptop,
  FileSpreadsheet,
  ExternalLink,
  LogOut,
  Landmark,
  ChevronRight
} from 'lucide-react';
import { useExpense } from '../../context/ExpenseContext';
import { useGoogleAuth } from '../../context/GoogleAuthContext';
import { CURRENCIES, DATE_FORMATS } from '../../constants/defaults';
import { format } from 'date-fns';
import { formatCurrencyExact, hasDecimals } from '../../utils/formatters';
import { FIELD_CLASS, LABEL_CLASS } from '../common/formStyles';
import { Category, EntryType, PaymentMethodItem } from '../../types';
import { CategoryIcon } from '../common/CategoryIcon';
import { CATEGORY_ICON_NAMES, PAYMENT_METHOD_ICON_NAMES } from '../common/iconRegistry';
import { LegalLinks } from '../legal/LegalLinks';
import { RulesManager } from './RulesManager';
import { DisconnectSection } from './DisconnectSection';

const PRESET_COLORS = [
  '#f97316', '#10b981', '#6366f1', '#06b6d4', '#eab308', '#ec4899',
  '#8b5cf6', '#ef4444', '#14b8a6', '#3b82f6', '#f43f5e', '#84cc16'
];

interface SettingsViewProps {
  onNavigateToTab: (tab: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ onNavigateToTab }) => {
  const { 
    settings, 
    updateSettings, 
    categories, 
    paymentMethods,
    accounts,
    addCategory, 
    updateCategory,
    deleteCategory, 
    addPaymentMethod,
    updatePaymentMethod,
    deletePaymentMethod,
    clearData, 
    exportJSON, 
    exportCSV, 
    importJSON 
  } = useExpense();

  const {
    user,
    syncInfo,
    loginWithGoogle,
    logout,
    reconnectSync,
    isTokenExpired
  } = useGoogleAuth();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState(false);

  React.useEffect(() => {
    setAvatarError(false);
  }, [user?.picture]);

  // New Category Form State
  const [newCatName, setNewCatName] = useState('');
  const [newCatType, setNewCatType] = useState<EntryType>('expense');
  const [newCatColor, setNewCatColor] = useState(PRESET_COLORS[0]);
  const [newCatIcon, setNewCatIcon] = useState(CATEGORY_ICON_NAMES[0]);

  // Edit Category State
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);

  // New Payment Method Form State
  const [newPmLabel, setNewPmLabel] = useState('');
  const [newPmIcon, setNewPmIcon] = useState(PAYMENT_METHOD_ICON_NAMES[0]);

  // Edit Payment Method State
  const [editingPm, setEditingPm] = useState<PaymentMethodItem | null>(null);

  const showNotification = (msg: string) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(null), 3000);
  };

  const handleAddCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;

    addCategory({
      name: newCatName.trim(),
      type: newCatType,
      color: newCatColor,
      icon: newCatIcon,
    });

    setNewCatName('');
    showNotification('Category created successfully!');
  };

  const handleUpdateCategory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCategory || !editingCategory.name.trim()) return;

    updateCategory(editingCategory.id, {
      name: editingCategory.name.trim(),
      type: editingCategory.type,
      color: editingCategory.color,
      icon: editingCategory.icon,
    });

    setEditingCategory(null);
    showNotification('Category updated successfully!');
  };

  const handleDeleteCategory = (cat: Category) => {
    if (categories.length <= 1) {
      alert('Cannot delete the only remaining category. You must keep at least one category.');
      return;
    }
    if (confirm(`Delete category "${cat.name}"? It will no longer appear when recording transactions.`)) {
      const ok = deleteCategory(cat.id);
      if (ok) {
        showNotification(`Category "${cat.name}" deleted.`);
      }
    }
  };

  const handleAddPaymentMethod = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPmLabel.trim()) return;

    addPaymentMethod({
      label: newPmLabel.trim(),
      icon: newPmIcon,
    });

    setNewPmLabel('');
    showNotification('Payment method added successfully!');
  };

  const handleUpdatePaymentMethod = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPm || !editingPm.label.trim()) return;

    updatePaymentMethod(editingPm.id, {
      label: editingPm.label.trim(),
      icon: editingPm.icon,
    });

    setEditingPm(null);
    showNotification('Payment method updated successfully!');
  };

  const handleDeletePaymentMethod = (pm: PaymentMethodItem) => {
    if (paymentMethods.length <= 1) {
      alert('Cannot delete the only remaining payment method. You must keep at least one.');
      return;
    }
    if (confirm(`Delete payment method "${pm.label}"? It will no longer appear when recording transactions.`)) {
      const ok = deletePaymentMethod(pm.id);
      if (ok) {
        showNotification(`Payment method "${pm.label}" deleted.`);
      }
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const content = event.target?.result as string;
        if (content && importJSON(content)) {
          showNotification('Backup restored successfully!');
        } else {
          alert('Failed to parse backup JSON file.');
        }
      };
      reader.readAsText(file);
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div>
        <h2 className="text-xl font-bold text-fg">Preferences & Settings</h2>
        <p className="text-xs text-fg-muted">
          Customize currency, appearance, manage expense categories, and backup or restore data
        </p>
      </div>

      {successMsg && (
        <div className="p-3 bg-income-soft border border-income-line text-income-text rounded-xl text-xs font-semibold flex items-center gap-2 animate-fade-in">
          <Check size={16} className="text-income-text" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* 1. Appearance / Theme Preference */}
      <div className="card p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2.5 pb-3 border-b border-line">
          <Sparkles className="text-accent-text" size={18} />
          <div>
            <h3 className="text-base font-semibold text-fg">Theme & Appearance</h3>
            <p className="text-xs text-fg-subtle">Choose your preferred application color interface</p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => updateSettings({ theme: 'light' })}
            aria-pressed={settings.theme === 'light'}
            className={`p-3.5 rounded-xl border flex flex-col items-center justify-center gap-2 transition-colors ${
              settings.theme === 'light'
                ? 'bg-accent-soft border-accent-vivid text-accent-text font-semibold'
                : 'bg-surface border-line text-fg-muted hover:bg-muted'
            }`}
          >
            <Sun size={20} className={settings.theme === 'light' ? 'text-warn-text' : 'text-fg-subtle'} />
            <span className="text-xs">Light</span>
          </button>

          <button
            type="button"
            onClick={() => updateSettings({ theme: 'dark' })}
            aria-pressed={settings.theme === 'dark'}
            className={`p-3.5 rounded-xl border flex flex-col items-center justify-center gap-2 transition-colors ${
              settings.theme === 'dark'
                ? 'bg-accent-soft border-accent-vivid text-accent-text font-semibold'
                : 'bg-surface border-line text-fg-muted hover:bg-muted'
            }`}
          >
            <Moon size={20} className={settings.theme === 'dark' ? 'text-accent-text' : 'text-fg-subtle'} />
            <span className="text-xs">Dark</span>
          </button>

          <button
            type="button"
            onClick={() => updateSettings({ theme: 'system' })}
            aria-pressed={settings.theme === 'system'}
            className={`p-3.5 rounded-xl border flex flex-col items-center justify-center gap-2 transition-colors ${
              settings.theme === 'system'
                ? 'bg-accent-soft border-accent-vivid text-accent-text font-semibold'
                : 'bg-surface border-line text-fg-muted hover:bg-muted'
            }`}
          >
            <Laptop size={20} className={settings.theme === 'system' ? 'text-accent-text' : 'text-fg-subtle'} />
            <span className="text-xs">System</span>
          </button>
        </div>
      </div>

      {/* 2. General Preferences */}
      <div className="card p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2.5 pb-3 border-b border-line">
          <Coins className="text-accent-text" size={18} />
          <h3 className="text-base font-semibold text-fg">Currency & Formatting</h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="setting-currency" className={LABEL_CLASS}>Currency</label>
            <select
              id="setting-currency"
              value={settings.currency.code}
              onChange={(e) => updateSettings({ currency: CURRENCIES.find((c) => c.code === e.target.value) ?? CURRENCIES[0] })}
              aria-describedby="currency-hint"
              className={FIELD_CLASS}
            >
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name} ({c.symbol === c.code ? c.code : `${c.symbol} ${c.code}`})
                </option>
              ))}
            </select>
            <p id="currency-hint" className="mt-1.5 text-xs text-fg-muted">
              Changes how amounts are shown. Existing amounts are not converted.
            </p>
          </div>

          <div>
            <label htmlFor="setting-date-format" className={LABEL_CLASS}>Date Format</label>
            <select
              id="setting-date-format"
              value={settings.dateFormat}
              onChange={(e) => updateSettings({ dateFormat: e.target.value })}
              className={FIELD_CLASS}
            >
              {DATE_FORMATS.map((f) => (
                <option key={f} value={f}>{format(new Date(), f)} ({f.toUpperCase()})</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-fg-muted mb-1.5">
              Decimals Display
            </label>
            <div className="flex items-center gap-3 pt-2">
              <label className="flex items-center gap-2 text-xs font-semibold text-fg cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.showDecimals}
                  onChange={(e) => updateSettings({ showDecimals: e.target.checked })}
                  className="rounded text-accent-text focus:ring-accent w-4 h-4"
                />
                <span>{hasDecimals(settings.currency)
                  ? `Show decimals (e.g. ${formatCurrencyExact(10.5, settings.currency)} vs ${formatCurrencyExact(10, settings.currency, false)})`
                  : `Show decimals (${settings.currency.name} has none)`}</span>
              </label>
            </div>
          </div>
        </div>
      </div>

      {/* Accounts */}
      <button
        type="button"
        onClick={() => onNavigateToTab('accounts')}
        className="card w-full p-5 sm:p-6 flex items-center justify-between gap-3 text-left hover:border-accent-line transition-colors"
      >
        <span className="flex items-center gap-2.5">
          <Landmark className="text-accent-text" size={18} />
          <span>
            <span className="block text-sm font-semibold text-fg">Accounts</span>
            <span className="block text-xs text-fg-subtle">
              Add, edit or archive your bank, cash, card and wallet accounts ({accounts.length})
            </span>
          </span>
        </span>
        <ChevronRight size={16} className="text-fg-subtle" />
      </button>

      {/* 3. Custom Category Manager */}
      <div className="card p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-2.5 pb-3 border-b border-line">
          <Tags className="text-accent-text" size={18} />
          <div>
            <h3 className="text-base font-semibold text-fg">Categories Management</h3>
            <p className="text-xs text-fg-subtle">Add custom categories to label your finances</p>
          </div>
        </div>

        {/* Add Category Form */}
        <form onSubmit={handleAddCategory} className="p-4 bg-muted rounded-xl space-y-3.5 border border-line">
          <h4 className="text-sm font-semibold text-fg">
            Create Custom Category
          </h4>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-fg-muted mb-1">Name</label>
              <input
                type="text"
                placeholder="e.g. Freelance, Pets, Gaming"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 bg-surface border border-line-strong rounded-xl text-fg text-sm font-medium outline-none focus:border-accent-vivid focus:ring-2 focus:ring-accent-vivid/25 transition-colors placeholder:text-fg-subtle"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-fg-muted mb-1">Type</label>
              <select
                value={newCatType}
                onChange={(e) => setNewCatType(e.target.value as EntryType)}
                className="w-full min-h-[44px] px-3.5 py-2 bg-surface border border-line-strong rounded-xl text-fg text-sm font-medium outline-none focus:border-accent-vivid focus:ring-2 focus:ring-accent-vivid/25 transition-colors placeholder:text-fg-subtle"
              >
                <option value="expense">Expense (-)</option>
                <option value="income">Income (+)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-fg-muted mb-1">Icon</label>
              <select
                value={newCatIcon}
                onChange={(e) => setNewCatIcon(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 bg-surface border border-line-strong rounded-xl text-fg text-sm font-medium outline-none focus:border-accent-vivid focus:ring-2 focus:ring-accent-vivid/25 transition-colors placeholder:text-fg-subtle"
              >
                {CATEGORY_ICON_NAMES.map((icon) => (
                  <option key={icon} value={icon}>
                    {icon}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Color Picker palette */}
          <div>
            <label className="block text-xs font-semibold text-fg-muted mb-1.5">Color Accent</label>
            <div className="flex flex-wrap gap-2">
              {PRESET_COLORS.map((col) => (
                <button
                  type="button"
                  key={col}
                  onClick={() => setNewCatColor(col)}
                  aria-label={`Colour ${col}`}
                  aria-pressed={newCatColor === col}
                  className={`w-8 h-8 rounded-full transition-transform ${
                    newCatColor === col ? 'ring-2 ring-offset-2 ring-offset-surface ring-accent-vivid': ''
                  }`}
                  style={{ backgroundColor: col }}
                />
              ))}
            </div>
          </div>

          <button
            type="submit"
            className="btn btn-primary"
          >
            <Plus size={14} />
            <span>Add Category</span>
          </button>
        </form>

        {/* Existing Categories List */}
        <div>
          <h4 className="text-sm font-semibold text-fg mb-2">
            Active Categories ({categories.length})
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
            {categories.map((cat) => (
              <div
                key={cat.id}
                className="p-2.5 rounded-xl border border-line flex items-center justify-between gap-2 bg-surface"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"
                    style={{ backgroundColor: `${cat.color}20`, color: cat.color }}
                  >
                    <CategoryIcon name={cat.icon} size={15} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-fg truncate">{cat.name}</p>
                    <span className="text-xs capitalize text-fg-subtle">
                      {cat.type}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setEditingCategory(cat)}
                    className="icon-btn hover:text-accent-text"
                    title="Edit category"
                  >
                    <Edit2 size={13} />
                  </button>
                  <button
                    onClick={() => handleDeleteCategory(cat)}
                    className="icon-btn hover:text-expense-text"
                    title="Delete category"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <RulesManager />

      {/* 4. Payment Methods Manager */}
      <div className="card p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-2.5 pb-3 border-b border-line">
          <CreditCard className="text-accent-text" size={18} />
          <div>
            <h3 className="text-base font-semibold text-fg">Payment Methods Management</h3>
            <p className="text-xs text-fg-subtle">Add or remove payment options like UPI, Cards, GPay, or Cash</p>
          </div>
        </div>

        {/* Add Payment Method Form */}
        <form onSubmit={handleAddPaymentMethod} className="p-4 bg-muted rounded-xl space-y-3.5 border border-line">
          <h4 className="text-sm font-semibold text-fg">
            Add New Payment Mode
          </h4>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-fg-muted mb-1">Method Name</label>
              <input
                type="text"
                placeholder="e.g. PhonePe, Google Pay, HDFC Card, Paytm"
                value={newPmLabel}
                onChange={(e) => setNewPmLabel(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 bg-surface border border-line-strong rounded-xl text-fg text-sm font-medium outline-none focus:border-accent-vivid focus:ring-2 focus:ring-accent-vivid/25 transition-colors placeholder:text-fg-subtle"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-fg-muted mb-1">Icon</label>
              <select
                value={newPmIcon}
                onChange={(e) => setNewPmIcon(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 bg-surface border border-line-strong rounded-xl text-fg text-sm font-medium outline-none focus:border-accent-vivid focus:ring-2 focus:ring-accent-vivid/25 transition-colors placeholder:text-fg-subtle"
              >
                {PAYMENT_METHOD_ICON_NAMES.map((icon) => (
                  <option key={icon} value={icon}>
                    {icon}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="submit"
            className="btn btn-primary"
          >
            <Plus size={14} />
            <span>Add Payment Method</span>
          </button>
        </form>

        {/* Active Payment Methods List */}
        <div>
          <h4 className="text-sm font-semibold text-fg mb-2">
            Active Payment Options ({paymentMethods.length})
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
            {paymentMethods.map((pm) => (
              <div
                key={pm.id}
                className="p-2.5 rounded-xl border border-line flex items-center justify-between gap-2 bg-surface hover:border-line-strong transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-7 h-7 rounded-lg bg-accent-soft text-accent-text flex items-center justify-center flex-shrink-0">
                    <CategoryIcon name={pm.icon} size={15} />
                  </div>
                  <span className="text-xs font-semibold text-fg truncate">{pm.label}</span>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setEditingPm(pm)}
                    className="icon-btn hover:text-accent-text"
                    title="Edit payment method"
                  >
                    <Edit2 size={13} />
                  </button>
                  <button
                    onClick={() => handleDeletePaymentMethod(pm)}
                    className="icon-btn hover:text-expense-text"
                    title="Delete payment method"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Edit Category Modal */}
      {editingCategory && (
        <div className="!m-0 fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 animate-scrim">
          <div className="animate-sheet bg-surface rounded-t-3xl sm:rounded-2xl border border-line shadow-overlay max-w-sm w-full p-5 sm:p-6 space-y-4 pb-safe sm:pb-6">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h3 className="text-base font-semibold text-fg">Edit Category</h3>
              <button onClick={() => setEditingCategory(null)} aria-label="Close" className="icon-btn -mr-2">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleUpdateCategory} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-fg-muted mb-1">Name</label>
                <input
                  type="text"
                  value={editingCategory.name}
                  onChange={(e) => setEditingCategory({ ...editingCategory, name: e.target.value })}
                  className="w-full min-h-[44px] px-3.5 py-2 bg-surface border border-line-strong rounded-xl text-fg text-sm font-medium outline-none focus:border-accent-vivid focus:ring-2 focus:ring-accent-vivid/25 transition-colors placeholder:text-fg-subtle"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-fg-muted mb-1">Type</label>
                <select
                  value={editingCategory.type}
                  onChange={(e) => setEditingCategory({ ...editingCategory, type: e.target.value as any })}
                  className="w-full min-h-[44px] px-3.5 py-2 bg-surface border border-line-strong rounded-xl text-fg text-sm font-medium outline-none focus:border-accent-vivid focus:ring-2 focus:ring-accent-vivid/25 transition-colors placeholder:text-fg-subtle"
                >
                  <option value="expense">Expense (-)</option>
                  <option value="income">Income (+)</option>
                  <option value="both">Both</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-fg-muted mb-1">Icon</label>
                <select
                  value={editingCategory.icon}
                  onChange={(e) => setEditingCategory({ ...editingCategory, icon: e.target.value })}
                  className="w-full min-h-[44px] px-3.5 py-2 bg-surface border border-line-strong rounded-xl text-fg text-sm font-medium outline-none focus:border-accent-vivid focus:ring-2 focus:ring-accent-vivid/25 transition-colors placeholder:text-fg-subtle"
                >
                  {CATEGORY_ICON_NAMES.map((i) => (
                    <option key={i} value={i}>{i}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-fg-muted mb-1.5">Color</label>
                <div className="flex flex-wrap gap-2">
                  {PRESET_COLORS.map((col) => (
                    <button
                      type="button"
                      key={col}
                      onClick={() => setEditingCategory({ ...editingCategory, color: col })}
                      aria-label={`Colour ${col}`}
                      aria-pressed={editingCategory.color === col}
                      className={`w-8 h-8 rounded-full ${
                        editingCategory.color === col ? 'ring-2 ring-offset-2 ring-offset-surface ring-accent-vivid': ''
                      }`}
                      style={{ backgroundColor: col }}
                    />
                  ))}
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2 border-t border-line">
                <button
                  type="button"
                  onClick={() => setEditingCategory(null)}
                  className="btn text-fg-muted hover:text-fg hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Payment Method Modal */}
      {editingPm && (
        <div className="!m-0 fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 animate-scrim">
          <div className="animate-sheet bg-surface rounded-t-3xl sm:rounded-2xl border border-line shadow-overlay max-w-sm w-full p-5 sm:p-6 space-y-4 pb-safe sm:pb-6">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <h3 className="text-base font-semibold text-fg">Edit Payment Method</h3>
              <button onClick={() => setEditingPm(null)} aria-label="Close" className="icon-btn -mr-2">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleUpdatePaymentMethod} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-fg-muted mb-1">Label</label>
                <input
                  type="text"
                  value={editingPm.label}
                  onChange={(e) => setEditingPm({ ...editingPm, label: e.target.value })}
                  className="w-full min-h-[44px] px-3.5 py-2 bg-surface border border-line-strong rounded-xl text-fg text-sm font-medium outline-none focus:border-accent-vivid focus:ring-2 focus:ring-accent-vivid/25 transition-colors placeholder:text-fg-subtle"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-fg-muted mb-1">Icon</label>
                <select
                  value={editingPm.icon}
                  onChange={(e) => setEditingPm({ ...editingPm, icon: e.target.value })}
                  className="w-full min-h-[44px] px-3.5 py-2 bg-surface border border-line-strong rounded-xl text-fg text-sm font-medium outline-none focus:border-accent-vivid focus:ring-2 focus:ring-accent-vivid/25 transition-colors placeholder:text-fg-subtle"
                >
                  {PAYMENT_METHOD_ICON_NAMES.map((i) => (
                    <option key={i} value={i}>{i}</option>
                  ))}
                </select>
              </div>

              <div className="pt-2 flex justify-end gap-2 border-t border-line">
                <button
                  type="button"
                  onClick={() => setEditingPm(null)}
                  className="btn text-fg-muted hover:text-fg hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                >
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 5. Google Sheets Cloud Backup */}
      <div className="card p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-line">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-income-soft text-income-text">
              <FileSpreadsheet size={18} />
            </div>
            <div>
              <h3 className="text-base font-semibold text-fg">Google Sheets Auto-Backup</h3>
              <p className="text-xs text-fg-subtle">Hybrid local-first cloud backup directly into your Google Drive</p>
            </div>
          </div>

          {user && (
            <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-income-soft text-income-text border border-income-line">
              <Check size={12} />
              Connected
            </span>
          )}
        </div>

        {user ? (
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl bg-muted border border-line">
              <div className="flex items-center gap-3">
                {user.picture && !avatarError ? (
                  <img
                    src={user.picture}
                    alt={user.name}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarError(true)}
                    className="w-10 h-10 rounded-full object-cover"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-accent text-white font-semibold flex items-center justify-center">
                    {user.name.charAt(0).toUpperCase()}
                  </div>
                )}
                <div>
                  <p className="text-xs font-semibold text-fg">{user.name}</p>
                  <p className="text-xs text-fg-subtle">{user.email}</p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {syncInfo.spreadsheetUrl && (
                  <a
                    href={syncInfo.spreadsheetUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-surface hover:bg-muted border border-line rounded-xl text-xs font-semibold text-income-text transition-colors"
                  >
                    <ExternalLink size={13} />
                    <span>Open Sheet</span>
                  </a>
                )}
                <button
                  onClick={logout}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-expense-soft hover:bg-expense-line/60 border border-expense-line rounded-xl text-xs font-semibold text-expense-text transition-colors"
                >
                  <LogOut size={13} />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs text-fg-muted pt-1">
              <span>Last Auto-Synced: <strong className="text-fg">{syncInfo.lastSyncedAt ? new Date(syncInfo.lastSyncedAt).toLocaleString() : 'Pending'}</strong></span>
              {isTokenExpired && (
                <button onClick={reconnectSync} className="text-warn-text font-semibold hover:underline">
                  Session expired — click to reconnect
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-muted border border-line">
            <div>
              <p className="text-xs font-semibold text-fg">Currently in Offline Mode</p>
              <p className="text-xs text-fg-subtle">Sign in to automatically sync your transactions and budgets to your private Google Drive.</p>
            </div>
            <button
              onClick={loginWithGoogle}
              className="btn btn-primary"
            >
              <span>Connect Google Drive</span>
            </button>
          </div>
        )}
      </div>

      {/* 6. Data Backup, Restore & Danger Zone */}
      <div className="card p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2.5 pb-3 border-b border-line">
          <Database className="text-accent-text" size={18} />
          <div>
            <h3 className="text-base font-semibold text-fg">Data Storage & Backup</h3>
            <p className="text-xs text-fg-subtle">Your data is stored in this browser's database (IndexedDB)</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            onClick={exportCSV}
            className="p-4 border border-line rounded-2xl bg-surface hover:bg-muted hover:border-line-strong flex flex-col items-center justify-center text-center gap-1.5 transition-colors"
          >
            <Download size={18} className="text-fg-muted" />
            <span className="text-xs font-semibold text-fg">Export CSV</span>
            <span className="text-xs text-fg-subtle">Transactions spreadsheet</span>
          </button>

          <button
            onClick={exportJSON}
            className="p-4 border border-line rounded-2xl bg-surface hover:bg-muted hover:border-line-strong flex flex-col items-center justify-center text-center gap-1.5 transition-colors"
          >
            <Download size={18} className="text-fg-muted" />
            <span className="text-xs font-semibold text-fg">Backup All (JSON)</span>
            <span className="text-xs text-fg-subtle">Full data snapshot</span>
          </button>

          <button
            onClick={() => fileInputRef.current?.click()}
            className="p-4 border border-line rounded-2xl bg-surface hover:bg-muted hover:border-line-strong flex flex-col items-center justify-center text-center gap-1.5 transition-colors"
          >
            <Upload size={18} className="text-accent-text" />
            <span className="text-xs font-semibold text-fg">Restore from JSON</span>
            <span className="text-xs text-fg-subtle">Import backup file</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json"
            onChange={handleFileUpload}
            className="hidden"
          />
        </div>

      </div>

      {/* Actions that erase data, kept apart from everything else */}
      <div className="bg-surface p-5 sm:p-6 rounded-2xl border border-expense-line space-y-5">
        <h3 className="text-base font-semibold text-fg">Erase data</h3>
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-semibold text-expense-text">Clear All Transactions</h4>
            <p className="text-xs text-fg-muted">
              Delete all transactions, budgets, savings goals and recurring items, here and in your Google Sheet. Accounts and categories are kept, and every account balance is reset to 0.
            </p>
          </div>
          <button
            onClick={() => {
              if (confirm('Are you sure you want to delete ALL transactions, budgets, savings goals and recurring items, and reset every account balance to 0? This cannot be undone.')) {
                clearData();
                showNotification('All transactions cleared and account balances reset.');
              }
            }}
            className="btn flex-shrink-0 border border-expense-line text-expense-text hover:bg-expense-soft"
          >
            <Trash2 size={14} />
            <span>Wipe Data</span>
          </button>
        </div>

        <DisconnectSection />
      </div>

      <LegalLinks className="justify-center text-fg-subtle" />
    </div>
  );
};

