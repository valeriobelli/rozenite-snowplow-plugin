import { defineConfig } from 'oxfmt'

export default defineConfig({
	arrowParens: 'always',
	bracketSameLine: true,
	bracketSpacing: true,
	jsxSingleQuote: false,
	objectWrap: 'preserve',
	printWidth: 120,
	quoteProps: 'as-needed',
	semi: false,
	singleQuote: true,
	sortImports: {
		groups: ['builtin', 'external', 'internal', 'parent', 'sibling', 'index'],
	},
	trailingComma: 'es5',
})
