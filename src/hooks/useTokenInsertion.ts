import { useRef, useState } from "react";
import type React from "react";

type TextInput = HTMLInputElement | HTMLTextAreaElement;

export interface TokenInsertion<K extends string> {
  /** Field that receives the next token. */
  activeField: K;
  /** Props that let a field receive tokens. */
  bind: (field: K) => { onFocus: (e: React.FocusEvent<TextInput>) => void };
  insert: (token: string) => void;
}

/** Inserts tokens where the cursor was in the last text field used. */
export function useTokenInsertion<K extends string>(
  fields: readonly K[],
  initialField: K,
  getValue: (field: K) => string,
  onChange: (field: K, value: string) => void
): TokenInsertion<K> {
  const [lastField, setLastField] = useState<K>(initialField);
  const inputsRef = useRef(new Map<K, TextInput>());
  const activeField = fields.includes(lastField) ? lastField : fields[0];

  return {
    activeField,
    bind: (field) => ({
      onFocus: (e) => {
        inputsRef.current.set(field, e.currentTarget);
        setLastField(field);
      },
    }),
    insert: (token) => {
      const input = inputsRef.current.get(activeField);
      const value = getValue(activeField);
      const start = input?.selectionStart ?? value.length;
      const end = input?.selectionEnd ?? value.length;
      onChange(activeField, value.slice(0, start) + token + value.slice(end));
      const caret = start + token.length;
      window.requestAnimationFrame(() => {
        input?.focus();
        input?.setSelectionRange(caret, caret);
      });
    },
  };
}
