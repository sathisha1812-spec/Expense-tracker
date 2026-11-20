import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { ArrowLeft, Plus } from 'lucide-react-native';
import { useInvestments } from '../../context/InvestmentContext';
import { InvestmentTxn } from '../../types';
import { confirmAsync } from '../../utils/confirm';
import { useStyles, useTheme } from '../../theme/ThemeContext';
import { Theme } from '../../theme/palette';
import { Card, Chip, IconButton } from '../../theme/components';
import { fmtFull, inr } from '../../utils/format';
import { TxnRow, txnIsOut, txnTitle } from './InvestmentDetailsScreen';
import RecordInvestTxnSheet from './RecordInvestTxnSheet';

interface Props {
  investmentId: string;
  onBack: () => void;
}

type Filter = 'all' | 'in' | 'out' | 'sms';

export default function InvestmentTxnsScreen({ investmentId, onBack }: Props) {
  const t = useTheme();
  const styles = useStyles(makeStyles);
  const { getInvestment, txnsFor, deleteTxn } = useInvestments();
  const inv = getInvestment(investmentId);
  const all = useMemo(() => (inv ? txnsFor(inv.id) : []), [inv, txnsFor]);
  const [filter, setFilter] = useState<Filter>('all');
  const [sheet, setSheet] = useState(false);

  const list = useMemo(() => {
    switch (filter) {
      case 'in':
        return all.filter(x => !txnIsOut(x));
      case 'out':
        return all.filter(txnIsOut);
      case 'sms':
        return all.filter(x => x.source === 'sms' || x.source === 'auto');
      default:
        return all;
    }
  }, [all, filter]);

  // Group by month
  const groups = useMemo(() => {
    const out: { key: string; label: string; items: InvestmentTxn[] }[] = [];
    for (const tx of list) {
      const d = new Date(tx.date);
      const key = `${d.getFullYear()}-${d.getMonth()}`;
      let g = out.find(x => x.key === key);
      if (!g) {
        g = { key, label: d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }), items: [] };
        out.push(g);
      }
      g.items.push(tx);
    }
    return out;
  }, [list]);

  if (!inv) {
    return (
      <View style={styles.container}>
        <View style={[styles.header, styles.pad]}>
          <IconButton onPress={onBack}>
            <ArrowLeft size={18} color={t.colors.text} />
          </IconButton>
          <Text style={styles.headerTitle}>Transactions</Text>
          <View style={styles.headerSpacer} />
        </View>
      </View>
    );
  }

  const unitWord = inv.type === 'gold' ? 'g' : inv.type === 'stock' ? 'shares' : 'units';
  const totalIn = inv.stats.totalIn;
  const totalOut = inv.stats.totalOut;

  const remove = async (tx: InvestmentTxn) => {
    const linked = tx.transactionId ? ' Its Ledger entry is kept.' : '';
    const ok = await confirmAsync(
      'Delete transaction?',
      `Remove "${txnTitle(tx)}" of ${inr(tx.amount)} on ${fmtFull(new Date(tx.date))}? Units and returns are recalculated.${linked}`,
      'Delete',
      'Cancel',
      true
    );
    if (ok) await deleteTxn(tx.id);
  };

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <IconButton onPress={onBack}>
            <ArrowLeft size={18} color={t.colors.text} />
          </IconButton>
          <Text style={styles.headerTitle} numberOfLines={1}>{inv.name}</Text>
          {inv.type !== 'fd' && !inv.closedAt ? (
            <IconButton onPress={() => setSheet(true)}>
              <Plus size={18} color={t.colors.text} />
            </IconButton>
          ) : (
            <View style={styles.headerSpacer} />
          )}
        </View>

        <View style={styles.tiles}>
          <Card style={styles.tile}>
            <Text style={styles.tileLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{inv.type === 'epf' ? 'Contributed' : 'Put in'}</Text>
            <Text style={styles.tileValue} numberOfLines={1} adjustsFontSizeToFit>{inr(totalIn)}</Text>
          </Card>
          <View style={styles.tileGap} />
          <Card style={styles.tile}>
            <Text style={styles.tileLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>Taken out</Text>
            <Text style={styles.tileValue} numberOfLines={1} adjustsFontSizeToFit>{inr(totalOut)}</Text>
          </Card>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chips} contentContainerStyle={styles.chipsContent}>
          <Chip label={`All (${all.length})`} active={filter === 'all'} onPress={() => setFilter('all')} />
          <Chip label={inv.type === 'epf' ? 'Credits' : 'Buys'} active={filter === 'in'} onPress={() => setFilter('in')} />
          <Chip label={inv.type === 'epf' ? 'Withdrawals' : 'Sells & payouts'} active={filter === 'out'} onPress={() => setFilter('out')} />
          <Chip label="Automatic" active={filter === 'sms'} onPress={() => setFilter('sms')} />
        </ScrollView>

        {groups.length === 0 ? (
          <Card style={styles.empty}>
            <Text style={styles.emptyText}>Nothing here.</Text>
          </Card>
        ) : (
          groups.map(g => (
            <View key={g.key}>
              <Text style={styles.month}>{g.label}</Text>
              <Card style={styles.listCard}>
                {g.items.map((tx, i) => (
                  <TxnRow key={tx.id} tx={tx} unitWord={unitWord} first={i === 0} onDelete={() => remove(tx)} />
                ))}
              </Card>
            </View>
          ))
        )}
      </ScrollView>
      <RecordInvestTxnSheet visible={sheet} investmentId={inv.id} onClose={() => setSheet(false)} />
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: t.colors.bg },
    scrollContent: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 28 },
    pad: { paddingHorizontal: 18, paddingTop: 8 },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
    headerTitle: { flex: 1, textAlign: 'center', marginHorizontal: 10, fontSize: 16, fontWeight: '700', color: t.colors.text },
    headerSpacer: { width: 42 },
    tiles: { flexDirection: 'row' },
    tile: { flex: 1, paddingVertical: 12 },
    tileGap: { width: 10 },
    tileLabel: { fontSize: 11.5, color: t.colors.textMuted, fontWeight: '600' },
    tileValue: { fontSize: 18, fontWeight: '700', color: t.colors.text, marginTop: 3 },
    chips: { marginHorizontal: -18, marginTop: 14 },
    chipsContent: { paddingHorizontal: 18 },
    month: { fontSize: 12, fontWeight: '700', color: t.colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.8, marginTop: 18, marginBottom: 8, marginHorizontal: 2 },
    listCard: { paddingVertical: 2, paddingHorizontal: 14 },
    empty: { marginTop: 16, alignItems: 'center', paddingVertical: 22 },
    emptyText: { fontSize: 13, color: t.colors.textMuted },
  });
