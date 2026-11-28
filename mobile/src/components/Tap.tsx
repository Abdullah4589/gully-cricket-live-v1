import { Pressable, StyleSheet, Text } from "react-native";

import { hit, useTheme } from "../theme";

interface TapProps {
  label: string;
  onPress: () => void;
  testID?: string;
  tone?: "cream" | "amber" | "clay" | "ghost" | "six";
  disabled?: boolean;
  selected?: boolean;
}

export function Tap({ label, onPress, testID, tone = "cream", disabled = false, selected = false }: TapProps) {
  const { colors } = useTheme();
  const bg =
    tone === "amber"
      ? colors.amber
      : tone === "clay"
        ? colors.clay
        : tone === "six"
          ? colors.six
          : tone === "ghost"
            ? "transparent"
            : colors.card;
  const ink =
    tone === "amber" || tone === "clay" || tone === "six"
      ? "#ffffff"
      : colors.cream;
  const borderColor = selected
    ? colors.amber
    : tone === "ghost" || tone === "cream"
      ? colors.line
      : bg;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected }}
      testID={testID}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        { backgroundColor: bg, borderColor, borderWidth: selected ? 2 : 1 },
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
      ]}
    >
      <Text style={[styles.label, { color: ink }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: hit,
    minWidth: hit,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    flexGrow: 1,
  },
  disabled: {
    opacity: 0.4,
  },
  pressed: {
    opacity: 0.82,
  },
  label: {
    fontSize: 16,
    fontWeight: "700",
  },
});
