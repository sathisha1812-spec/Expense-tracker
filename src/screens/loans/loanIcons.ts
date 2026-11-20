import { Car, Gem, GraduationCap, Home, Landmark, Smartphone, User, type LucideIcon } from 'lucide-react-native';
import { LoanType } from '../../types';

/** Icon per loan type, shared by every loan screen. */
export const LOAN_TYPE_ICON: Record<LoanType, LucideIcon> = {
  home: Home,
  vehicle: Car,
  personal: User,
  emi: Smartphone,
  education: GraduationCap,
  gold: Gem,
  other: Landmark,
};

export const loanTypeIcon = (type: LoanType): LucideIcon => LOAN_TYPE_ICON[type] ?? Landmark;
