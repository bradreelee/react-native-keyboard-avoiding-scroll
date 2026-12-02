/// <reference types="node" />
import fs from 'fs'
import path from 'path'
import {
	createInitialKeyboardAvoidingState,
	type KeyboardAvoidingEnv,
	type KeyboardAvoidingEvent,
} from '../keyboard-avoiding-scroll-reducer'
import {
	replayKeyboardAvoidingSteps,
	type KeyboardAvoidingRecording,
} from '../keyboard-avoiding-recording'
import { expectStepInvariants } from './invariants'

const ENV: KeyboardAvoidingEnv = { bottomOffset: 16, windowHeight: 800 }
const FIELD = { target: 1, absoluteY: 700, height: 40 }

/** A short session: layout, focus, keyboard opening, keyboard closing. */
const SESSION: KeyboardAvoidingEvent[] = [
	{ type: 'viewport', height: 800 },
	{ type: 'childrenLaidOut', height: 1400 },
	{ type: 'contentSized', height: 1400 },
	{ type: 'focus', focused: FIELD, scrollY: 0 },
	{ type: 'keyboardWillMove', targetHeight: 300, scrollY: 0, focused: FIELD },
	{ type: 'keyboard', height: 150, progress: 0.5, scrollY: 0, focused: FIELD },
	{ type: 'keyboard', height: 300, progress: 1, scrollY: 0, focused: FIELD },
	{ type: 'keyboardWillMove', targetHeight: 0, scrollY: 256, focused: FIELD },
	{ type: 'keyboard', height: 0, progress: 0, scrollY: 256, focused: FIELD },
]

function record(events: KeyboardAvoidingEvent[]): KeyboardAvoidingRecording {
	return {
		version: 1,
		steps: replayKeyboardAvoidingSteps(
			events.map(event => ({ event, env: ENV })),
			createInitialKeyboardAvoidingState(),
		),
	}
}

describe('replayKeyboardAvoidingSteps', () => {
	test('a recording survives JSON and replays to the same steps', () => {
		const recording = record(SESSION)
		const parsed: KeyboardAvoidingRecording = JSON.parse(
			JSON.stringify(recording),
		)

		expect(replayKeyboardAvoidingSteps(parsed.steps)).toEqual(recording.steps)
	})

	test('a recording that starts mid-session replays from its first `before`', () => {
		const { steps } = record(SESSION)
		const tail = steps.slice(4)

		expect(replayKeyboardAvoidingSteps(tail)).toEqual(tail)
	})

	test('an empty recording replays to nothing', () => {
		expect(replayKeyboardAvoidingSteps([])).toEqual([])
	})
})

/*
 * Sessions recorded on devices with the example app's "Share recording"
 * button. Each file in ./recordings is replayed through the current reducer,
 * and every replayed step must keep the invariants. A recording of a bug
 * stays here as its regression test; add a test of its own below when the
 * bug needs a check the invariants do not cover.
 */
const RECORDINGS_DIR = path.join(__dirname, 'recordings')
const recordingFiles = fs
	.readdirSync(RECORDINGS_DIR)
	.filter(name => name.endsWith('.json'))

describe('recorded device sessions', () => {
	if (recordingFiles.length === 0) {
		test.todo('record a session on a device and add it to ./recordings')
		return
	}

	test.each(recordingFiles)('%s keeps the invariants', name => {
		const recording: KeyboardAvoidingRecording = JSON.parse(
			fs.readFileSync(path.join(RECORDINGS_DIR, name), 'utf8'),
		)
		expect(recording.version).toBe(1)

		replayKeyboardAvoidingSteps(recording.steps).forEach(expectStepInvariants)
	})
})
