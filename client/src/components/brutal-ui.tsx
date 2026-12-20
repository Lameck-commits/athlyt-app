import { motion } from "framer-motion";
import { ReactNode, ButtonHTMLAttributes, InputHTMLAttributes } from "react";

interface BrutalCardProps {
  children: ReactNode;
  title?: string;
  className?: string;
  accent?: boolean;
}

export function BrutalCard({ children, title, className = "", accent = false }: BrutalCardProps) {
  const borderColor = accent ? "border-accent" : "border-border";
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: "easeOut" }}
      className={`border ${borderColor} bg-card relative rounded-xl ${className}`}
    >
      {title && (
        <div className={`px-3.5 pt-3 pb-2 border-b ${borderColor}`}>
          <span className={`font-display text-[10px] font-bold uppercase tracking-[0.18em] ${accent ? "text-accent" : "text-primary"}`}>
            {title}
          </span>
        </div>
      )}
      <div className="p-3.5">
        {children}
      </div>
    </motion.div>
  );
}

interface BrutalButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "accent" | "destructive" | "ghost";
  size?: "sm" | "md" | "lg";
}

export function BrutalButton({ children, disabled, className = "", variant = "primary", size = "md", ...props }: BrutalButtonProps) {
  const sizes = {
    sm: "text-xs px-3 py-2",
    md: "text-sm px-5 py-3",
    lg: "text-base px-6 py-4",
  };
  const base = `font-display font-bold uppercase tracking-[0.12em] transition-all duration-150 outline-none flex items-center justify-center gap-2 rounded-xl active:scale-[0.97] select-none ${sizes[size]}`;
  const variants = {
    primary: "bg-gradient-to-r from-primary via-cyan-400 to-accent text-slate-950 border border-primary glow-blue hover:brightness-110 active:brightness-90",
    accent:  "bg-gradient-to-r from-primary to-accent text-white border border-primary hover:brightness-110 active:brightness-90",
    destructive: "bg-destructive/10 text-destructive border border-destructive hover:bg-destructive hover:text-white",
    ghost: "bg-transparent text-foreground border border-border hover:border-primary hover:text-primary",
  };
  const disabledClass = disabled ? "opacity-40 cursor-not-allowed pointer-events-none" : "";

  return (
    <button
      disabled={disabled}
      className={`${base} ${variants[variant]} ${disabledClass} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function BrutalInput({ className = "", ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={`w-full bg-muted border border-border px-3 py-2.5 font-sans text-sm text-foreground font-medium rounded-xl focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/30 transition-all placeholder:text-muted-foreground/50 ${className}`}
      {...props}
    />
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`skeleton rounded-lg ${className}`} />;
}
