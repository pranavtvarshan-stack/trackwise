import {
  Activity,
  ArrowLeftRight,
  Banknote,
  BookOpen,
  Briefcase,
  Building2,
  Camera,
  Car,
  Coffee,
  Coins,
  CreditCard,
  Film,
  Fuel,
  Gift,
  Heart,
  HelpCircle,
  Home,
  Landmark,
  Laptop,
  LucideIcon,
  Music,
  Plane,
  Shirt,
  Scale,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Smile,
  Tag,
  Target,
  TrendingUp,
  Utensils,
  Wallet,
  Wifi,
  Wrench,
  Zap,
} from 'lucide-react';

/**
 * Every icon that saved data can refer to by name. Icons are listed one by one so the
 * build includes only these; importing all of lucide-react added about 750 kB.
 */
const ICONS = new Map<string, LucideIcon>(Object.entries({
  Activity, ArrowLeftRight, Banknote, BookOpen, Briefcase, Building2, Camera, Car, Coffee, Coins,
  CreditCard, Film, Fuel, Gift, Heart, HelpCircle, Home, Landmark, Laptop, Music, Plane, Scale, Shirt,
  ShoppingBag, ShoppingCart, Smartphone, Smile, Tag, Target, TrendingUp, Utensils, Wallet, Wifi, Zap,
  Tool: Wrench, // the name offered in Settings
}));

export const getIcon = (name: string): LucideIcon => ICONS.get(name) ?? Tag;

/** Choices offered in Settings. */
export const CATEGORY_ICON_NAMES = [
  'Utensils', 'ShoppingCart', 'Home', 'Car', 'Zap', 'Film', 'ShoppingBag',
  'Activity', 'Plane', 'BookOpen', 'Smile', 'Briefcase', 'Laptop',
  'TrendingUp', 'Gift', 'Coffee', 'Heart', 'Music', 'Camera', 'Wifi',
  'Fuel', 'Shirt', 'Smartphone', 'Tool',
];

export const PAYMENT_METHOD_ICON_NAMES = [
  'Smartphone', 'CreditCard', 'Building2', 'Banknote', 'Wallet', 'Coins', 'Tag', 'HelpCircle',
];
