import { defineConfig } from 'oxlint'

import baseline from './comment-baseline.json' with { type: 'json' }

export default defineConfig({
	categories: { correctness: 'off' },
	ignorePatterns: ['**/dist/**', '**/node_modules/**', '**/coverage/**', 'example/android/**', 'example/ios/**'],
	jsPlugins: ['./no-comments.ts'],
	plugins: [],
	rules: { 'local/no-comments': ['error', { baseline }] },
})
