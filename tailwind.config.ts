import animate from "tailwindcss-animate";
import type { Config } from "tailwindcss";

export default {
  darkMode: ["class"],
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      // width at which the top bar has room for the About, Explore and Help names
      screens: { navfull: "87.5rem" },
      // type scale in rem, about 7% larger than Tailwind's default (sm = 15px at the default root size)
      fontSize: {
        xs: ["0.8125rem", { lineHeight: "1.4" }],
        sm: ["0.9375rem", { lineHeight: "1.45" }],
        base: ["1.0625rem", { lineHeight: "1.5" }],
        lg: ["1.1875rem", { lineHeight: "1.5" }],
        xl: ["1.3125rem", { lineHeight: "1.4" }],
        "2xl": ["1.5625rem", { lineHeight: "1.3" }],
        "3xl": ["1.9375rem", { lineHeight: "1.2" }],
        "4xl": ["2.3125rem", { lineHeight: "1.15" }],
      },
      // sign-in and join screens (design: docs/design/auth.html)
      fontFamily: {
        inter: ["Inter", "-apple-system", "BlinkMacSystemFont", "sans-serif"],
        jakarta: ["\"Plus Jakarta Sans\"", "Inter", "sans-serif"],
        display: ["\"Plus Jakarta Sans\"", "Inter", "sans-serif"],
      },
      boxShadow: {
        subtle: "0 1px 2px 0 rgba(15, 23, 42, 0.04)",
        elevated: "0 20px 45px -15px rgba(15, 23, 42, 0.12)",
        glass: "0 8px 32px 0 rgba(15, 23, 42, 0.14)",
        "auth-card": "0 12px 36px -12px rgba(15, 23, 42, 0.06), 0 1px 3px rgba(15, 23, 42, 0.03)",
        "daylight-stage": "0 12px 36px -12px rgba(15, 23, 42, 0.05), 0 1px 3px rgba(15, 23, 42, 0.03)",
        card: "0 1px 2px rgba(24, 24, 27, 0.04), 0 4px 12px -4px rgba(24, 24, 27, 0.04)",
        "card-hover": "0 4px 16px -4px rgba(24, 24, 27, 0.08), 0 1px 3px rgba(24, 24, 27, 0.05)",
        popover: "0 16px 40px -8px rgba(24, 24, 27, 0.14), 0 2px 6px rgba(24, 24, 27, 0.06)",
      },
      colors: {
        // SMB Circle (brand guidelines v4): Tailwind's blue follows Ocean Blue #0079C4 and Deep Navy #04316D
        blue: { 50: "#F0F7FC", 100: "#E6F2FA", 200: "#BFDDF0", 300: "#8CC3E6", 400: "#4DA2D8", 500: "#1A8BD0", 600: "#0079C4", 700: "#005F9E", 800: "#04316D", 900: "#0A1A33", 950: "#061127" },
        stonebg: "#F5F5F6",
        hairline: "#E5E5E8",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        border: "hsl(var(--border))",
        tint: "hsl(var(--tint))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        chart: {
          "1": "hsl(var(--chart-1))",
          "2": "hsl(var(--chart-2))",
          "3": "hsl(var(--chart-3))",
          "4": "hsl(var(--chart-4))",
          "5": "hsl(var(--chart-5))",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
    },
  },
  plugins: [animate],
} satisfies Config;
