import { cn } from '@/lib/utils';
import Link from 'next/link';
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'ghost'
  | 'dark'
  | 'danger'
  | 'inverse'
  | 'outline-light'
  | 'link';
export type ButtonSize = 'sm' | 'md' | 'lg';

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'bg-civic text-white shadow-[0_1px_2px_rgba(10,83,66,0.35)] hover:bg-civic-deep active:translate-y-px',
  secondary:
    'bg-surface text-ink border border-line-strong hover:border-ink/30 hover:bg-paper active:translate-y-px',
  ghost: 'text-ink-soft hover:bg-paper-deep/80 active:translate-y-px',
  dark: 'bg-ink text-paper hover:bg-ink-soft active:translate-y-px',
  danger: 'bg-rose text-white hover:bg-[#831030] active:translate-y-px',
  inverse: 'bg-white text-ink hover:bg-white/90 active:translate-y-px',
  'outline-light':
    'border border-white/25 text-white hover:border-white/45 hover:bg-white/10 active:translate-y-px',
  link: 'text-civic underline-offset-4 hover:underline px-0',
};

const SIZES: Record<ButtonSize, string> = {
  sm: 'h-9 px-3.5 text-[13px] gap-1.5 rounded-lg',
  md: 'h-11 px-5 text-sm gap-2 rounded-lg',
  lg: 'h-12 px-6 text-[15px] gap-2.5 rounded-xl',
};

export function buttonClass(
  variant: ButtonVariant = 'primary',
  size: ButtonSize = 'md',
  className?: string,
): string {
  return cn(
    'inline-flex items-center justify-center font-medium transition-[background,color,border,transform,box-shadow] duration-150 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap',
    variant !== 'link' && SIZES[size],
    VARIANTS[variant],
    className,
  );
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  children: ReactNode;
}

export function Button({ variant = 'primary', size = 'md', className, children, ...props }: ButtonProps) {
  return (
    <button className={buttonClass(variant, size, className)} {...props}>
      {children}
    </button>
  );
}

interface ButtonLinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  href: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  children: ReactNode;
  external?: boolean;
}

export function ButtonLink({
  href,
  variant = 'primary',
  size = 'md',
  className,
  children,
  external,
  ...props
}: ButtonLinkProps) {
  const classes = buttonClass(variant, size, className);
  if (external) {
    return (
      <a href={href} className={classes} target="_blank" rel="noreferrer" {...props}>
        {children}
      </a>
    );
  }
  return (
    <Link href={href} className={classes} {...props}>
      {children}
    </Link>
  );
}
