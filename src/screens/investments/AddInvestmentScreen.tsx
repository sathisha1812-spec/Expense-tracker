import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Check, ChevronLeft, CreditCard, Link2, Search, X } from 'lucide-react-native';
import { NewInvestment, useInvestments } from '../../context/InvestmentContext';
import { useExpenses } from '../../context/ExpenseContext';
import { FdCompounding, GoldPurity, InvestmentTxn, InvestmentType } from '../../types';
import { useStyles, useTheme } from '../../theme/ThemeContext';
import { Theme } from '../../theme/palette';
import { Card, Chip, GradientButton, IconButton, SectionLabel } from '../../theme/components';
import {
  COMPOUNDING_LABEL,
  DEFAULT_EPF_RATE,
  fdValueAfter,
  INVESTMENT_TYPE_LABEL,
  INVESTMENT_TYPES,
} from '../../utils/investMath';
import { SchemeNav, searchSchemes } from '../../utils/navService';
import { latestStockQuotes, releaseStockList, searchStocks, StockInfo } from '../../utils/stockService';
import { daysBetween, formatDmyInput, fmtFull, inr, isPos, parseDmy, parseNum, price as fmtPrice, toDmy } from '../../utils/format';
import { INVESTMENT_TYPE_ICON, Toggle } from './investUi';

interface Props {
  investmentId?: string | null;
  /** Pre-select an asset class for a new holding */
  initialType?: InvestmentType;
  onBack: () => void;
  onSaved: (id: string) => void;
}

type Opening = Omit<InvestmentTxn, 'id' | 'investmentId'>;

const COMPOUNDINGS: FdCompounding[] = ['quarterly', 'monthly', 'half_yearly', 'yearly', 'simple'];
const PURITIES: GoldPurity[] = ['24K', '22K', '18K'];

export default function AddInvestmentScreen({ investmentId, initialType, onBack, onSaved }: Props) {
  const t = useTheme();
  const styles = useStyles(makeStyles);
  const { getInvestment, addInvestment, updateInvestment } = useInvestments();
  const { accounts } = useExpenses();
  const existing = investmentId ? getInvestment(investmentId) : undefined;
  const isEdit = !!investmentId;

  const [type, setType] = useState<InvestmentType>(existing?.type ?? initialType ?? 'mf');
  const [name, setName] = useState(existing?.name ?? '');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [accountId, setAccountId] = useState<string | null>(existing?.accountId ?? existing?.sip?.accountId ?? null);

  // MF
  const [scheme, setScheme] = useState<SchemeNav | null>(
    existing?.schemeCode
      ? {
          code: existing.schemeCode,
          name: existing.name,
          fundHouse: existing.fundHouse ?? '',
          nav: existing.price ?? 0,
          date: existing.priceDate ?? '',
        }
      : null
  );
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SchemeNav[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [sipOn, setSipOn] = useState(existing?.sip?.active ?? false);
  const [sipAmount, setSipAmount] = useState(existing?.sip ? String(existing.sip.amount) : '');
  const [sipDay, setSipDay] = useState(existing?.sip ? String(existing.sip.day) : '5');
  const [sipSms, setSipSms] = useState(existing?.sip?.autoTrackSms ?? true);
  const [sipExclude, setSipExclude] = useState(existing?.sip?.excludeFromSpends ?? true);

  // MF / stock / gold opening position
  const [units, setUnits] = useState('');
  const [invested, setInvested] = useState('');
  const [buyDate, setBuyDate] = useState('');

  // Stock / gold price
  const [symbol, setSymbol] = useState(existing?.symbol ?? '');
  const [exchange, setExchange] = useState<'NSE' | 'BSE'>(existing?.exchange ?? 'NSE');
  const [curPrice, setCurPrice] = useState(existing?.price && existing.type !== 'mf' ? String(existing.price) : '');
  const [isin, setIsin] = useState(existing?.isin);
  const [bseCode, setBseCode] = useState(existing?.bseCode);
  const [autoPrice, setAutoPrice] = useState(existing?.autoPrice ?? true);
  const [stockQuery, setStockQuery] = useState('');
  const [stockResults, setStockResults] = useState<StockInfo[]>([]);
  const [stockSearching, setStockSearching] = useState(false);
  const [stockError, setStockError] = useState<string | null>(null);
  const [stockPicked, setStockPicked] = useState(!!existing?.symbol || !!existing?.bseCode);
  const [quoting, setQuoting] = useState(false);
  const [priceFromExchange, setPriceFromExchange] = useState<{ price: number; date: string; source: string; prevClose?: number } | null>(null);
  const [purity, setPurity] = useState<GoldPurity>(existing?.purity ?? '24K');

  // FD
  const [bank, setBank] = useState(existing?.bank ?? '');
  const [principal, setPrincipal] = useState(existing?.principal ? String(existing.principal) : '');
  const [rate, setRate] = useState(
    existing?.annualRate !== undefined ? String(existing.annualRate) : type === 'epf' ? String(DEFAULT_EPF_RATE) : ''
  );
  const [startText, setStartText] = useState(existing?.startDate ? toDmy(existing.startDate) : '');
  const [maturityText, setMaturityText] = useState(existing?.maturityDate ? toDmy(existing.maturityDate) : '');
  const [compounding, setCompounding] = useState<FdCompounding>(existing?.compounding ?? 'quarterly');

  // EPF
  const [epfBalance, setEpfBalance] = useState('');
  const [epfMonthly, setEpfMonthly] = useState(existing?.monthlyContribution ? String(existing.monthlyContribution) : '');
  const [epfAuto, setEpfAuto] = useState(existing?.autoContribute ?? true);

  const [saving, setSaving] = useState(false);

  // Default rate when switching to EPF
  const pickType = (k: InvestmentType) => {
    setType(k);
    if (k === 'epf' && !rate) setRate(String(DEFAULT_EPF_RATE));
    if (k === 'epf' && !name) setName('EPF');
    if (k === 'gold' && !name) setName('Physical Gold');
  };

  // ───── Stock search (debounced) ─────
  const stockSeq = useRef(0);
  useEffect(() => {
    if (type !== 'stock' || stockPicked) return;
    const q = stockQuery.trim();
    if (q.length < 2) {
      setStockResults([]);
      setStockError(null);
      return;
    }
    const seq = ++stockSeq.current;
    const timer = setTimeout(async () => {
      setStockSearching(true);
      try {
        const r = await searchStocks(q);
        if (seq !== stockSeq.current) return;
        setStockResults(r);
        setStockError(r.length ? null : 'No matching company. Try the NSE symbol, e.g. "RELIANCE".');
      } catch {
        if (seq === stockSeq.current)
          setStockError("Couldn't load the stock list from NSE/BSE. Enter the details by hand below.");
      } finally {
        if (seq === stockSeq.current) setStockSearching(false);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [stockQuery, type, stockPicked]);

  // The company list is only needed on this screen
  useEffect(() => () => releaseStockList(), []);

  const pickStock = async (st: StockInfo) => {
    setStockPicked(true);
    setStockResults([]);
    setStockQuery('');
    setName(st.name);
    setSymbol(st.symbol);
    setExchange(st.exchange);
    setIsin(st.isin);
    setBseCode(st.bseCode);
    // Fill in the latest close
    setQuoting(true);
    try {
      const { quotes } = await latestStockQuotes([{ id: 'x', symbol: st.symbol, exchange: st.exchange, isin: st.isin, bseCode: st.bseCode }]);
      const q = quotes.get('x');
      if (q) {
        setCurPrice(String(q.close));
        setPriceFromExchange({ price: q.close, date: q.date, source: q.source.toUpperCase(), prevClose: q.prevClose });
      }
    } catch {
      /* user can type the price */
    } finally {
      setQuoting(false);
    }
  };

  const clearStock = () => {
    setStockPicked(false);
    setSymbol('');
    setIsin(undefined);
    setBseCode(undefined);
    setPriceFromExchange(null);
  };

  // ───── MF scheme search (debounced) ─────
  const searchSeq = useRef(0);
  useEffect(() => {
    if (type !== 'mf' || scheme) return;
    const q = query.trim();
    if (q.length < 3) {
      setResults([]);
      setSearchError(null);
      return;
    }
    const seq = ++searchSeq.current;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const r = await searchSchemes(q);
        if (seq !== searchSeq.current) return;
        setResults(r);
        setSearchError(r.length ? null : 'No matching fund. Try fewer words, e.g. "parag flexi".');
      } catch {
        if (seq === searchSeq.current) setSearchError('Could not load the AMFI fund list. Check your internet connection.');
      } finally {
        if (seq === searchSeq.current) setSearching(false);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [query, type, scheme]);

  const pickScheme = (s: SchemeNav) => {
    setScheme(s);
    setName(s.name);
    setResults([]);
    setQuery('');
  };

  // ───── Live preview ─────
  const unitsNum = parseNum(units);
  const investedNum = parseNum(invested);
  const priceNum = type === 'mf' ? scheme?.nav ?? NaN : parseNum(curPrice);
  const preview = useMemo(() => {
    if (type === 'fd') {
      const p = parseNum(principal);
      const r = parseNum(rate);
      const s = parseDmy(startText);
      const m = parseDmy(maturityText);
      if (!isPos(p) || !Number.isFinite(r) || !s || !m || m <= s) return null;
      const term = daysBetween(s, m);
      const now = Math.max(0, Math.min(daysBetween(s, new Date()), term));
      return {
        a: { k: 'Maturity value', v: inr(fdValueAfter(p, r, term, compounding)) },
        b: { k: 'Value today', v: inr(fdValueAfter(p, r, now, compounding)) },
        c: `${term} days · interest ${inr(fdValueAfter(p, r, term, compounding) - p)}`,
      };
    }
    if (type === 'epf') return null;
    if (!isPos(unitsNum) || !isPos(investedNum)) return null;
    const avg = investedNum / unitsNum;
    const cur = isPos(priceNum) ? unitsNum * priceNum : NaN;
    return {
      a: { k: 'Average cost', v: fmtPrice(avg) + (type === 'gold' ? '/g' : '') },
      b: { k: 'Value today', v: Number.isFinite(cur) ? inr(cur) : '—' },
      c: Number.isFinite(cur)
        ? `${cur >= investedNum ? 'Gain' : 'Loss'} ${inr(Math.abs(cur - investedNum))} (${(((cur - investedNum) / investedNum) * 100).toFixed(1)}%)`
        : 'Enter the current price to see gain / loss',
    };
  }, [type, principal, rate, startText, maturityText, compounding, unitsNum, investedNum, priceNum]);

  // ───── Save ─────
  const save = async () => {
    if (saving) return;
    const nowIso = new Date().toISOString();
    const trimmed = name.trim();
    const data: NewInvestment = { type, name: trimmed, notes: notes.trim() || undefined, accountId: accountId ?? undefined };
    const opening: Opening[] = [];
    const openDate = parseDmy(buyDate);
    if (buyDate.trim() && !openDate) return Alert.alert('Check the date', 'Enter the purchase date as DD-MM-YYYY.');
    if (openDate && openDate > new Date()) return Alert.alert('Check the date', "The purchase date can't be in the future.");

    const needOpening = !isEdit && (type === 'mf' || type === 'stock' || type === 'gold');
    if (needOpening) {
      if (!isPos(unitsNum)) return Alert.alert('Check the quantity', `Enter the ${type === 'gold' ? 'grams' : type === 'stock' ? 'number of shares' : 'units'} you hold.`);
      if (!isPos(investedNum)) return Alert.alert('Check the amount', 'Enter the total amount you invested.');
      opening.push({
        date: (openDate ?? new Date()).toISOString(),
        kind: 'buy',
        amount: investedNum,
        units: unitsNum,
        price: investedNum / unitsNum,
        source: 'opening',
      });
    }

    switch (type) {
      case 'mf': {
        if (!scheme) return Alert.alert('Pick a fund', 'Search and pick your mutual fund so its NAV can update automatically.');
        data.schemeCode = scheme.code;
        data.fundHouse = scheme.fundHouse;
        data.name = trimmed || scheme.name;
        if (!isEdit || existing?.schemeCode !== scheme.code) {
          data.price = scheme.nav;
          data.priceDate = scheme.date || nowIso;
          data.priceSource = 'amfi';
        }
        if (sipOn) {
          const amt = parseNum(sipAmount);
          const day = Number(sipDay);
          if (!isPos(amt)) return Alert.alert('Check the SIP amount', 'Enter the monthly SIP amount.');
          if (!Number.isInteger(day) || day < 1 || day > 28) return Alert.alert('Check the SIP date', 'Enter the SIP day of the month (1–28).');
          data.sip = { amount: amt, day, active: true, autoTrackSms: sipSms, excludeFromSpends: sipExclude, accountId: accountId ?? undefined };
        } else if (existing?.sip) {
          data.sip = { ...existing.sip, active: false };
        } else {
          data.sip = undefined;
        }
        break;
      }
      case 'stock':
      case 'gold': {
        if (!trimmed) return Alert.alert('Name needed', type === 'stock' ? 'Enter the company name, e.g. "Reliance Industries".' : 'Give it a name, e.g. "Gold coins".');
        let p = parseNum(curPrice);
        // Gold saved without a rate: the price below is only a placeholder, not a real "today" quote
        const placeholderRate = type === 'gold' && !isPos(p) && !curPrice.trim() && !(isEdit && isPos(existing?.price ?? NaN));
        if (type === 'gold') {
          // Optional. 22K gets the automatic rate; otherwise fall back to what you paid per gram so the
          // holding never shows ₹0. Edit the rate from the holding page any time.
          if (!isPos(p) && curPrice.trim()) return Alert.alert('Check the rate', 'Enter a rate per gram greater than zero, or leave it empty.');
          if (!isPos(p)) {
            if (isEdit && isPos(existing?.price ?? NaN)) p = existing!.price!;
            else if (isPos(unitsNum) && isPos(investedNum)) p = investedNum / unitsNum;
          }
        } else if (!isPos(p)) {
          return Alert.alert('Check the price', 'Enter the current share price.');
        }
        const fromExchange = type === 'stock' && priceFromExchange && Math.abs(priceFromExchange.price - p) < 1e-9;
        if (!isEdit || p !== existing?.price) {
          data.price = p;
          // No date for a placeholder rate: a 22K holding then fetches the live rate straight away
          data.priceDate = placeholderRate ? undefined : fromExchange ? priceFromExchange!.date : nowIso;
          data.priceSource = fromExchange ? (priceFromExchange!.source.toLowerCase() as any) : 'manual';
          if (fromExchange && priceFromExchange!.prevClose) data.prevClose = priceFromExchange!.prevClose;
        }
        if (type === 'stock') {
          data.symbol = symbol.trim().toUpperCase() || undefined;
          data.exchange = exchange;
          data.isin = isin;
          data.bseCode = bseCode;
          data.autoPrice = autoPrice && !!(data.symbol || bseCode);
        } else data.purity = purity;
        break;
      }
      case 'fd': {
        const p = parseNum(principal);
        const r = parseNum(rate);
        const s = parseDmy(startText);
        const m = parseDmy(maturityText);
        if (!isPos(p)) return Alert.alert('Check the amount', 'Enter the deposit amount.');
        if (!Number.isFinite(r) || r < 0 || r > 20) return Alert.alert('Check the rate', 'Enter the interest rate between 0 and 20% p.a.');
        if (!s) return Alert.alert('Check the start date', 'Enter the start date as DD-MM-YYYY.');
        if (!m || m <= s) return Alert.alert('Check the maturity date', 'Enter a maturity date after the start date.');
        Object.assign(data, {
          name: trimmed || `${bank.trim() || 'Bank'} FD`,
          bank: bank.trim() || undefined,
          principal: p,
          annualRate: r,
          startDate: s.toISOString(),
          maturityDate: m.toISOString(),
          compounding,
        });
        break;
      }
      case 'epf': {
        const r = parseNum(rate);
        const monthly = epfMonthly.trim() ? parseNum(epfMonthly) : 0;
        if (!Number.isFinite(r) || r < 0 || r > 15) return Alert.alert('Check the rate', 'Enter the EPF interest rate (8.25% for FY 2024-25).');
        if (epfMonthly.trim() && !isPos(monthly)) return Alert.alert('Check the contribution', 'Enter the monthly employee + employer contribution, or leave it empty.');
        const asOf = parseDmy(startText) ?? new Date();
        Object.assign(data, {
          name: trimmed || 'EPF',
          annualRate: r,
          monthlyContribution: monthly || undefined,
          autoContribute: epfAuto && monthly > 0,
          startDate: asOf.toISOString(),
        });
        if (!isEdit) {
          const bal = parseNum(epfBalance);
          if (!isPos(bal)) return Alert.alert('Check the balance', 'Enter the EPF balance from your passbook.');
          opening.push({ date: asOf.toISOString(), kind: 'contribution', amount: bal, source: 'opening', note: 'Passbook balance' });
          // Auto contributions start from the month after the balance date
          data.autoContributedTill = asOf.toISOString();
        } else if (existing && !existing.autoContribute && data.autoContribute) {
          // Turning auto-add on later: only add months from now on
          data.autoContributedTill = nowIso;
        }
        break;
      }
    }

    setSaving(true);
    try {
      if (isEdit && investmentId) {
        await updateInvestment(investmentId, data);
        onSaved(investmentId);
      } else {
        const inv = await addInvestment(data, opening);
        onSaved(inv.id);
      }
    } catch {
      setSaving(false);
      Alert.alert('Could not save', 'Something went wrong while saving. Please try again.');
    }
  };

  // ───── Render helpers ─────
  const field = (
    label: string,
    value: string,
    onChange: (v: string) => void,
    opts: { placeholder?: string; numeric?: boolean; prefix?: string; suffix?: string; style?: any; hint?: string; caps?: boolean; date?: boolean } = {}
  ) => {
    const bad = opts.date && value.length === 10 && !parseDmy(value);
    return (
      <View style={opts.style}>
        <SectionLabel style={styles.label}>{label}</SectionLabel>
        <View style={[styles.field, bad && styles.fieldError]}>
          {opts.prefix ? <Text style={styles.prefix}>{opts.prefix}</Text> : null}
          <TextInput
            value={value}
            onChangeText={v => onChange(opts.date ? formatDmyInput(v) : v)}
            placeholder={opts.placeholder ?? (opts.date ? 'DD-MM-YYYY' : undefined)}
            placeholderTextColor={t.colors.placeholder}
            keyboardType={opts.date ? 'number-pad' : opts.numeric ? 'decimal-pad' : 'default'}
            autoCapitalize={opts.caps ? 'characters' : 'sentences'}
            maxLength={opts.date ? 10 : undefined}
            style={styles.input}
          />
          {opts.suffix ? <Text style={styles.suffix}>{opts.suffix}</Text> : null}
        </View>
        {bad ? <Text style={styles.errorHint}>Not a valid date</Text> : opts.hint ? <Text style={styles.hint}>{opts.hint}</Text> : null}
      </View>
    );
  };

  const accountPicker = (label: string) => (
    <>
      <SectionLabel style={styles.label}>{label}</SectionLabel>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.chipScroll} contentContainerStyle={styles.chipScrollContent}>
        <Chip label="None" active={accountId === null} onPress={() => setAccountId(null)} />
        {accounts
          .filter(a => a.type === 'bank')
          .map(a => (
            <Chip
              key={a.id}
              label={`${a.name} •${a.number}`}
              active={accountId === a.id}
              onPress={() => setAccountId(a.id)}
              icon={c => <CreditCard size={13} color={accountId === a.id ? c : a.color} />}
            />
          ))}
      </ScrollView>
    </>
  );

  const openingFields = (unitLabel: string, unitPh: string) =>
    !isEdit ? (
      <>
        <View style={styles.grid}>
          {field(unitLabel, units, setUnits, { placeholder: unitPh, numeric: true, style: styles.col })}
          {field('Total invested', invested, setInvested, { placeholder: '50000', numeric: true, prefix: '₹', style: styles.col })}
        </View>
        {field('Bought on (approx.)', buyDate, setBuyDate, {
          date: true,
          hint: 'First purchase date. Used for XIRR; leave empty for today.',
        })}
      </>
    ) : (
      <Text style={styles.editNote}>Units and cost come from transactions. Add buys / sells from the holding page.</Text>
    );

  if (isEdit && !existing) {
    return (
      <View style={styles.container}>
        <View style={[styles.header, styles.headerPad]}>
          <IconButton onPress={onBack}>
            <ChevronLeft size={20} color={t.colors.text} />
          </IconButton>
          <Text style={styles.headerTitle}>Edit investment</Text>
          <View style={styles.headerSpacer} />
        </View>
        <Card style={styles.notFound}>
          <Text style={styles.notFoundText}>This investment no longer exists.</Text>
        </Card>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <IconButton onPress={onBack}>
            <ChevronLeft size={20} color={t.colors.text} />
          </IconButton>
          <Text style={styles.headerTitle}>{isEdit ? 'Edit investment' : 'Add investment'}</Text>
          <View style={styles.headerSpacer} />
        </View>

        {/* Asset class */}
        {!isEdit ? (
          <>
            <SectionLabel style={styles.label}>Type</SectionLabel>
            <View style={styles.wrapRow}>
              {INVESTMENT_TYPES.map(k => {
                const Icon = INVESTMENT_TYPE_ICON[k];
                return (
                  <Chip
                    key={k}
                    label={INVESTMENT_TYPE_LABEL[k]}
                    active={type === k}
                    onPress={() => pickType(k)}
                    icon={c => <Icon size={13} color={c} />}
                    style={styles.wrapChip}
                  />
                );
              })}
            </View>
          </>
        ) : null}

        {/* ───── Mutual fund ───── */}
        {type === 'mf' ? (
          <>
            <SectionLabel style={styles.label}>Fund</SectionLabel>
            {scheme ? (
              <Card style={styles.schemeCard}>
                <View style={styles.rowCenter}>
                  <View style={styles.flex1}>
                    <Text style={styles.schemeName}>{scheme.name}</Text>
                    <Text style={styles.schemeMeta}>
                      {[scheme.fundHouse, scheme.nav ? `NAV ${fmtPrice(scheme.nav)}` : '', scheme.date ? fmtFull(new Date(scheme.date)) : '']
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => setScheme(null)} style={styles.clearBtn} accessibilityLabel="Change fund">
                    <X size={16} color={t.colors.text} />
                  </TouchableOpacity>
                </View>
              </Card>
            ) : (
              <>
                <View style={styles.field}>
                  <Search size={16} color={t.colors.textMuted} />
                  <TextInput
                    value={query}
                    onChangeText={setQuery}
                    placeholder="Search fund, e.g. parag flexi direct"
                    placeholderTextColor={t.colors.placeholder}
                    style={[styles.input, styles.searchInput]}
                    autoCorrect={false}
                  />
                  {searching ? <ActivityIndicator size="small" color={t.colors.accent} /> : null}
                </View>
                {searchError ? <Text style={styles.errorHint}>{searchError}</Text> : null}
                {!searchError && query.trim().length > 0 && query.trim().length < 3 ? (
                  <Text style={styles.hint}>Type at least 3 letters. The first search downloads AMFI's fund list (~1.5 MB).</Text>
                ) : null}
                {results.length > 0 ? (
                  <Card style={styles.resultsCard}>
                    {results.map((r, i) => (
                      <TouchableOpacity key={r.code} activeOpacity={0.7} style={[styles.resultRow, i > 0 && styles.resultBorder]} onPress={() => pickScheme(r)}>
                        <Text style={styles.resultName} numberOfLines={2}>{r.name}</Text>
                        <Text style={styles.resultMeta} numberOfLines={1}>{`${r.fundHouse} · NAV ${fmtPrice(r.nav)}`}</Text>
                      </TouchableOpacity>
                    ))}
                  </Card>
                ) : null}
              </>
            )}

            {field('Display name', name, setName, { placeholder: 'Defaults to the fund name' })}
            {openingFields('Units held', '1234.567')}

            {/* SIP */}
            <Card style={styles.toggleCard}>
              <View style={styles.rowCenter}>
                <View style={styles.flex1}>
                  <Text style={styles.toggleTitle}>Monthly SIP</Text>
                  <Text style={styles.toggleSub}>Upcoming SIPs, reminders and SMS auto-tracking</Text>
                </View>
                <Toggle on={sipOn} onPress={() => setSipOn(v => !v)} label="Monthly SIP" />
              </View>
              {sipOn ? (
                <>
                  <View style={styles.grid}>
                    {field('SIP amount', sipAmount, setSipAmount, { placeholder: '5000', numeric: true, prefix: '₹', style: styles.col })}
                    {field('SIP day', sipDay, v => setSipDay(v.replace(/\D/g, '').slice(0, 2)), { placeholder: '5', numeric: true, style: styles.col, hint: 'Day of month (1–28)' })}
                  </View>
                  {accountPicker('Debited from')}
                  <View style={[styles.rowCenter, styles.subToggle]}>
                    <Link2 size={16} color={t.colors.textMuted} />
                    <View style={[styles.flex1, styles.subToggleText]}>
                      <Text style={styles.toggleTitle}>Auto-track from SMS</Text>
                      <Text style={styles.toggleSub}>Record the SIP when a matching bank debit SMS arrives</Text>
                    </View>
                    <Toggle on={sipSms} onPress={() => setSipSms(v => !v)} label="Auto-track SIP from SMS" />
                  </View>
                  {sipSms ? (
                    <View style={[styles.rowCenter, styles.subToggle]}>
                      <View style={[styles.flex1, styles.subToggleTextNoIcon]}>
                        <Text style={styles.toggleTitle}>Don't count SIPs as spending</Text>
                        <Text style={styles.toggleSub}>Matched debits stay in the Ledger but leave spend totals</Text>
                      </View>
                      <Toggle on={sipExclude} onPress={() => setSipExclude(v => !v)} label="Do not count SIPs as spending" />
                    </View>
                  ) : null}
                </>
              ) : null}
            </Card>
          </>
        ) : null}

        {/* ───── Stock ───── */}
        {type === 'stock' ? (
          <>
            <SectionLabel style={styles.label}>Company</SectionLabel>
            {stockPicked ? (
              <Card style={styles.schemeCard}>
                <View style={styles.rowCenter}>
                  <View style={styles.flex1}>
                    <Text style={styles.schemeName}>{name || symbol}</Text>
                    <Text style={styles.schemeMeta}>
                      {[`${exchange}: ${symbol}`, bseCode && exchange === 'NSE' ? `BSE ${bseCode}` : '', isin].filter(Boolean).join(' · ')}
                    </Text>
                  </View>
                  <TouchableOpacity onPress={clearStock} style={styles.clearBtn} accessibilityLabel="Change company">
                    <X size={16} color={t.colors.text} />
                  </TouchableOpacity>
                </View>
              </Card>
            ) : (
              <>
                <View style={styles.field}>
                  <Search size={16} color={t.colors.textMuted} />
                  <TextInput
                    value={stockQuery}
                    onChangeText={setStockQuery}
                    placeholder="Search company or symbol, e.g. reliance"
                    placeholderTextColor={t.colors.placeholder}
                    style={[styles.input, styles.searchInput]}
                    autoCorrect={false}
                  />
                  {stockSearching ? <ActivityIndicator size="small" color={t.colors.accent} /> : null}
                </View>
                {stockError ? <Text style={styles.errorHint}>{stockError}</Text> : null}
                {stockResults.length > 0 ? (
                  <Card style={styles.resultsCard}>
                    {stockResults.map((r, i) => (
                      <TouchableOpacity
                        key={`${r.exchange}:${r.symbol}`}
                        activeOpacity={0.7}
                        style={[styles.resultRow, i > 0 && styles.resultBorder]}
                        onPress={() => pickStock(r)}
                      >
                        <Text style={styles.resultName} numberOfLines={1}>{r.name}</Text>
                        <Text style={styles.resultMeta} numberOfLines={1}>{`${r.exchange}: ${r.symbol}${r.isin ? ` · ${r.isin}` : ''}`}</Text>
                      </TouchableOpacity>
                    ))}
                  </Card>
                ) : null}
                {/* Manual entry when search isn't available */}
                {stockError ? (
                  <>
                    {field('Company name', name, setName, { placeholder: 'e.g. Reliance Industries' })}
                    <View style={styles.grid}>
                      {field('Symbol', symbol, setSymbol, { placeholder: 'RELIANCE', caps: true, style: styles.col })}
                      <View style={styles.col}>
                        <SectionLabel style={styles.label}>Exchange</SectionLabel>
                        <View style={styles.rowCenter}>
                          {(['NSE', 'BSE'] as const).map(x => (
                            <Chip key={x} label={x} active={exchange === x} onPress={() => setExchange(x)} />
                          ))}
                        </View>
                      </View>
                    </View>
                  </>
                ) : null}
              </>
            )}
            {openingFields('Shares', '25')}
            {field('Current share price', curPrice, v => {
              setCurPrice(v);
            }, {
              placeholder: quoting ? 'Fetching…' : '2850',
              numeric: true,
              prefix: '₹',
              hint: priceFromExchange && parseNum(curPrice) === priceFromExchange.price
                ? `Close on ${fmtFull(new Date(priceFromExchange.date))} from ${priceFromExchange.source}`
                : 'Filled from the exchange when you pick a company.',
            })}
            <Card style={styles.toggleCard}>
              <View style={styles.rowCenter}>
                <View style={styles.flex1}>
                  <Text style={styles.toggleTitle}>Update price automatically</Text>
                  <Text style={styles.toggleSub}>Weekly closing price from NSE / BSE</Text>
                </View>
                <Toggle on={autoPrice} onPress={() => setAutoPrice(v => !v)} label="Update stock price automatically" />
              </View>
            </Card>
          </>
        ) : null}

        {/* ───── Gold ───── */}
        {type === 'gold' ? (
          <>
            {field('Name', name, setName, { placeholder: 'e.g. Gold coins, Jewellery' })}
            <SectionLabel style={styles.label}>Purity</SectionLabel>
            <View style={styles.rowCenter}>
              {PURITIES.map(p => (
                <Chip key={p} label={p} active={purity === p} onPress={() => setPurity(p)} />
              ))}
            </View>
            {openingFields('Weight (grams)', '20')}
            {field(`Today's ${purity} rate per gram (optional)`, curPrice, setCurPrice, {
              placeholder: purity === '22K' ? 'Filled in automatically' : 'Leave empty to use your purchase rate',
              numeric: true,
              prefix: '₹',
              suffix: '/g',
              hint:
                purity === '22K'
                  ? 'Optional: the app fetches the approximate 22K rate for you. You can edit it from the holding page.'
                  : 'Optional: if empty, your purchase rate per gram is used until you update it from the holding page.',
            })}
          </>
        ) : null}

        {/* ───── FD ───── */}
        {type === 'fd' ? (
          <>
            <View style={styles.grid}>
              {field('Bank', bank, setBank, { placeholder: 'e.g. SBI', style: styles.col })}
              {field('Name', name, setName, { placeholder: 'e.g. SBI FD 1Y', style: styles.col })}
            </View>
            <View style={styles.grid}>
              {field('Amount', principal, setPrincipal, { placeholder: '100000', numeric: true, prefix: '₹', style: styles.col })}
              {field('Interest % p.a.', rate, setRate, { placeholder: '7.1', numeric: true, style: styles.col })}
            </View>
            <View style={styles.grid}>
              {field('Start date', startText, setStartText, { date: true, style: styles.col })}
              {field('Maturity date', maturityText, setMaturityText, { date: true, style: styles.col })}
            </View>
            <SectionLabel style={styles.label}>Compounding</SectionLabel>
            <View style={styles.wrapRow}>
              {COMPOUNDINGS.map(c => (
                <Chip key={c} label={COMPOUNDING_LABEL[c]} active={compounding === c} onPress={() => setCompounding(c)} style={styles.wrapChip} />
              ))}
            </View>
            {accountPicker('Linked bank account')}
          </>
        ) : null}

        {/* ───── EPF ───── */}
        {type === 'epf' ? (
          <>
            {field('Name', name, setName, { placeholder: 'EPF' })}
            <View style={styles.grid}>
              {!isEdit
                ? field('Passbook balance', epfBalance, setEpfBalance, { placeholder: '350000', numeric: true, prefix: '₹', style: styles.col })
                : null}
              {field('Interest % p.a.', rate, setRate, { placeholder: String(DEFAULT_EPF_RATE), numeric: true, style: styles.col })}
            </View>
            {!isEdit
              ? field('Balance as on', startText, setStartText, { date: true, hint: 'Date of the passbook balance; leave empty for today.' })
              : null}
            {field('Monthly contribution (you + employer)', epfMonthly, setEpfMonthly, { placeholder: '3600', numeric: true, prefix: '₹' })}
            <Card style={styles.toggleCard}>
              <View style={styles.rowCenter}>
                <View style={styles.flex1}>
                  <Text style={styles.toggleTitle}>Add contribution every month</Text>
                  <Text style={styles.toggleSub}>Interest is credited each year on 31 March</Text>
                </View>
                <Toggle on={epfAuto} onPress={() => setEpfAuto(v => !v)} label="Add EPF contribution every month" />
              </View>
            </Card>
          </>
        ) : null}

        {/* Preview */}
        {preview ? (
          <Card style={styles.calcCard}>
            <View style={styles.between}>
              <View>
                <Text style={styles.calcLabel}>{preview.a.k}</Text>
                <Text style={styles.calcBig}>{preview.a.v}</Text>
              </View>
              <View style={styles.alignEnd}>
                <Text style={styles.calcLabel}>{preview.b.k}</Text>
                <Text style={styles.calcBig}>{preview.b.v}</Text>
              </View>
            </View>
            <Text style={styles.calcSub}>{preview.c}</Text>
          </Card>
        ) : null}

        {field('Notes', notes, setNotes, { placeholder: 'Optional (folio no., nominee…)' })}

        <GradientButton
          title={saving ? 'Saving…' : isEdit ? 'Save changes' : 'Add investment'}
          icon={<Check size={18} color="#FFFFFF" />}
          onPress={save}
          disabled={saving}
          style={styles.saveBtn}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: t.colors.bg },
    scrollContent: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 28 },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 },
    headerPad: { paddingHorizontal: 18, paddingTop: 8 },
    headerTitle: { fontSize: 16, fontWeight: '700', color: t.colors.text },
    headerSpacer: { width: 42 },
    flex1: { flex: 1, minWidth: 0 },
    rowCenter: { flexDirection: 'row', alignItems: 'center' },
    between: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
    alignEnd: { alignItems: 'flex-end' },

    label: { marginTop: 14, marginBottom: 7 },
    wrapRow: { flexDirection: 'row', flexWrap: 'wrap' },
    wrapChip: { marginBottom: 8 },
    grid: { flexDirection: 'row', marginHorizontal: -5 },
    col: { flex: 1, marginHorizontal: 5 },
    field: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: t.colors.surface2,
      borderWidth: 1,
      borderColor: t.colors.border,
      borderRadius: t.radius.md,
      height: 48,
      paddingHorizontal: 14,
    },
    fieldError: { borderColor: t.colors.debit },
    prefix: { fontSize: 15, fontWeight: '700', color: t.colors.textMuted, marginRight: 6 },
    suffix: { fontSize: 13, fontWeight: '600', color: t.colors.textMuted, marginLeft: 6 },
    input: { flex: 1, fontSize: 14.5, fontWeight: '600', color: t.colors.text, padding: 0 },
    searchInput: { marginLeft: 10 },
    hint: { fontSize: 11, color: t.colors.textMuted, marginTop: 5, marginHorizontal: 2, lineHeight: 15 },
    errorHint: { fontSize: 11, color: t.colors.debit, marginTop: 5, marginHorizontal: 2 },
    editNote: { fontSize: 12, color: t.colors.textMuted, marginTop: 14, marginHorizontal: 2, lineHeight: 17 },

    chipScroll: { marginHorizontal: -18 },
    chipScrollContent: { paddingHorizontal: 18 },

    schemeCard: { paddingVertical: 12, paddingHorizontal: 14, backgroundColor: t.colors.accentSoft, borderColor: 'transparent' },
    schemeName: { fontSize: 14, fontWeight: '700', color: t.colors.text },
    schemeMeta: { fontSize: 11.5, color: t.colors.textMuted, marginTop: 3 },
    clearBtn: {
      width: 32,
      height: 32,
      borderRadius: 10,
      backgroundColor: t.colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
      marginLeft: 10,
    },
    resultsCard: { marginTop: 8, paddingVertical: 2, paddingHorizontal: 14 },
    resultRow: { paddingVertical: 10 },
    resultBorder: { borderTopWidth: 1, borderTopColor: t.colors.border },
    resultName: { fontSize: 13.5, fontWeight: '600', color: t.colors.text },
    resultMeta: { fontSize: 11.5, color: t.colors.textMuted, marginTop: 2 },

    toggleCard: { marginTop: 16, paddingVertical: 12, paddingHorizontal: 14 },
    toggleTitle: { fontSize: 13.5, fontWeight: '700', color: t.colors.text },
    toggleSub: { fontSize: 11.5, color: t.colors.textMuted, marginTop: 2 },
    subToggle: { marginTop: 14 },
    subToggleText: { marginHorizontal: 10 },
    subToggleTextNoIcon: { marginRight: 10, marginLeft: 26 },

    calcCard: {
      marginTop: 16,
      paddingVertical: 14,
      paddingHorizontal: 16,
      backgroundColor: t.colors.accentSoft,
      borderColor: 'transparent',
      shadowOpacity: 0,
      elevation: 0,
    },
    calcLabel: { fontSize: 12, fontWeight: '600', color: t.colors.textMuted },
    calcBig: { fontSize: 19, fontWeight: '700', color: t.colors.text, marginTop: 2 },
    calcSub: { fontSize: 12, color: t.colors.textMuted, marginTop: 8 },

    saveBtn: { marginTop: 18 },
    notFound: { marginHorizontal: 18, marginTop: 16, alignItems: 'center', paddingVertical: 24 },
    notFoundText: { fontSize: 13, color: t.colors.textMuted },
  });
