import { defineConfig } from 'oxlint'

export default defineConfig({
	categories: { correctness: 'error', pedantic: 'error', perf: 'error', suspicious: 'error' },
	ignorePatterns: ['dist/**', 'node_modules/**', 'example/android/**', 'example/ios/**'],
	// eslint-plugin-functional needs the root `eslint` devDependency.
	jsPlugins: ['@stylistic/eslint-plugin', 'eslint-plugin-functional', 'eslint-plugin-perfectionist'],
	options: { typeAware: true, typeCheck: true },
	overrides: [
		{
			// Device code runs in the app on Hermes, down to React Native 0.76 (ADR 0005).
			files: [
				'packages/plugin/src/react-native/**',
				'packages/plugin/src/shared/**',
				'packages/plugin/react-native.ts',
			],
			rules: {
				'no-restricted-globals': [
					'error',
					{ message: "React Native's URL throws; compare strings instead.", name: 'URL' },
					{
						message: 'Hermes before React Native 0.88 has no TextDecoder; use payload-fields.ts.',
						name: 'TextDecoder',
					},
				],
				// fallow's zones cover files, not packages (ADR 0003).
				'no-restricted-imports': [
					'error',
					{
						patterns: [{ group: ['@rozenite/ui', 'react-dom'], message: 'Panel code stays out of the app.' }],
					},
				],
				// Hermes has toReversed, toSpliced and with from React Native 0.74, but toSorted only from Hermes V1:
				// the hermes-2024-11-12-RNv0.76.2 tag lacks it. Code sorts a copy instead.
				'no-restricted-properties': [
					'error',
					{ message: 'Hermes before V1 has no toSorted; use [...xs].sort().', property: 'toSorted' },
				],
				'unicorn/no-array-sort': 'off',
			},
		},
		{
			// A tool loads these as default exports: Rozenite its panels and config, Vitest and oxlint their configs,
			// and oxlint its JS plugins.
			files: [
				'packages/plugin/src/ui/panel.tsx',
				'**/*.config.{ts,mts}',
				'packages/plugin/rozenite.config.ts',
				'lint/no-comments.ts',
			],
			rules: { 'import/no-default-export': 'off' },
		},
		{
			// Metro bundles these the way an app loads the package. A CommonJS app assigns module.exports, and require
			// returns an untyped value.
			files: ['packages/plugin/src/react-native/entry/release-bundle-*-entry.js'],
			rules: { 'functional/immutable-data': 'off', 'typescript/no-unsafe-call': 'off' },
		},
		{
			// Tests stub globals, build fixtures step by step and simulate failures.
			files: ['**/*.test.{ts,tsx}', 'e2e/**'],
			rules: {
				'functional/immutable-data': 'off',
				'functional/no-classes': 'off',
				'functional/no-let': 'off',
				'functional/no-throw-statements': 'off',
				'typescript/no-unsafe-assignment': 'off',
				'typescript/no-unsafe-member-access': 'off',
				'unicorn/error-message': 'off',
			},
		},
	],
	plugins: ['typescript', 'react', 'react-perf', 'jsx-a11y', 'import', 'unicorn', 'promise', 'vitest'],
	rules: {
		'@stylistic/padding-line-between-statements': [
			'error',
			{ blankLine: 'always', next: 'return', prev: '*' },
			{ blankLine: 'always', next: '*', prev: ['const', 'let'] },
			{ blankLine: 'always', next: ['const', 'let'], prev: '*' },
			{
				blankLine: 'any',
				next: ['singleline-const', 'singleline-let'],
				prev: ['singleline-const', 'singleline-let'],
			},
			{ blankLine: 'always', next: '*', prev: 'directive' },
			{ blankLine: 'any', next: 'directive', prev: 'directive' },
			{ blankLine: 'always', next: 'block-like', prev: '*' },
			{ blankLine: 'always', next: '*', prev: 'block-like' },
			{ blankLine: 'always', next: '*', prev: 'multiline-expression' },
			{ blankLine: 'always', next: 'multiline-expression', prev: '*' },
			{ blankLine: 'always', next: '*', prev: ['interface', 'type'] },
			{ blankLine: 'always', next: ['interface', 'type'], prev: '*' },
		],
		'arrow-body-style': ['error', 'as-needed'],
		curly: ['error', 'all'],
		eqeqeq: 'error',
		'functional/functional-parameters': [
			'error',
			{ allowArgumentsKeyword: false, allowRestParameter: true, enforceParameterCount: false },
		],
		// State that must change, such as a timer, a flag or the current config, lives in a Map or Set with one fixed key.
		'functional/immutable-data': [
			'error',
			{
				ignoreAccessorPattern: ['*.current'],
				ignoreClasses: true,
				ignoreImmediateMutation: true,
				ignoreMapsAndSets: true,
			},
		],
		'functional/no-classes': 'error',
		'functional/no-let': ['error', { allowInForLoopInit: false }],
		'functional/no-loop-statements': 'error',
		'functional/no-throw-statements': ['error', { allowToRejectPromises: true }],
		'functional/prefer-property-signatures': 'error',
		'functional/readonly-type': ['error', 'generic'],
		'import/no-cycle': 'error',
		'import/no-default-export': 'error',
		'import/no-unassigned-import': ['error', { allow: ['**/*.css'] }],
		'no-console': 'error',
		'no-shadow': 'error',
		'perfectionist/sort-interfaces': 'error',
		'perfectionist/sort-object-types': 'error',
		'perfectionist/sort-objects': 'error',
		'perfectionist/sort-union-types': 'error',
		'react/function-component-definition': [
			'error',
			{ namedComponents: 'arrow-function', unnamedComponents: 'arrow-function' },
		],
		// invariant, rule-suppression, syntax, todo and unsupported-syntax are the React Compiler rules in the restriction
		// category. The build does not run the compiler; they keep the code ready for it. On a todo or invariant finding,
		// rewrite the code until the compiler accepts it, or report the gap upstream; never turn the rule off.
		'react/invariant': 'error',
		'react/jsx-boolean-value': ['error', 'never'],
		'react/jsx-no-constructed-context-values': 'error',
		'react/no-array-index-key': 'error',
		'react/no-unstable-nested-components': ['error', { allowAsProps: true }],
		// The JSX runtime is automatic.
		'react/react-in-jsx-scope': 'off',
		'react/rule-suppression': 'error',
		'react/syntax': 'error',
		'react/todo': 'error',
		'react/unsupported-syntax': 'error',
		'typescript/ban-ts-comment': ['error', { 'ts-expect-error': true }],
		'typescript/consistent-type-definitions': ['error', 'interface'],
		'typescript/consistent-type-imports': 'error',
		'typescript/no-confusing-void-expression': ['error', { ignoreArrowShorthand: true }],
		'typescript/no-explicit-any': 'error',
		'typescript/no-misused-promises': ['error', { checksVoidReturn: { attributes: false } }],
		'typescript/no-non-null-assertion': 'error',
		'typescript/no-unsafe-argument': 'error',
		'typescript/no-unsafe-assignment': 'error',
		'typescript/no-unsafe-call': 'error',
		'typescript/no-unsafe-member-access': 'error',
		'typescript/no-unsafe-return': 'error',
		'typescript/no-unsafe-type-assertion': 'error',
		'typescript/only-throw-error': 'error',
		'typescript/prefer-nullish-coalescing': 'error',
		// Library types such as OutputUnit cannot be deeply readonly, and functional/immutable-data already forbids mutation.
		'typescript/prefer-readonly-parameter-types': 'off',
		'typescript/restrict-template-expressions': [
			'error',
			{
				allowAny: false,
				allowArray: true,
				allowBoolean: true,
				allowNever: false,
				allowNullish: true,
				allowNumber: true,
				allowRegExp: false,
			},
		],
		'typescript/switch-exhaustiveness-check': 'error',
		// oxlint files these unicorn rules under style or restriction, which are not enabled, so each is turned on here.
		'unicorn/catch-error-name': 'error',
		'unicorn/error-message': 'error',
		'unicorn/no-abusive-eslint-disable': 'error',
		// It rejects point-free calls such as xs.map(parseIgluUri), the style the functional rules push towards.
		'unicorn/no-array-callback-reference': 'off',
		'unicorn/numeric-separators-style': ['error', { number: { minimumDigits: 4 }, onlyIfContainsSeparator: true }],
		'unicorn/prefer-includes': 'error',
		'unicorn/prefer-node-protocol': 'error',
		'unicorn/prefer-number-properties': 'error',
		'unicorn/prefer-object-from-entries': 'error',
		'unicorn/prefer-optional-catch-binding': 'error',
		'unicorn/require-array-join-separator': 'error',
	},
})
