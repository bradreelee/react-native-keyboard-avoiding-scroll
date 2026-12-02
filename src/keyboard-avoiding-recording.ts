import {
	reduceKeyboardAvoidingScroll,
	type KeyboardAvoidingEffect,
	type KeyboardAvoidingEnv,
	type KeyboardAvoidingEvent,
	type KeyboardAvoidingState,
} from './keyboard-avoiding-scroll-reducer'

/**
 * One turn of the reducer as it ran on a device: the state it started from,
 * the event and env it was given, and what it returned. Every field is plain
 * data, so a list of steps survives `JSON.stringify` and can be replayed in a
 * test with `replayKeyboardAvoidingSteps`.
 */
export type KeyboardAvoidingStep = {
	before: KeyboardAvoidingState
	event: KeyboardAvoidingEvent
	env: KeyboardAvoidingEnv
	state: KeyboardAvoidingState
	effects: KeyboardAvoidingEffect[]
}

/** What a recorder shares: the steps plus where they were recorded. */
export type KeyboardAvoidingRecording = {
	version: 1
	/** `Platform.OS` of the device, for the reader of the recording. */
	platform?: string
	/** Free text, for example which QA screen and what was done. */
	note?: string
	steps: KeyboardAvoidingStep[]
}

/**
 * Runs the recorded events through the current reducer again, starting from
 * the state the first step started from, with each step's own env. The
 * result has the same shape as the recording, so a test can compare the two
 * or check its own expectations on the replayed steps.
 */
export function replayKeyboardAvoidingSteps(
	steps: ReadonlyArray<{
		event: KeyboardAvoidingEvent
		env: KeyboardAvoidingEnv
		before?: KeyboardAvoidingState
	}>,
	initialState?: KeyboardAvoidingState,
): KeyboardAvoidingStep[] {
	const first = steps[0]
	if (first === undefined) {
		return []
	}

	const start = initialState ?? first.before
	if (start === undefined) {
		throw new Error(
			'replayKeyboardAvoidingSteps: pass initialState or a first step with `before`.',
		)
	}

	let state = start
	return steps.map(({ event, env }) => {
		const before = state
		const result = reduceKeyboardAvoidingScroll(before, event, env)
		state = result.state
		return { before, event, env, state: result.state, effects: result.effects }
	})
}
