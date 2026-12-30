import { defineConfig } from 'oxlint'

export default defineConfig({
	categories: { correctness: 'error', pedantic: 'error', perf: 'error', suspicious: 'error' },
	ignorePatterns: ['dist/**', 'node_modules/**', 'example/android/**', 'example/ios/**'],
	// Loaded as ESLint JS plugins; checked to run under oxlint 1.99.
	jsPlugins: ['eslint-plugin-functional', 'eslint-plugin-perfectionist'],
	options: { typeAware: true, typeCheck: true },
	plugins: ['typescript', 'react', 'react-perf', 'jsx-a11y', 'import', 'unicorn', 'promise', 'vitest'],
	rules: {
		'arrow-body-style': ['error', 'as-needed'],
		curly: ['error', 'all'],
		eqeqeq: 'error',
		'no-console': 'error',
		'no-shadow': 'error',
		'typescript/ban-ts-comment': ['error', { 'ts-expect-error': true }],
		'typescript/consistent-type-imports': 'error',
		'typescript/no-explicit-any': 'error',
		'typescript/no-non-null-assertion': 'error',
		'typescript/no-unsafe-argument': 'error',
		'typescript/no-unsafe-assignment': 'error',
		'typescript/no-unsafe-call': 'error',
		'typescript/no-unsafe-member-access': 'error',
		'typescript/no-unsafe-return': 'error',
		'typescript/no-unsafe-type-assertion': 'error',
		'typescript/prefer-nullish-coalescing': 'error',
		'functional/functional-parameters': [
			'error',
			{ allowArgumentsKeyword: false, allowRestParameter: true, enforceParameterCount: false },
		],
		'functional/immutable-data': [
			'error',
			{
				ignoreClasses: true,
				ignoreImmediateMutation: true,
				ignoreMapsAndSets: true,
				ignoreAccessorPattern: ['*.current'],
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
		// Panels load their styles by importing the stylesheet for its side effect.
		'import/no-unassigned-import': ['error', { allow: ['**/*.css'] }],
		'perfectionist/sort-interfaces': 'error',
		'perfectionist/sort-object-types': 'error',
		'perfectionist/sort-objects': 'error',
		'perfectionist/sort-union-types': 'error',
		'react/function-component-definition': [
			'error',
			{ namedComponents: 'arrow-function', unnamedComponents: 'arrow-function' },
		],
		'react/jsx-boolean-value': ['error', 'never'],
		'react/jsx-no-constructed-context-values': 'error',
		'react/no-array-index-key': 'error',
		'react/no-unstable-nested-components': ['error', { allowAsProps: true }],
		// Automatic JSX runtime (tsconfig jsx: react-jsx): React need not be in scope.
		'react/react-in-jsx-scope': 'off',
		// Interfaces for object shapes; type aliases stay for unions, mapped and derived types, which this rule does not flag.
		'typescript/consistent-type-definitions': ['error', 'interface'],
		'typescript/no-confusing-void-expression': ['error', { ignoreArrowShorthand: true }],
		'typescript/no-misused-promises': ['error', { checksVoidReturn: { attributes: false } }],
		'typescript/only-throw-error': 'error',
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
		// Unicorn rules that oxlint files under style or restriction, which are not enabled as categories.
		// The other unicorn rules come on through the categories above. eslint's no-else-return (pedantic)
		// stands in for unicorn/no-useless-else, which oxlint does not have.
		'unicorn/catch-error-name': 'error',
		'unicorn/error-message': 'error',
		'unicorn/no-abusive-eslint-disable': 'error',
		'unicorn/numeric-separators-style': ['error', { number: { minimumDigits: 4 }, onlyIfContainsSeparator: true }],
		'unicorn/prefer-includes': 'error',
		'unicorn/prefer-node-protocol': 'error',
		'unicorn/prefer-number-properties': 'error',
		'unicorn/prefer-object-from-entries': 'error',
		'unicorn/prefer-optional-catch-binding': 'error',
		'unicorn/require-array-join-separator': 'error',
		// Off: it rejects point-free calls such as xs.map(parseIgluUri), the style the functional rules push towards.
		'unicorn/no-array-callback-reference': 'off',
		// Off: it wants deeply readonly parameters, which library types such as OutputUnit cannot meet; functional/immutable-data already forbids mutation.
		'typescript/prefer-readonly-parameter-types': 'off',
	},
	overrides: [
		{
			// React Native's URL class throws on property reads, and no Hermes version has TextDecoder.
			files: [
				'packages/plugin/src/react-native/**',
				'packages/plugin/src/shared/**',
				'packages/plugin/react-native.ts',
			],
			rules: {
				'no-restricted-globals': [
					'error',
					{ message: "React Native's URL throws; compare strings instead.", name: 'URL' },
					{ message: 'Hermes has no TextDecoder; use payload-fields.ts.', name: 'TextDecoder' },
				],
				// Device code must never pull the panel into the app bundle.
				'no-restricted-imports': [
					'error',
					{
						patterns: [
							{ group: ['**/ui/**', '@rozenite/ui', 'react-dom'], message: 'Panel code stays out of the app.' },
						],
					},
				],
				// Hermes has toReversed, toSpliced and with from React Native 0.74, but toSorted only in Hermes V1
				// (checked in the hermes-2024-11-12-RNv0.76.2 tag and on main, 28 December 2026). Sort a copy instead:
				// [...xs].sort(), which functional/immutable-data allows as an immediate mutation.
				'no-restricted-properties': [
					'error',
					{ message: 'Hermes before V1 has no toSorted; use [...xs].sort().', property: 'toSorted' },
				],
				'unicorn/no-array-sort': 'off',
			},
		},
		{
			// The panel may share the device's types, never its values: those would pull app runtime into the panel.
			files: ['packages/plugin/src/ui/**'],
			rules: {
				'no-restricted-imports': [
					'error',
					{
						patterns: [
							{
								allowTypeImports: true,
								group: ['**/react-native/**'],
								message: 'Panel code imports only types from device code.',
							},
						],
					},
				],
			},
		},
		{
			// Panel tests run the real device hook against the panel's; they never ship in the panel.
			files: ['packages/plugin/src/ui/**/*.test.{ts,tsx}'],
			rules: { 'no-restricted-imports': 'off' },
		},
		{
			// Rozenite loads panels, configs and Vitest configs through their default export.
			files: [
				'packages/plugin/src/ui/panel.tsx',
				'**/*.config.{ts,mts}',
				'packages/plugin/rozenite.config.ts',
				'lint/no-comments.ts',
			],
			rules: { 'import/no-default-export': 'off' },
		},
		{
			// Tests stub globals, build fixtures step by step and assert on thrown errors.
			files: ['**/*.test.{ts,tsx}', '**/fidelity/**', 'e2e/**'],
			rules: {
				'functional/immutable-data': 'off',
				'functional/no-classes': 'off',
				'functional/no-let': 'off',
				'functional/no-throw-statements': 'off',
				'typescript/no-unsafe-assignment': 'off',
				// Tests throw bare Errors to simulate failures.
				'unicorn/error-message': 'off',
				'typescript/no-unsafe-member-access': 'off',
			},
		},
	],
})
