export interface ValidationWarning {
  key: string;
  message: string;
}

const PLACEHOLDER_PATTERNS = [
  /\{\{(\w+)\}\}/g,
  /\{(\w+)\}/g,
  /%\w/g,
];

const extractPlaceholders = (text: string): Set<string> => {
  const placeholders = new Set<string>();

  for (const pattern of PLACEHOLDER_PATTERNS) {
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(text)) !== null) {
      placeholders.add(match[0]);
    }
  }

  return placeholders;
};

const hasUnbalancedBraces = (text: string): boolean => {
  const openDouble = (text.match(/\{\{/g) || []).length;
  const closeDouble = (text.match(/\}\}/g) || []).length;
  if (openDouble !== closeDouble) {
    return true;
  }

  const openSingle = (text.match(/(?<!\{)\{(?!\{)/g) || []).length;
  const closeSingle = (text.match(/(?<!\})\}(?!\})/g) || []).length;
  if (openSingle !== closeSingle) {
    return true;
  }

  return false;
};

export const validateTranslation = (
  sourceText: string,
  targetText: string,
  key: string,
): ValidationWarning[] => {
  const warnings: ValidationWarning[] = [];

  // Check broken/unbalanced braces in target
  if (hasUnbalancedBraces(targetText) && !hasUnbalancedBraces(sourceText)) {
    warnings.push({
      key,
      message: `Unbalanced braces in translated value: "${targetText.slice(0, 80)}..."`,
    });
  }

  // Check missing placeholders
  const sourcePlaceholders = extractPlaceholders(sourceText);
  const targetPlaceholders = extractPlaceholders(targetText);

  for (const ph of sourcePlaceholders) {
    if (!targetPlaceholders.has(ph)) {
      warnings.push({
        key,
        message: `Missing placeholder "${ph}" in translation (source: "${sourceText.slice(0, 60)}...")`,
      });
    }
  }

  return warnings;
};
