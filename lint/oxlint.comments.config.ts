import { defineConfig } from 'oxlint'

import baseline from './comment-baseline.json' with { type: 'json' }

export default defineConfig({
	categories: { correctness: 'off' },
	ignorePatterns: ['**/dist/**', '**/node_modules/**', '**/coverage/**', 'example/android/**', 'example/ios/**'],
	jsPlugins: ['./no-comments.ts'],
	// Config files have no names to carry a reason, so they may hold comments (ADR 0001). rozenite.config.ts is mostly
	// dev-host fixture code, so the rule still covers it. Override paths resolve from this folder, hence the leading **.
	overrides: [
		{ files: ['**/*.config.{js,mts,ts}'], rules: { 'local/no-comments': 'off' } },
		{ files: ['**/rozenite.config.ts'], rules: { 'local/no-comments': ['error', { baseline }] } },
	],
	plugins: [],
	rules: { 'local/no-comments': ['error', { baseline }] },
})
