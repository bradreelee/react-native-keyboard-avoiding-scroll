import {
	reduceKeyboardAvoidingScroll,
	type KeyboardAvoidingEffect,
	type KeyboardAvoidingEnv,
	type KeyboardAvoidingEvent,
	type KeyboardAvoidingState,
} from './keyboard-avoiding-scroll-reducer'

/**
 * One turn of the reducer as it ran on a device: the state it started from,
 * the event and env it was given, and what it returned. `onReducerStep`
 * reports these.
 */
export type KeyboardAvoidingStep = {
	before: KeyboardAvoidingState
	event: KeyboardAvoidingEvent
	env: KeyboardAvoidingEnv
	state: KeyboardAvoidingState
	effects: KeyboardAvoidingEffect[]
}

/**
 * A recorded session, small enough to share from a device. Only the state
 * the session started from is stored; every later state is computed again
 * on replay from the events. The recorded effects stay, so a replay can be
 * compared with what the device did.
 */
export type KeyboardAvoidingRecording = {
	version: 1
	/** `Platform.OS` of the device, for the reader of the recording. */
	platform?: string
	/** Free text, for example which QA screen and what was done. */
	note?: string
	initialState: KeyboardAvoidingState
	steps: Array<{
		event: KeyboardAvoidingEvent
		env: KeyboardAvoidingEnv
		effects: KeyboardAvoidingEffect[]
	}>
}

/**
 * Turns the steps `onReducerStep` reported into a recording. Returns null
 * when there are no steps.
 */
export function createKeyboardAvoidingRecording(
	steps: ReadonlyArray<KeyboardAvoidingStep>,
	meta: { platform?: string; note?: string } = {},
): KeyboardAvoidingRecording | null {
	const first = steps[0]
	if (first === undefined) {
		return null
	}

	return {
		version: 1,
		...meta,
		initialState: first.before,
		steps: steps.map(({ event, env, effects }) => ({ event, env, effects })),
	}
}

/**
 * Runs a recording's events through the current reducer again, from its
 * initial state, with each step's own env. Compare the replayed effects with
 * the recorded ones, or check expectations on the replayed states.
 */
export function replayKeyboardAvoidingRecording(
	recording: Pick<KeyboardAvoidingRecording, 'initialState' | 'steps'>,
): KeyboardAvoidingStep[] {
	let state = recording.initialState
	return recording.steps.map(({ event, env }) => {
		const before = state
		const result = reduceKeyboardAvoidingScroll(before, event, env)
		state = result.state
		return { before, event, env, state: result.state, effects: result.effects }
	})
}
