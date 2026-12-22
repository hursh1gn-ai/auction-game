import type { InputHTMLAttributes, ReactNode } from 'react';
import type { z } from 'zod';
import { Field, Form } from './Form.tsx';

interface SimpleField extends InputHTMLAttributes<HTMLInputElement> {
  name: string;
  label: string;
  hint?: string;
}

interface FieldsFormProps<T extends z.ZodType> {
  schema: T;
  fields: SimpleField[];
  submitLabel: string;
  busyLabel: string;
  /** Values that are not typed by the player, such as a reset token. */
  extra?: Record<string, unknown>;
  onSubmit: (values: z.output<T>) => Promise<void>;
  success?: string;
  children?: ReactNode;
}

/** A form that is only a list of text boxes. */
export function FieldsForm<T extends z.ZodType>(props: FieldsFormProps<T>) {
  const { fields, extra, children, ...form } = props;
  return (
    <Form {...form} read={(data) => ({ ...Object.fromEntries(data), ...extra })}>
      {(errors) => (
        <>
          {fields.map((field) => (
            <Field key={field.name} {...field} error={errors[field.name]} />
          ))}
          {children}
        </>
      )}
    </Form>
  );
}
