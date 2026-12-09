// tailwind.config.js
const defaultTheme = require("tailwindcss/defaultTheme");
/** @type {import('tailwindcss').Config} */
module.exports = {
	darkMode: ["class"],
	content: [
		'./pages/**/*.{ts,tsx}',
		'./components/**/*.{ts,tsx}',
		'./app/**/*.{ts,tsx}',
		'./src/**/*.{ts,tsx}',
		'./lib/**/*.{ts,tsx}',
	],
	safelist: [
		{
			pattern: /(from|to|bg|text)-(blue|purple|green|amber|red|indigo)-(100|300|400|500|600|700|900)/,
			variants: ['dark', 'hover'],
		},
	],
	prefix: "",
	theme: {
		container: {
			center: true,
			padding: '2rem',
			screens: {
				'2xl': '1400px'
			}
		},
		extend: {
			// Atkinson Hyperlegible Next / Mono, chargées dans app/layout.tsx.
			fontFamily: {
				sans: ['var(--font-sans)', ...defaultTheme.fontFamily.sans],
				mono: ['var(--font-mono)', ...defaultTheme.fontFamily.mono],
			},
			colors: {
				// Tirées du logo : l'encre, le bleu des lettres « eca », le point
				// orange, et les sept dos de livres (voir « Palette » dans
				// app/globals.css). Les dos ne servent qu'à marquer une famille de
				// genres, toujours écrite à côté.
				encre: 'hsl(var(--encre))',
				papier: 'hsl(var(--papier))',
				'bleu-eca': 'hsl(var(--bleu-eca))',
				'orange-eca': 'hsl(var(--orange-eca))',
				dos: {
					bleu: 'hsl(var(--dos-bleu))',
					violet: 'hsl(var(--dos-violet))',
					rose: 'hsl(var(--dos-rose))',
					rouge: 'hsl(var(--dos-rouge))',
					orange: 'hsl(var(--dos-orange))',
					jaune: 'hsl(var(--dos-jaune))',
					turquoise: 'hsl(var(--dos-turquoise))',
					neutre: 'hsl(var(--dos-neutre))',
				},
				border: 'hsl(var(--border))',
				input: 'hsl(var(--input))',
				field: 'hsl(var(--field))',
				ring: 'hsl(var(--ring))',
				background: 'hsl(var(--background))',
				foreground: 'hsl(var(--foreground))',
				primary: {
					DEFAULT: 'hsl(var(--primary))',
					foreground: 'hsl(var(--primary-foreground))'
				},
				secondary: {
					DEFAULT: 'hsl(var(--secondary))',
					foreground: 'hsl(var(--secondary-foreground))'
				},
				destructive: {
					DEFAULT: 'hsl(var(--destructive))',
					foreground: 'hsl(var(--destructive-foreground))'
				},
				muted: {
					DEFAULT: 'hsl(var(--muted))',
					foreground: 'hsl(var(--muted-foreground))'
				},
				accent: {
					DEFAULT: 'hsl(var(--accent))',
					foreground: 'hsl(var(--accent-foreground))'
				},
				popover: {
					DEFAULT: 'hsl(var(--popover))',
					foreground: 'hsl(var(--popover-foreground))'
				},
				card: {
					DEFAULT: 'hsl(var(--card))',
					foreground: 'hsl(var(--card-foreground))'
				},
				brand: {
					primary: 'hsl(var(--brand-primary))',
					secondary: 'hsl(var(--brand-secondary))',
					accent: 'hsl(var(--brand-accent))'
				},
				chart: {
					'1': 'hsl(var(--chart-1))',
					'2': 'hsl(var(--chart-2))',
					'3': 'hsl(var(--chart-3))',
					'4': 'hsl(var(--chart-4))',
					'5': 'hsl(var(--chart-5))'
				},
				newstype: {
					gray: 'hsl(215, 20%, 65%)',
					blue: 'hsl(210, 100%, 50%)',
					yellow: 'hsl(45, 100%, 50%)',
					green: 'hsl(142, 70%, 45%)',
					purple: 'hsl(270, 60%, 60%)'
				}
			},
			borderRadius: {
				lg: 'var(--radius)',
				md: 'calc(var(--radius) - 2px)',
				sm: 'calc(var(--radius) - 4px)'
			},
			keyframes: {
				'accordion-down': {
					from: {
						height: '0'
					},
					to: {
						height: 'var(--radix-accordion-content-height)'
					}
				},
				'accordion-up': {
					from: {
						height: 'var(--radix-accordion-content-height)'
					},
					to: {
						height: '0'
					}
				},
				// Indeterminate progress: a step whose duration is genuinely
				// unknown (the storage acknowledging an upload) must not be
				// drawn as a bar filling towards a finish line it cannot know.
				'indeterminate-bar': {
					'0%': {
						transform: 'translateX(-100%)'
					},
					'100%': {
						transform: 'translateX(400%)'
					}
				},
				// L'aperçu PDF ouvert par-dessus une liste de livres arrive du bord
				// droit, d'où sa languette dépasse quand on le range : on voit d'où
				// il vient, donc où il retournera. Part de la position rangée
				// (pdf-preview-pane.tsx, --edge : la marge de <main>).
				'apercu-entree': {
					from: {
						transform: 'translateX(calc(100% + var(--edge, 0px) - 2.5rem))'
					},
					to: {
						transform: 'translateX(0)'
					}
				}
			},
			animation: {
				'accordion-down': 'accordion-down 0.2s ease-out',
				'accordion-up': 'accordion-up 0.2s ease-out',
				'indeterminate-bar': 'indeterminate-bar 1.6s ease-in-out infinite',
				// Assez lent pour qu'on voie le volet glisser, pas assez pour faire attendre.
				'apercu-entree': 'apercu-entree 0.5s cubic-bezier(0, 0, 0.2, 1)'
			}
		}
	},
	plugins: [require("tailwindcss-animate")],
}