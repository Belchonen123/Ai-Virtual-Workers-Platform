/**
 * P9.1 — Field types for config-driven forms (shared UI + Convex use same keys).
 */
export const FORM_FIELD_TYPES = [
  "text",
  "email",
  "phone",
  "number",
  "select",
  "multiselect",
  "checkbox",
  "textarea",
  "date",
  "hidden",
] as const;

export type FormFieldTypeId = (typeof FORM_FIELD_TYPES)[number];

export const FORM_FIELD_TYPE_LABELS: Record<FormFieldTypeId, string> = {
  text: "Text",
  email: "Email",
  phone: "Phone",
  number: "Number",
  select: "Select",
  multiselect: "Multi-select",
  checkbox: "Checkbox",
  textarea: "Paragraph",
  date: "Date",
  hidden: "Hidden",
};
