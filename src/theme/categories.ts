import {
  Utensils,
  ShoppingBag,
  ShoppingCart,
  Car,
  CarFront,
  Zap,
  Wallet,
  Briefcase,
  BriefcaseBusiness,
  Film,
  HeartPulse,
  GraduationCap,
  Home,
  Fuel,
  Package,
  Tag,
  Landmark,
  Plane,
  Gift,
  Percent,
  Undo2,
  Coins,
  HandCoins,
  Coffee,
  Pizza,
  Beer,
  Wine,
  IceCreamCone,
  Dumbbell,
  PawPrint,
  Baby,
  Shirt,
  Smartphone,
  Wifi,
  Droplets,
  Flame,
  Bus,
  TrainFront,
  Bike,
  Hotel,
  Gamepad2,
  Music,
  Tv,
  BookOpen,
  Pill,
  Stethoscope,
  Scissors,
  Sparkles,
  Gem,
  Wrench,
  Hammer,
  PiggyBank,
  TrendingUp,
  Banknote,
  Receipt,
  ShieldCheck,
  HeartHandshake,
  Building2,
  Laptop,
  PartyPopper,
  Cigarette,
  CircleParking,
  School,
  CreditCard,
  Repeat,
  Sprout,
  Ticket,
  Palette,
  Camera,
  Headphones,
  Store,
  Truck,
  type LucideIcon,
} from 'lucide-react-native';

type CategoryStyle = { color: string; icon: LucideIcon };

/** Exact category names (lower-case). One consistent color + icon per category, used by every screen. */
const KNOWN: Record<string, CategoryStyle> = {
  // Built-in expense categories
  food: { color: '#F97316', icon: Utensils },
  shopping: { color: '#EC4899', icon: ShoppingBag },
  travel: { color: '#3B82F6', icon: Car },
  utilities: { color: '#EAB308', icon: Zap },
  others: { color: '#8B93A7', icon: Wallet },

  // Built-in income categories
  income: { color: '#22C55E', icon: HandCoins },
  salary: { color: '#10B981', icon: Briefcase },
  interest: { color: '#0EA5E9', icon: Percent },
  refunds: { color: '#8B5CF6', icon: Undo2 },
  cashback: { color: '#F59E0B', icon: Coins },

  // Common names (exact)
  emi: { color: '#6366F1', icon: Landmark },
  rent: { color: '#A855F7', icon: Home },
  bills: { color: '#EAB308', icon: Receipt },
  fuel: { color: '#F59E0B', icon: Fuel },
  gifts: { color: '#F43F5E', icon: Gift },
  flights: { color: '#06B6D4', icon: Plane },
  charges: { color: '#64748B', icon: Landmark },
  delivery: { color: '#14B8A6', icon: Package },
};

/**
 * Custom categories: the first group whose keyword starts any word of the name wins
 * ("Pet care" → pet, "Gym membership" → gym, "Groceries" → grocer).
 * Order matters — more specific groups come first.
 */
const KEYWORDS: [string[], CategoryStyle][] = [
  // Specific phrases that would otherwise hit a broader group below
  [['credit card', 'card payment', 'card bill'], { color: '#4F46E5', icon: CreditCard }],
  [['rental', 'property'], { color: '#7C3AED', icon: Building2 }],
  [['school', 'tuition', 'college', 'fees'], { color: '#0284C7', icon: School }],

  // Food & drink
  [['grocer', 'supermarket', 'vegetable', 'fruit', 'kirana', 'mart', 'essentials'], { color: '#84CC16', icon: ShoppingCart }],
  [['coffee', 'cafe', 'tea', 'starbucks', 'chai'], { color: '#A16207', icon: Coffee }],
  [['pizza', 'fast food', 'junk', 'snack', 'burger'], { color: '#EA580C', icon: Pizza }],
  [['beer', 'bar', 'pub', 'drink', 'alcohol', 'liquor'], { color: '#D97706', icon: Beer }],
  [['wine'], { color: '#BE123C', icon: Wine }],
  [['dessert', 'sweet', 'ice', 'bakery', 'cake'], { color: '#F472B6', icon: IceCreamCone }],
  [['food', 'dining', 'restaurant', 'meal', 'lunch', 'dinner', 'breakfast', 'eat', 'swiggy', 'zomato'], { color: '#F97316', icon: Utensils }],

  // Transport
  [['fuel', 'petrol', 'diesel', 'gas station', 'cng', 'ev charging'], { color: '#F59E0B', icon: Fuel }],
  [['parking', 'toll', 'fastag'], { color: '#64748B', icon: CircleParking }],
  [['bus'], { color: '#2563EB', icon: Bus }],
  [['train', 'metro', 'railway', 'irctc'], { color: '#1D4ED8', icon: TrainFront }],
  [['bike', 'cycle', 'scooter'], { color: '#0891B2', icon: Bike }],
  [['flight', 'airline', 'air'], { color: '#06B6D4', icon: Plane }],
  [['hotel', 'stay', 'airbnb', 'resort'], { color: '#7C3AED', icon: Hotel }],
  [['car', 'vehicle', 'maintenance'], { color: '#3B82F6', icon: CarFront }],
  [['travel', 'transport', 'commute', 'cab', 'taxi', 'uber', 'ola', 'trip', 'vacation', 'holiday'], { color: '#3B82F6', icon: Car }],

  // Home & bills
  [['rent', 'house', 'home', 'housing', 'maid', 'society'], { color: '#A855F7', icon: Home }],
  [['electric', 'power'], { color: '#EAB308', icon: Zap }],
  [['water'], { color: '#0EA5E9', icon: Droplets }],
  [['gas', 'lpg', 'cylinder'], { color: '#EF4444', icon: Flame }],
  [['internet', 'wifi', 'broadband'], { color: '#6366F1', icon: Wifi }],
  [['mobile', 'phone', 'recharge', 'prepaid', 'postpaid'], { color: '#14B8A6', icon: Smartphone }],
  [['repair', 'plumb', 'electrician'], { color: '#78716C', icon: Wrench }],
  [['furniture', 'renovation', 'hardware', 'tools'], { color: '#92400E', icon: Hammer }],
  [['bill', 'utilit'], { color: '#EAB308', icon: Receipt }],

  // Entertainment & subscriptions
  [['subscription', 'ott', 'netflix', 'prime', 'hotstar', 'streaming'], { color: '#DC2626', icon: Tv }],
  [['music', 'spotify'], { color: '#22C55E', icon: Music }],
  [['game', 'gaming'], { color: '#7C3AED', icon: Gamepad2 }],
  [['movie', 'cinema', 'film', 'entertain'], { color: '#8B5CF6', icon: Film }],
  [['event', 'concert', 'ticket', 'show'], { color: '#DB2777', icon: Ticket }],
  [['party', 'celebrat', 'festival', 'wedding'], { color: '#F43F5E', icon: PartyPopper }],
  [['gadget', 'electronic', 'headphone', 'audio'], { color: '#475569', icon: Headphones }],
  [['photo', 'camera'], { color: '#334155', icon: Camera }],
  [['hobby', 'hobbies', 'art', 'craft'], { color: '#E11D48', icon: Palette }],

  // Health & personal
  [['medicine', 'pharma', 'medical store', 'chemist', 'pill'], { color: '#F43F5E', icon: Pill }],
  [['doctor', 'hospital', 'clinic', 'dental'], { color: '#EF4444', icon: Stethoscope }],
  [['health', 'medical'], { color: '#EF4444', icon: HeartPulse }],
  [['gym', 'fitness', 'sport', 'yoga', 'workout'], { color: '#16A34A', icon: Dumbbell }],
  [['salon', 'haircut', 'barber', 'grooming', 'spa'], { color: '#C026D3', icon: Scissors }],
  [['beauty', 'cosmetic', 'skincare', 'makeup', 'personal care'], { color: '#EC4899', icon: Sparkles }],
  [['cloth', 'apparel', 'fashion', 'shoe', 'dress'], { color: '#DB2777', icon: Shirt }],
  [['jewel', 'gold', 'silver'], { color: '#CA8A04', icon: Gem }],
  [['pet', 'dog', 'cat', 'vet'], { color: '#B45309', icon: PawPrint }],
  [['baby', 'kid', 'kids', 'child', 'toy', 'toys'], { color: '#FB7185', icon: Baby }],
  [['smoke', 'cigarette', 'tobacco'], { color: '#57534E', icon: Cigarette }],

  // Education & work
  [['book', 'stationery', 'magazine'], { color: '#0369A1', icon: BookOpen }],
  [['education', 'course', 'learning', 'exam'], { color: '#0EA5E9', icon: GraduationCap }],
  [['software', 'laptop', 'computer', 'tech'], { color: '#475569', icon: Laptop }],
  [['office', 'work', 'business'], { color: '#0F766E', icon: BriefcaseBusiness }],

  // Money
  [['emi', 'loan', 'mortgage'], { color: '#6366F1', icon: Landmark }],
  [['insurance', 'policy', 'premium', 'lic'], { color: '#0D9488', icon: ShieldCheck }],
  [['invest', 'mutual', 'sip', 'stock', 'share', 'trading', 'dividend', 'return'], { color: '#059669', icon: TrendingUp }],
  [['saving', 'deposit', 'fd', 'rd'], { color: '#DB2777', icon: PiggyBank }],
  [['tax', 'gst', 'fine', 'fee', 'charge', 'penalty'], { color: '#64748B', icon: Landmark }],
  [['transfer', 'self', 'repay'], { color: '#64748B', icon: Repeat }],
  [['cashback', 'cash back'], { color: '#F59E0B', icon: Coins }],
  [['cash', 'atm', 'withdraw'], { color: '#16A34A', icon: Banknote }],
  [['donat', 'charity', 'temple', 'church', 'mosque', 'religious'], { color: '#E11D48', icon: HeartHandshake }],
  [['gift'], { color: '#F43F5E', icon: Gift }],

  // Income sources
  [['salary', 'payroll', 'wage', 'stipend', 'pension'], { color: '#10B981', icon: Briefcase }],
  [['freelance', 'consult', 'side', 'gig'], { color: '#0D9488', icon: Laptop }],
  [['bonus', 'incentive', 'reward', 'commission'], { color: '#F59E0B', icon: Sparkles }],
  [['interest'], { color: '#0EA5E9', icon: Percent }],
  [['refund', 'reversal', 'reimburse'], { color: '#8B5CF6', icon: Undo2 }],
  [['farm', 'agri', 'garden', 'plant'], { color: '#65A30D', icon: Sprout }],
  [['income', 'earning', 'received'], { color: '#22C55E', icon: HandCoins }],

  // Shopping (broad, so near the end)
  [['online', 'amazon', 'flipkart', 'myntra', 'order'], { color: '#F97316', icon: Package }],
  [['delivery', 'courier', 'shipping', 'moving'], { color: '#14B8A6', icon: Truck }],
  [['store', 'shop', 'market', 'mall'], { color: '#EC4899', icon: Store }],
];

const FALLBACK_COLORS = ['#14B8A6', '#6366F1', '#F43F5E', '#84CC16', '#06B6D4', '#D946EF', '#F59E0B', '#22C55E'];

/** Stable hash so a custom category always gets the same fallback color. */
const hash = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
};

const normalize = (category: string) => (category || '').trim().toLowerCase();

/** Does the category name contain this keyword (multi-word phrase, or a word starting with it)? */
const matchesKeyword = (name: string, words: string[], keyword: string) => {
  if (keyword.includes(' ')) return name.includes(keyword);
  // Very short keywords ("ice", "fd", "sip") must be a whole word; longer ones may be a prefix ("grocer" → groceries)
  return words.some(w => (keyword.length <= 3 ? w === keyword : w.startsWith(keyword)));
};

const styleCache = new Map<string, CategoryStyle | null>();

/** Built-in style for a category name: exact match first, then keywords. null = unknown. */
function lookupStyle(category: string): CategoryStyle | null {
  const name = normalize(category);
  const cached = styleCache.get(name);
  if (cached !== undefined) return cached;

  let found: CategoryStyle | null = KNOWN[name] ?? null;
  if (!found && name) {
    const words = name.split(/[^a-z0-9]+/).filter(Boolean);
    for (const [keywords, style] of KEYWORDS) {
      if (keywords.some(k => matchesKeyword(name, words, k))) {
        found = style;
        break;
      }
    }
  }
  styleCache.set(name, found);
  return found;
}

export function getCategoryColor(category: string): string {
  return lookupStyle(category)?.color ?? FALLBACK_COLORS[hash(normalize(category)) % FALLBACK_COLORS.length];
}

export function getCategoryIcon(category: string): LucideIcon {
  return lookupStyle(category)?.icon ?? Tag;
}

/** Append an alpha channel to a #RRGGBB color: withAlpha('#F97316', 0.15) */
export function withAlpha(hex: string, alpha: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  const a = Math.round(Math.max(0, Math.min(1, alpha)) * 255)
    .toString(16)
    .padStart(2, '0');
  return hex + a;
}
