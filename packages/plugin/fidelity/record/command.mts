import * as Effect from 'effect/Effect'
import { ChildProcess, ChildProcessSpawner } from 'effect/process'

export const exitCodeOf = (command: string, args: ReadonlyArray<string>) =>
	ChildProcessSpawner.ChildProcessSpawner.pipe(
		Effect.flatMap((spawner) => spawner.exitCode(ChildProcess.make(command, args)))
	)

export const run = Effect.fnUntraced(function* (command: string, args: ReadonlyArray<string>) {
	const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
	const exitCode = yield* spawner.exitCode(ChildProcess.make(command, args, { stderr: 'inherit' }))

	return yield* exitCode === ChildProcessSpawner.ExitCode(0)
		? Effect.void
		: Effect.fail(new Error(`${command} ${args.join(' ')} exited with ${exitCode}`))
})
