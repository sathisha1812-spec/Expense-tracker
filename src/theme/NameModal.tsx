import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { X } from 'lucide-react-native';
import { useStyles, useTheme } from './ThemeContext';
import { Theme } from './palette';
import { GradientButton } from './components';
import { MAX_NAME_LENGTH } from '../context/ProfileContext';

interface NameModalProps {
  visible: boolean;
  initialName: string;
  onSave: (name: string) => void;
  onClose: () => void;
}

/** Small dialog to set the name shown on the Home greeting. */
export default function NameModal({ visible, initialName, onSave, onClose }: NameModalProps) {
  const t = useTheme();
  const styles = useStyles(makeStyles);
  const [value, setValue] = useState(initialName);

  useEffect(() => {
    if (visible) setValue(initialName);
  }, [visible, initialName]);

  const save = () => {
    onSave(value);
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.header}>
            <Text style={styles.title}>What should we call you?</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <X size={18} color={t.colors.text} />
            </TouchableOpacity>
          </View>
          <Text style={styles.sub}>Shown in the greeting on the Home screen. Stays on this phone.</Text>
          <TextInput
            value={value}
            onChangeText={setValue}
            placeholder="Your name"
            placeholderTextColor={t.colors.placeholder}
            style={styles.input}
            autoFocus
            autoCapitalize="words"
            autoCorrect={false}
            maxLength={MAX_NAME_LENGTH}
            returnKeyType="done"
            onSubmitEditing={save}
          />
          <GradientButton title="Save" onPress={save} height={50} style={styles.saveBtn} />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: t.colors.overlay, justifyContent: 'center', padding: 24 },
    card: {
      backgroundColor: t.colors.surface,
      borderRadius: t.radius.xxl,
      borderWidth: 1,
      borderColor: t.colors.border,
      padding: 20,
    },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    title: { flex: 1, fontSize: 18, fontWeight: '700', color: t.colors.text },
    closeBtn: {
      width: 34,
      height: 34,
      borderRadius: 11,
      backgroundColor: t.colors.surface2,
      alignItems: 'center',
      justifyContent: 'center',
      marginLeft: 10,
    },
    sub: { fontSize: 13, color: t.colors.textMuted, marginTop: 6 },
    input: {
      marginTop: 16,
      height: 50,
      borderRadius: t.radius.md,
      borderWidth: 1,
      borderColor: t.colors.border,
      backgroundColor: t.colors.surface2,
      paddingHorizontal: 14,
      fontSize: 16,
      fontWeight: '600',
      color: t.colors.text,
    },
    saveBtn: { marginTop: 16 },
  });
