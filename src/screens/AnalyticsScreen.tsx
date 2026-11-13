import React from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { Svg, Rect, Text as SvgText, Line, G } from 'react-native-svg';
import { useExpenses } from '../context/ExpenseContext';
import { getCategoryIcon } from './DashboardScreen';
import { 
  BarChart2, 
  AlertTriangle,
  Smile
} from 'lucide-react-native';

const CATEGORY_COLORS: Record<string, string> = {
  Food: '#FF9500',      // Orange
  Shopping: '#AF52DE',  // Purple
  Travel: '#5AC8FA',    // Light Blue
  Utilities: '#FF2D55', // Red
  Others: '#8E8E93',    // Grey
};

const RANDOM_COLORS = ['#3B7A57', '#8B0000', '#5D2E8C', '#2E4053', '#7C5CD8', '#FF6B6B'];

export default function AnalyticsScreen() {
  const { transactions, budget, categories } = useExpenses();

  const currentMonth = new Date().getMonth();
  const currentYear = new Date().getFullYear();

  // Filter current month's transactions
  const monthlyTransactions = transactions.filter(tx => {
    const txDate = new Date(tx.date);
    return txDate.getMonth() === currentMonth && txDate.getFullYear() === currentYear;
  });

  // Calculate totals
  const categoryTotals = monthlyTransactions
    .filter(tx => tx.type === 'debit')
    .reduce((acc, tx) => {
      acc[tx.category] = (acc[tx.category] || 0) + tx.amount;
      return acc;
    }, {} as Record<string, number>);

  // Dynamically filter categories to render (ignore Income since it is credit/earnings)
  const categoriesToRender = categories.filter(cat => cat !== 'Income');

  // Prepare chart coordinates dynamically
  const maxVal = Math.max(...categoriesToRender.map(cat => categoryTotals[cat] || 0), 100);
  const chartHeight = 160;
  const chartWidth = 320;
  const barPadding = 16;
  const numBars = categoriesToRender.length;
  // Calculate dynamic bar width based on count of categories
  const barWidth = numBars > 0 ? (chartWidth - barPadding * (numBars + 1)) / numBars : 50;

  const getCategoryColor = (cat: string, index: number) => {
    return CATEGORY_COLORS[cat] || RANDOM_COLORS[index % RANDOM_COLORS.length];
  };

  const getPercentageColor = (percent: number) => {
    if (percent >= 100) return '#FF2D55'; // Red
    if (percent >= 80) return '#FF9500';  // Amber
    return '#34C759';  // Green
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.contentContainer}>
      
      {/* Analytics Card */}
      <View style={styles.infoCard}>
        <View style={styles.infoTitleRow}>
          <BarChart2 size={20} color="#7c5cd8" />
          <Text style={styles.infoTitle}>Spending Analysis</Text>
        </View>
        <Text style={styles.infoBody}>
          Compare your actual spending against category budgets. This page recalculates automatically as transactions are parsed from SMS or added manually.
        </Text>
      </View>

      {/* Dynamic Bar Chart */}
      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>Monthly Spend Comparison</Text>
        
        {categoriesToRender.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyText}>No active spending categories configured.</Text>
          </View>
        ) : (
          <View style={styles.chartWrapper}>
            <Svg width="100%" height={chartHeight} viewBox={`0 0 ${chartWidth} ${chartHeight}`}>
              {/* Gridlines */}
              <Line x1="0" y1="20" x2={chartWidth} y2="20" stroke="#E5E7EB" strokeWidth="1" strokeDasharray="4" />
              <Line x1="0" y1="70" x2={chartWidth} y2="70" stroke="#E5E7EB" strokeWidth="1" strokeDasharray="4" />
              <Line x1="0" y1="120" x2={chartWidth} y2="120" stroke="#E5E7EB" strokeWidth="1" strokeDasharray="4" />
              <Line x1="0" y1="140" x2={chartWidth} y2="140" stroke="#1f2328" strokeWidth="1.5" />

              {/* Bars */}
              {categoriesToRender.map((cat, idx) => {
                const val = categoryTotals[cat] || 0;
                const barHeight = (val / maxVal) * (chartHeight - 40);
                const x = barPadding + idx * (barWidth + barPadding);
                const y = chartHeight - 20 - barHeight;

                return (
                  <G key={cat}>
                    {/* Bar segment */}
                    <Rect
                      x={x}
                      y={y}
                      width={barWidth}
                      height={Math.max(barHeight, 2)}
                      fill={getCategoryColor(cat, idx)}
                      rx="4"
                    />
                    {/* Value above bar */}
                    {val > 0 && (
                      <SvgText
                        x={x + barWidth / 2}
                        y={y - 5}
                        fontSize={numBars > 5 ? "8" : "9"}
                        fontWeight="700"
                        fill="#1f2328"
                        textAnchor="middle"
                      >
                        {`₹${val.toFixed(0)}`}
                      </SvgText>
                    )}
                    {/* Category label below bar */}
                    <SvgText
                      x={x + barWidth / 2}
                      y={chartHeight - 5}
                      fontSize={numBars > 5 ? "7.5" : "8.5"}
                      fontWeight="600"
                      fill="#57606a"
                      textAnchor="middle"
                    >
                      {cat.substring(0, 7)}
                    </SvgText>
                  </G>
                );
              })}
            </Svg>
          </View>
        )}
      </View>

      {/* Category Budget Progress */}
      <Text style={styles.sectionHeader}>Category Budget Progress</Text>

      {categoriesToRender.map((cat, idx) => {
        const spent = categoryTotals[cat] || 0;
        const limit = budget.categoryLimits[cat] || 1000; // Fallback default limit of ₹1000 for custom categories
        const percent = Math.round((spent / limit) * 100);
        const isOver = spent > limit;

        return (
          <View key={cat} style={styles.categoryCard}>
            <View style={styles.categoryHeader}>
              <View style={styles.categoryTitleLeft}>
                <View style={styles.categoryIconCircle}>
                  {getCategoryIcon(cat, 18)}
                </View>
                <Text style={styles.categoryName}>{cat}</Text>
              </View>
              <View style={styles.categoryLimitInfo}>
                <Text style={styles.categorySpentVal}>₹{spent.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</Text>
                <Text style={styles.categoryLimitVal}> of ₹{limit.toLocaleString('en-IN', { maximumFractionDigits: 0 })}</Text>
              </View>
            </View>

            {/* Progress Bar */}
            <View style={styles.progressBarBg}>
              <View 
                style={[
                  styles.progressBarFill,
                  {
                    width: `${Math.min(percent, 100)}%`,
                    backgroundColor: getPercentageColor(percent),
                  }
                ]}
              />
            </View>

            {/* Progress Text */}
            <View style={styles.progressTextRow}>
              <View style={styles.indicatorLabel}>
                {isOver ? (
                  <>
                    <AlertTriangle size={12} color="#FF2D55" style={{ marginRight: 4 }} />
                    <Text style={[styles.progressIndicatorMsg, { color: '#FF2D55' }]}>
                      Over budget by ₹{(spent - limit).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}!
                    </Text>
                  </>
                ) : (
                  <>
                    <Smile size={12} color="#34C759" style={{ marginRight: 4 }} />
                    <Text style={[styles.progressIndicatorMsg, { color: '#34C759' }]}>
                      ₹{(limit - spent).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} available
                    </Text>
                  </>
                )}
              </View>
              <Text style={[
                styles.percentText,
                { color: getPercentageColor(percent) }
              ]}>
                {percent}%
              </Text>
            </View>

          </View>
        );
      })}

    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F7F8FA',
  },
  contentContainer: {
    padding: 16,
    paddingBottom: 32,
  },
  infoCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    marginBottom: 16,
  },
  infoTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  infoTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1f2328',
    marginLeft: 8,
  },
  infoBody: {
    fontSize: 13,
    color: '#57606a',
    lineHeight: 18,
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1f2328',
    marginBottom: 16,
  },
  chartWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
  },
  sectionHeader: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1f2328',
    marginTop: 8,
    marginBottom: 12,
  },
  categoryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    marginBottom: 10,
  },
  categoryHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  categoryTitleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  categoryIconCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#F3F4F6',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  categoryName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1f2328',
  },
  categoryLimitInfo: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  categorySpentVal: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1f2328',
  },
  categoryLimitVal: {
    fontSize: 11,
    color: '#57606a',
    fontWeight: '500',
  },
  progressBarBg: {
    height: 6,
    backgroundColor: '#E5E7EB',
    borderRadius: 3,
    overflow: 'hidden',
    marginBottom: 8,
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  progressTextRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  indicatorLabel: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  progressIndicatorMsg: {
    fontSize: 11,
    fontWeight: '600',
  },
  percentText: {
    fontSize: 12,
    fontWeight: '700',
  },
  emptyContainer: {
    height: 100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    fontSize: 13,
    color: '#57606a',
  },
});
