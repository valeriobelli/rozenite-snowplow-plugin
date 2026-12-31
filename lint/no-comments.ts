import { relative, sep } from 'node:path'

import type { RuleTester } from 'oxlint/plugins-dev'

type Rule = Parameters<RuleTester['run']>[1]

type RuleContext = Parameters<NonNullable<Rule['create']>>[0]

type Comment = ReturnType<RuleContext['sourceCode']['getAllComments']>[number]

type SourceLines = RuleContext['sourceCode']['lines']

const TOOL_DIRECTIVE =
	/^\*?\s*(@jsxImportSource\s|@vitest-environment [\w-]+\s*$|oxlint-(disable|enable)(-next-line|-line)?(\s|$))/u

const UPSTREAM_ATTEMPT = /^[\s*]*upstream\s*:/iu

const UPSTREAM_NOTE = /^ upstream: (\S+) +(\S.*)$/u

const STANDALONE_CLOSER = /^\s*[)\]}]+[,;]?\s*$/u

const LINT_DIRECTIVE = /^\*?\s*oxlint-(?:disable|enable)(?:-next-line|-line)?(?<rules>.*)$/su

const PINNED_GITHUB_REF = /^(v?\d+(\.\d+)+([-+][\w.-]+)?|[0-9a-f]{7,40})$/u

const COMMIT_SHA = /^[0-9a-f]{7,40}$/u

const ISSUE_NUMBER = /^\d+$/u

const GITHUB_HOSTS = new Set(['github.com', 'www.github.com'])

const RAW_GITHUB_HOST = 'raw.githubusercontent.com'

const UNPINNED = 'pin the GitHub link to a tag or a commit SHA, not a branch'

const NOT_A_GITHUB_TARGET = 'link to a file at a tag or SHA, an issue, a pull request, a commit or a discussion'

const isToolDirective = (comment: Comment) => TOOL_DIRECTIVE.test(comment.value)

function directiveProblem(comment: Comment): null | string {
	const rules = LINT_DIRECTIVE.exec(comment.value)?.groups?.rules

	if (rules === undefined) {
		return null
	}

	if (rules.includes('--')) {
		return 'drop the description after `--`; put the why in an `// upstream:` note, or turn the rule off in oxlint.config.ts with a comment'
	}

	const names = rules.split(/[\s,]+/u).filter(Boolean)

	if (names.length === 0) {
		return 'name the rules the directive turns off'
	}

	return names.includes('local/no-comments') ? 'local/no-comments cannot be turned off' : null
}

const isUpstreamAttempt = (comment: Comment) => UPSTREAM_ATTEMPT.test(comment.value)

const hasNoteShape = (comment: Comment) => comment.type === 'Line' && UPSTREAM_NOTE.test(comment.value)

const hasRealHost = (url: URL) => url.hostname.split('.').length >= 2 && url.hostname.split('.').every(Boolean)

const isPinned = (ref: string | undefined) => ref !== undefined && PINNED_GITHUB_REF.test(ref)

const matches = (pattern: RegExp, value: string | undefined) => value !== undefined && pattern.test(value)

type PathCheck = (rest: readonly string[]) => null | string

const pinnedFile: PathCheck = ([ref, ...path]) => {
	if (!isPinned(ref)) {
		return UNPINNED
	}

	return path.length > 0 ? null : NOT_A_GITHUB_TARGET
}

const pinnedTree: PathCheck = ([ref]) => (isPinned(ref) ? null : UNPINNED)

const commit: PathCheck = ([sha]) => (matches(COMMIT_SHA, sha) ? null : NOT_A_GITHUB_TARGET)

const numbered: PathCheck = ([id]) => (matches(ISSUE_NUMBER, id) ? null : NOT_A_GITHUB_TARGET)

const GITHUB_VIEW_CHECKS = new Map<string, PathCheck>([
	['blob', pinnedFile],
	['raw', pinnedFile],
	['blame', pinnedFile],
	['tree', pinnedTree],
	['commit', commit],
	['issues', numbered],
	['pull', numbered],
	['discussions', numbered],
])

function githubLinkProblem(url: URL): null | string {
	const [, , view = '', ...rest] = url.pathname.split('/').filter(Boolean)
	const check = GITHUB_VIEW_CHECKS.get(view)

	return check ? check(rest) : NOT_A_GITHUB_TARGET
}

function rawGithubLinkProblem(url: URL): null | string {
	const [, , ref, ...path] = url.pathname.split('/').filter(Boolean)

	if (ref !== 'refs') {
		return pinnedFile([ref ?? '', ...path])
	}

	const [kind, ...tagged] = path

	return kind === 'tags' ? pinnedFile(tagged) : UNPINNED
}

function hostProblem(url: URL): null | string {
	if (GITHUB_HOSTS.has(url.hostname)) {
		return githubLinkProblem(url)
	}

	return url.hostname === RAW_GITHUB_HOST ? rawGithubLinkProblem(url) : null
}

function linkProblem(link: string): null | string {
	if (/[<>]/u.test(link) || !URL.canParse(link)) {
		return 'the link is not a URL'
	}

	const url = new URL(link)

	if (url.protocol !== 'https:') {
		return 'the link must use https'
	}

	if (!hasRealHost(url)) {
		return 'the link has no real host'
	}

	return hostProblem(url)
}

function commentsStartingTheirLine(comments: readonly Comment[], lines: SourceLines) {
	return new Map(
		comments
			.filter((comment) => (lines[comment.loc.start.line - 1] ?? '').slice(0, comment.loc.start.column).trim() === '')
			.map((comment) => [comment.loc.start.line, comment])
	)
}

function isCodeLine(text: string | undefined): boolean {
	return text !== undefined && text.trim() !== '' && !STANDALONE_CLOSER.test(text)
}

function annotatesCode(comment: Comment, lines: SourceLines, leading: ReadonlyMap<number, Comment>): boolean {
	const nextLine = comment.loc.end.line + 1
	const next = leading.get(nextLine)

	if (next) {
		return (isToolDirective(next) || hasNoteShape(next)) && annotatesCode(next, lines, leading)
	}

	return isCodeLine(lines[nextLine - 1])
}

function upstreamProblem(comment: Comment, lines: SourceLines, leading: ReadonlyMap<number, Comment>): null | string {
	const match = comment.type === 'Line' ? UPSTREAM_NOTE.exec(comment.value) : null

	if (!match) {
		return 'write it as `// upstream: https://<link> <reason>`'
	}

	if (leading.get(comment.loc.start.line) !== comment) {
		return 'put the note on a line of its own'
	}

	return (
		linkProblem(match[1] ?? '') ??
		(annotatesCode(comment, lines, leading) ? null : 'put the note directly above a line of code')
	)
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
	typeof value === 'object' && value !== null

function allowedCount(options: readonly unknown[], file: string): number {
	const [settings] = options

	if (!isRecord(settings) || !isRecord(settings.baseline)) {
		return 0
	}

	const count = settings.baseline[file]

	return typeof count === 'number' ? count : 0
}

const projectPath = (context: RuleContext) => relative(context.cwd, context.filename).split(sep).join('/')

function verdict(count: number, allowed: number): 'banned' | 'staleBaseline' | null {
	if (count > allowed) {
		return 'banned'
	}

	return count < allowed ? 'staleBaseline' : null
}

const noComments: Rule = {
	create(context) {
		return {
			Program(program) {
				const file = projectPath(context)
				const allowed = allowedCount(context.options, file)
				const { lines } = context.sourceCode
				const all = context.sourceCode.getAllComments()
				const leading = commentsStartingTheirLine(all, lines)
				const directives = all.filter(isToolDirective)
				const notDirectives = all.filter((comment) => !isToolDirective(comment))
				const attempts = notDirectives.filter(isUpstreamAttempt)
				const comments = notDirectives.filter((comment) => !isUpstreamAttempt(comment))
				const data = { allowed: String(allowed), count: String(comments.length), file }

				attempts
					.map((comment) => ({ comment, problem: upstreamProblem(comment, lines, leading) }))
					.filter((note): note is { comment: Comment; problem: string } => note.problem !== null)
					.forEach(({ comment, problem }) =>
						context.report({ data: { problem }, loc: comment.loc, messageId: 'malformedUpstream' })
					)

				directives
					.map((comment) => ({ comment, problem: directiveProblem(comment) }))
					.filter((directive): directive is { comment: Comment; problem: string } => directive.problem !== null)
					.forEach(({ comment, problem }) =>
						context.report({ data: { problem }, loc: comment.loc, messageId: 'badDirective' })
					)

				const messageId = verdict(comments.length, allowed)

				if (messageId === 'staleBaseline') {
					context.report({ data, messageId, node: program })

					return
				}

				if (messageId !== 'banned') {
					return
				}

				comments.forEach((comment) => context.report({ data, loc: comment.loc, messageId }))
			},
		}
	},
	meta: {
		docs: { description: 'Ban comments; ratchet existing ones down through a per-file baseline.' },
		messages: {
			badDirective: 'Lint directive: {{problem}}.',
			banned:
				'Comments are banned (docs/adr/0001-no-code-comments.md): name the what; put behaviour in a test named after it, an upstream quirk in a test or an `// upstream:` note, a tool setting in a comment in its config file, and only an architectural decision in an ADR (docs/adr/README.md). {{file}} may keep {{allowed}} comment(s), has {{count}}.',
			malformedUpstream: 'Malformed upstream note: {{problem}}.',
			staleBaseline:
				'{{file}} has {{count}} comment(s) but lint/comment-baseline.json allows {{allowed}}: lower the baseline to {{count}}.',
		},
		schema: [
			{
				additionalProperties: false,
				properties: {
					baseline: { additionalProperties: { minimum: 1, type: 'integer' }, type: 'object' },
				},
				type: 'object',
			},
		],
		type: 'suggestion',
	},
}

export default {
	meta: { name: 'local' },
	rules: { 'no-comments': noComments },
}
