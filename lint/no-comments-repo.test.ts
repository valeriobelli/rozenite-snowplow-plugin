import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'

import baseline from './comment-baseline.json' with { type: 'json' }

const root = new URL('..', import.meta.url).pathname

const DISABLE_DIRECTIVE = /^\s*(?:\/\/|\/\*)\s*(?:eslint|oxlint)-disable(?:-next-line|-line)?(?<rules>[^\n]*)$/gmu

const read = (file: string) => readFileSync(join(root, file), 'utf8')

const trackedSourceFiles = () =>
	execFileSync('git', ['ls-files', '-z', '--', '*.ts', '*.tsx', '*.mts', '*.js', '*.mjs'], {
		cwd: root,
		encoding: 'utf8',
	})
		.split('\0')
		.filter(Boolean)

const turnsOffNoComments = (rules: string) => {
	const names = rules
		.replace(/\*\/\s*$/u, '')
		.split(/[\s,]+/u)
		.filter(Boolean)

	return names.length === 0 || names.includes('local/no-comments')
}

void test('no file turns off local/no-comments with a disable directive', () => {
	const offenders = trackedSourceFiles().flatMap((file) =>
		[...read(file).matchAll(DISABLE_DIRECTIVE)]
			.filter(({ groups }) => turnsOffNoComments(groups?.rules ?? ''))
			.map(([directive]) => `${file}: ${directive.trim()}`)
	)

	assert.deepEqual(offenders, [])
})

void test('every file in the comment baseline exists', () => {
	assert.deepEqual(
		Object.keys(baseline).filter((file) => !existsSync(join(root, file))),
		[],
		'delete these entries from lint/comment-baseline.json'
	)
})
