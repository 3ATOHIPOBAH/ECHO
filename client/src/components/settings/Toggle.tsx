import type { ComponentProps } from 'react';

export function Toggle({ label, ...input }: { label: string } & Omit<ComponentProps<'input'>, 'type' | 'role'>) {
  return <label className="echo-setting-toggle">
    <input {...input} type="checkbox" role="switch" />
    <span aria-hidden="true" />
    {label}
  </label>;
}
